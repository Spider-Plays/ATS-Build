import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { mapInterview } from '../utils/mappers.js';
import { requireAuth, requireActiveUser, requireExactRoles, requireRoles } from '../middleware/auth.js';
import { logActivity, logCandidateInterviewActivity } from '../services/activityLog.js';
import { INTERNAL_ROLES, INTERVIEW_SCHEDULERS } from '../lib/roles.js';
import { notifyInterviewCancelled, notifyInterviewScheduled, notifyInterviewUpdated, prepareInterviewCalendar, } from '../lib/emailDispatch.js';
import { assertCanScheduleStage, assertCandidateInInterviewStage, assertInterviewerIdsAllowedForStage, ScheduleStageError } from '../lib/interviewPlan.js';
import { assertCanManageInterview, assertCanScheduleForCandidate, canManageAllInterviews, assertCanViewCandidate, assertCanViewInterview, buildInterviewListWhere, CandidateAccessError, } from '../lib/candidateAccess.js';
import { loadCandidateResume } from '../lib/candidateResume.js';
import { isAdditionalPlanStageOrder, listInterviewPanelLevels, } from '../lib/interviewPanelCatalog.js';
import { requirementIdsForAuth } from '../lib/requirementAccess.js';
import { previewInterviewInvites, syncInterviewMeetingOptions } from '../lib/interviewCalendar.js';
const router = Router();
router.use(requireAuth, requireActiveUser, requireRoles(...INTERNAL_ROLES, 'ACCOUNT_MANAGER'));
/** Meeting links are shown as buttons to candidates and panel members, so only http(s) URLs are stored. */
function invalidMeetingLink(value) {
    if (value == null || value === '')
        return false;
    return typeof value !== 'string' || !/^https:\/\/[^\s"'<>]+$/i.test(value.trim());
}
/** Interviews can't be booked in the past (1-minute grace for slow submits). */
function isPastTime(value) {
    if (typeof value !== 'string' || !value)
        return false;
    const t = new Date(value).getTime();
    return Number.isFinite(t) && t < Date.now() - 60_000;
}
function interviewEndTime(scheduledAt, durationMinutes) {
    const end = new Date(scheduledAt);
    end.setMinutes(end.getMinutes() + (durationMinutes ?? 60));
    return end;
}
const EMAIL_RE = /^[^s@]+@[^s@]+.[^s@]+$/;
/**
 * Optional attendees from the scheduling form: directory users by id and outside email addresses.
 * Returns undefined for a field the body leaves out, so a PATCH keeps what is saved.
 */
function parseOptionalAttendees(body, panelIds = []) {
    const ids = Array.isArray(body.optionalAttendeeIds)
        ? JSON.stringify([...new Set(body.optionalAttendeeIds.filter((id) => typeof id === 'string' && id.trim() !== ''))]
            .filter((id) => !panelIds.includes(id))
            .slice(0, 25))
        : undefined;
    const emails = Array.isArray(body.optionalAttendeeEmails)
        ? JSON.stringify([...new Set(body.optionalAttendeeEmails
                .filter((e) => typeof e === 'string')
                .map((e) => e.trim().toLowerCase())
                .filter((e) => e.length <= 254 && EMAIL_RE.test(e)))].slice(0, 25))
        : undefined;
    return { ids, emails };
}
function interviewDetailsWillChange(body, existing) {
    const optional = parseOptionalAttendees(body);
    if (optional.ids !== undefined && optional.ids !== (existing.optionalAttendeeIds ?? '[]'))
        return true;
    if (optional.emails !== undefined && optional.emails !== (existing.optionalAttendeeEmails ?? '[]'))
        return true;
    if (body.scheduledAt !== undefined && new Date(String(body.scheduledAt)).getTime() !== existing.scheduledAt.getTime()) {
        return true;
    }
    if (body.meetingLink !== undefined && (body.meetingLink || null) !== existing.meetingLink)
        return true;
    if (body.type !== undefined && body.type !== existing.type)
        return true;
    if (body.duration !== undefined && body.duration !== existing.duration)
        return true;
    if (body.location !== undefined && (body.location || null) !== existing.location)
        return true;
    if (body.description !== undefined && (body.description || null) !== existing.description)
        return true;
    if (body.interviewerIds !== undefined) {
        const next = JSON.stringify(body.interviewerIds);
        if (next !== existing.interviewerIds)
            return true;
    }
    return false;
}
async function markPastScheduledAsCompleted(rows) {
    const now = new Date();
    const toComplete = rows.filter((r) => r.status === 'SCHEDULED' && interviewEndTime(r.scheduledAt, r.duration) <= now);
    if (toComplete.length === 0)
        return rows;
    await prisma.interview.updateMany({
        where: { id: { in: toComplete.map((r) => r.id) } },
        data: { status: 'COMPLETED' },
    });
    const completedIds = new Set(toComplete.map((r) => r.id));
    return rows.map((r) => completedIds.has(r.id) ? { ...r, status: 'COMPLETED' } : r);
}
async function enrichInterviews(rows, auth) {
    const manageAll = auth ? await canManageAllInterviews(auth) : false;
    const normalized = await markPastScheduledAsCompleted(rows);
    const interviewIds = normalized.map((r) => r.id);
    const candidateIds = [...new Set(normalized.map((r) => r.candidateId))];
    const stageIds = [...new Set(normalized.map((r) => r.planStageId).filter(Boolean))];
    const interviewerIds = [
        ...new Set(normalized.flatMap((r) => {
            try {
                return JSON.parse(r.interviewerIds || '[]');
            }
            catch {
                return [];
            }
        })),
    ];
    const [candidates, feedbackRows, planStages, interviewers, panelLevels] = await Promise.all([
        prisma.candidate.findMany({
            where: { id: { in: candidateIds } },
            select: {
                id: true,
                name: true,
                role: true,
                email: true,
                resumeUrl: true,
                resumeFileName: true,
                createdBy: true,
            },
        }),
        interviewIds.length > 0
            ? prisma.feedback.findMany({
                where: { interviewId: { in: interviewIds } },
                orderBy: { createdAt: 'desc' },
            })
            : Promise.resolve([]),
        stageIds.length > 0
            ? prisma.interviewPlanStage.findMany({ where: { id: { in: stageIds } } })
            : Promise.resolve([]),
        interviewerIds.length > 0
            ? prisma.user.findMany({
                where: { id: { in: interviewerIds } },
                select: { id: true, name: true },
            })
            : Promise.resolve([]),
        listInterviewPanelLevels().catch(() => []),
    ]);
    const candidateById = new Map(candidates.map((c) => [c.id, c]));
    const stageById = new Map(planStages.map((s) => [s.id, s]));
    const interviewerNameById = new Map(interviewers.map((u) => [u.id, u.name]));
    const panelNameByOrder = new Map(panelLevels.map((l) => [l.order, l.name]));
    const latestFeedbackByInterview = new Map();
    for (const fb of feedbackRows) {
        if (!latestFeedbackByInterview.has(fb.interviewId)) {
            latestFeedbackByInterview.set(fb.interviewId, fb);
        }
    }
    return normalized.map((row) => {
        const c = candidateById.get(row.candidateId);
        const fb = latestFeedbackByInterview.get(row.id);
        const stage = row.planStageId ? stageById.get(row.planStageId) : undefined;
        const mapped = mapInterview(row);
        const interviewerNames = mapped.interviewerIds
            .map((id) => interviewerNameById.get(id))
            .filter((name) => Boolean(name));
        const panelName = stage?.order != null
            ? isAdditionalPlanStageOrder(stage.order)
                ? 'Combined panel'
                : panelNameByOrder.get(stage.order) ?? stage.name
            : undefined;
        return {
            ...mapped,
            stageName: stage?.name,
            stageOrder: stage?.order,
            panelName,
            interviewerNames,
            candidateName: c?.name,
            candidateRole: c?.role,
            candidateEmail: c?.email,
            candidateHasResume: !!(c?.resumeUrl || c?.resumeFileName),
            hasFeedback: !!fb,
            feedbackRecommendation: fb?.recommendation,
            // Reschedule / cancel: TA Operation on anything; others on what they organised or their own candidates.
            viewerCanManage: auth
                ? manageAll || row.scheduledBy === auth.userId || c?.createdBy === auth.userId
                : undefined,
        };
    });
}
function istDayBounds(now = new Date()) {
    const day = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now);
    const start = new Date(`${day}T00:00:00+05:30`);
    return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}
/** Interviews today on requirements this hiring or account manager owns. Calendar stays personal. */
router.get('/on-my-requirements-today', async (req, res) => {
    const role = req.auth.role;
    if (role !== 'HIRING_MANAGER' && role !== 'ACCOUNT_MANAGER') {
        return res.json({ count: 0 });
    }
    const requirementIds = await requirementIdsForAuth(req.auth);
    if (requirementIds.length === 0)
        return res.json({ count: 0 });
    const { start, end } = istDayBounds();
    const count = await prisma.interview.count({
        where: {
            requirementId: { in: requirementIds },
            status: { not: 'CANCELLED' },
            scheduledAt: { gte: start, lt: end },
        },
    });
    res.json({ count });
});
router.get('/', async (req, res) => {
    const listWhere = await buildInterviewListWhere(req.auth);
    const rows = await prisma.interview.findMany({
        where: listWhere,
        orderBy: { scheduledAt: 'desc' },
    });
    res.json(await enrichInterviews(rows, req.auth));
});
router.get('/by-candidate/:candidateId', async (req, res) => {
    try {
        await assertCanViewCandidate(req.auth, req.params.candidateId);
    }
    catch (err) {
        if (err instanceof CandidateAccessError) {
            return res.status(403).json({ error: err.message });
        }
        throw err;
    }
    // AND scope with candidateId — do not spread list-where over candidateId
    // (recruiters get { candidateId: { in: [...] } } which would overwrite the param).
    const scopeWhere = await buildInterviewListWhere(req.auth);
    const rows = await prisma.interview.findMany({
        where: {
            AND: [{ candidateId: req.params.candidateId }, scopeWhere],
        },
        orderBy: { scheduledAt: 'desc' },
    });
    res.json(await enrichInterviews(rows, req.auth));
});
router.get('/:id/candidate-resume', async (req, res) => {
    try {
        const interview = await prisma.interview.findUnique({ where: { id: req.params.id } });
        if (!interview)
            return res.status(404).json({ error: 'Interview not found' });
        await assertCanViewInterview(req.auth, req.params.id);
        const row = await prisma.candidate.findUnique({ where: { id: interview.candidateId } });
        if (!row)
            return res.status(404).json({ error: 'Candidate not found' });
        if (!row.resumeFileName)
            return res.status(404).json({ error: 'No resume uploaded' });
        const loaded = await loadCandidateResume(row);
        if (!loaded)
            return res.status(404).json({ error: 'Resume file missing' });
        res.setHeader('Content-Type', loaded.mime);
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(loaded.fileName)}"`);
        res.send(loaded.buffer);
    }
    catch (err) {
        if (err instanceof CandidateAccessError) {
            return res.status(403).json({ error: err.message });
        }
        console.error('Interview candidate resume failed:', err);
        res.status(500).json({ error: 'Failed to load resume' });
    }
});
router.get('/:id', async (req, res) => {
    const row = await prisma.interview.findUnique({ where: { id: req.params.id } });
    if (!row)
        return res.status(404).json({ error: 'Not found' });
    try {
        await assertCanViewInterview(req.auth, req.params.id);
    }
    catch (err) {
        if (err instanceof CandidateAccessError) {
            return res.status(403).json({ error: err.message });
        }
        throw err;
    }
    const [enriched] = await enrichInterviews([row], req.auth);
    res.json(enriched);
});
/** Renders the candidate and panel invites for the scheduling form. Nothing is saved or sent. */
/**
 * Recruiters and TA Managers schedule; TA Operation tag holders may too, whatever their role, so
 * they can cover a colleague who is away. Admin stays excluded (Developer always passes).
 */
function requireInterviewScheduler(req, res, next) {
    if (req.auth?.tags?.includes('ta_operation'))
        return next();
    return requireExactRoles(...INTERVIEW_SCHEDULERS)(req, res, next);
}
router.post('/invite-preview', requireExactRoles(), async (req, res) => {
    // Developer only: requireExactRoles() with no roles lets just the Developer through.
    const body = req.body ?? {};
    const candidateId = typeof body.candidateId === 'string' ? body.candidateId : '';
    const interviewId = typeof body.interviewId === 'string' && body.interviewId ? body.interviewId : undefined;
    try {
        if (interviewId)
            await assertCanManageInterview(req.auth, interviewId);
        else
            await assertCanScheduleForCandidate(req.auth, candidateId);
    }
    catch (err) {
        if (err instanceof CandidateAccessError)
            return res.status(403).json({ error: err.message });
        throw err;
    }
    const candidate = await prisma.candidate.findUnique({ where: { id: candidateId }, select: { requirementId: true } });
    const existing = interviewId
        ? await prisma.interview.findUnique({ where: { id: interviewId }, select: { candidateId: true, requirementId: true } })
        : null;
    if (interviewId && existing?.candidateId !== candidateId)
        return res.status(404).json({ error: 'Interview not found' });
    const requirementId = existing?.requirementId ?? candidate?.requirementId;
    if (!requirementId)
        return res.status(400).json({ error: 'Candidate is not linked to a job requirement' });
    const scheduledAt = new Date(typeof body.scheduledAt === 'string' && body.scheduledAt ? body.scheduledAt : Date.now());
    if (Number.isNaN(scheduledAt.getTime()))
        return res.status(400).json({ error: 'Invalid date and time' });
    if (!interviewId && isPastTime(body.scheduledAt)) {
        return res.status(400).json({ error: 'Date and time cannot be in the past' });
    }
    const stage = typeof body.planStageId === 'string' && body.planStageId
        ? await prisma.interviewPlanStage.findUnique({ where: { id: body.planStageId }, select: { name: true, interviewType: true } })
        : null;
    const interviewerIds = (Array.isArray(body.interviewerIds) ? body.interviewerIds : [])
        .filter((id) => typeof id === 'string')
        .slice(0, 25);
    const online = body.createOnlineMeeting !== false;
    const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
    const meetingLink = online && !invalidMeetingLink(body.meetingLink) ? text(body.meetingLink, 2000) || null : null;
    const duration = Number(body.duration);
    const preview = await previewInterviewInvites({
        interviewId,
        candidateId,
        requirementId,
        type: stage?.interviewType ?? (typeof body.type === 'string' ? body.type : 'TECHNICAL'),
        stageName: stage?.name,
        scheduledAt,
        duration: Number.isFinite(duration) && duration > 0 ? Math.min(duration, 600) : null,
        meetingLink,
        location: online ? null : text(body.location, 300) || null,
        description: text(body.description, 4000) || null,
        interviewerIds: JSON.stringify(interviewerIds),
        optionalAttendeeIds: parseOptionalAttendees(body, interviewerIds).ids ?? '[]',
        optionalAttendeeEmails: parseOptionalAttendees(body).emails ?? '[]',
        online,
    });
    res.json(preview);
});
router.post('/', requireInterviewScheduler, async (req, res) => {
    const body = req.body;
    if (isPastTime(body.scheduledAt)) {
        return res.status(400).json({ error: 'Date and time cannot be in the past' });
    }
    const planStageId = typeof body.planStageId === 'string' ? body.planStageId : '';
    if (!planStageId) {
        return res.status(400).json({ error: 'Interview stage is required' });
    }
    if (invalidMeetingLink(body.meetingLink)) {
        return res.status(400).json({ error: 'Meeting link must start with https://' });
    }
    // The scheduler becomes able to view this interview (and the candidate's resume through it),
    // so they must already have access to the candidate.
    try {
        await assertCanScheduleForCandidate(req.auth, String(body.candidateId ?? ''));
    }
    catch (err) {
        if (err instanceof CandidateAccessError)
            return res.status(403).json({ error: err.message });
        throw err;
    }
    try {
        const { stage } = await assertCanScheduleStage(body.requirementId, body.candidateId, planStageId);
        const interviewerIds = Array.isArray(body.interviewerIds) ? body.interviewerIds : [];
        if (interviewerIds.length === 0) {
            return res.status(400).json({ error: 'Select at least one interviewer' });
        }
        await assertInterviewerIdsAllowedForStage(stage.order, interviewerIds, stage.name, JSON.parse(stage.defaultInterviewerIds || '[]'));
        const interviewType = body.type ?? stage.interviewType;
        const createOnlineMeeting = body.createOnlineMeeting !== false;
        const meetingLinkRaw = typeof body.meetingLink === 'string' ? body.meetingLink.trim() : '';
        const locationRaw = typeof body.location === 'string' ? body.location.trim() : '';
        const meetingLink = createOnlineMeeting ? meetingLinkRaw || null : null;
        const location = createOnlineMeeting ? null : locationRaw || null;
        // Teams options only mean something for an online meeting.
        const recordAutomatically = createOnlineMeeting && body.recordAutomatically === true;
        const allowEveryoneToPresent = createOnlineMeeting && body.allowEveryoneToPresent === true;
        const row = await prisma.interview.create({
            data: {
                candidateId: body.candidateId,
                requirementId: body.requirementId,
                planStageId,
                scheduledAt: new Date(body.scheduledAt),
                scheduledBy: req.auth.userId,
                interviewerIds: JSON.stringify(interviewerIds),
                type: interviewType,
                status: body.status ?? 'SCHEDULED',
                meetingLink,
                duration: body.duration ?? stage.defaultDuration,
                location,
                description: body.description,
                recordAutomatically,
                allowEveryoneToPresent,
                optionalAttendeeIds: parseOptionalAttendees(body, interviewerIds).ids ?? '[]',
                optionalAttendeeEmails: parseOptionalAttendees(body).emails ?? '[]',
            },
        });
        await sendScheduledAndRespond(res, row, body, req, { createOnlineMeeting });
    }
    catch (err) {
        if (err instanceof ScheduleStageError) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        throw err;
    }
});
async function sendScheduledAndRespond(res, row, body, req, calendarOptions) {
    const synced = await prepareInterviewCalendar(row, calendarOptions);
    notifyInterviewScheduled({
        id: synced.id,
        type: synced.type,
        scheduledAt: synced.scheduledAt,
        meetingLink: synced.meetingLink,
        location: synced.location,
        description: synced.description,
        duration: synced.duration,
        interviewerIds: synced.interviewerIds,
        candidateId: synced.candidateId,
        requirementId: synced.requirementId,
        calendarEventId: synced.calendarEventId,
        calendarSequence: synced.calendarSequence,
        planStageId: synced.planStageId,
    });
    const stage = row.planStageId
        ? await prisma.interviewPlanStage.findUnique({ where: { id: row.planStageId } })
        : null;
    await logActivity({
        entityType: 'INTERVIEW',
        entityId: row.id,
        action: 'SCHEDULED',
        performedBy: req.auth.userId,
        performerRole: req.auth.role,
        details: { candidateId: body.candidateId, type: row.type, planStageId: row.planStageId },
    });
    await logCandidateInterviewActivity({
        candidateId: String(body.candidateId),
        interviewId: row.id,
        action: 'INTERVIEW_SCHEDULED',
        performedBy: req.auth.userId,
        performerRole: req.auth.role,
        details: {
            stageName: stage?.name ?? row.type.replace(/_/g, ' '),
            scheduledAt: row.scheduledAt.toISOString(),
            type: row.type,
        },
    });
    const [enriched] = await enrichInterviews([synced], req.auth);
    res.status(201).json(enriched);
}
router.patch('/:id', requireInterviewScheduler, async (req, res) => {
    const existing = await prisma.interview.findUnique({ where: { id: req.params.id } });
    if (!existing)
        return res.status(404).json({ error: 'Not found' });
    try {
        await assertCanManageInterview(req.auth, req.params.id);
    }
    catch (err) {
        if (err instanceof CandidateAccessError) {
            return res.status(403).json({ error: err.message });
        }
        throw err;
    }
    const feedbackCount = await prisma.feedback.count({ where: { interviewId: req.params.id } });
    if (feedbackCount > 0) {
        return res.status(403).json({ error: 'Interview cannot be edited after feedback has been submitted' });
    }
    const body = req.body;
    if (invalidMeetingLink(body.meetingLink)) {
        return res.status(400).json({ error: 'Meeting link must start with https://' });
    }
    if (body.scheduledAt !== undefined &&
        new Date(String(body.scheduledAt)).getTime() !== existing.scheduledAt.getTime() &&
        isPastTime(body.scheduledAt)) {
        return res.status(400).json({ error: 'Date and time cannot be in the past' });
    }
    if (body.candidateId !== undefined && body.candidateId !== existing.candidateId) {
        try {
            await assertCanScheduleForCandidate(req.auth, String(body.candidateId));
        }
        catch (err) {
            if (err instanceof CandidateAccessError)
                return res.status(403).json({ error: err.message });
            throw err;
        }
    }
    const nextCandidateId = body.candidateId ?? existing.candidateId;
    const nextRequirementId = body.requirementId ?? existing.requirementId;
    const nextPlanStageId = body.planStageId ?? existing.planStageId;
    if (nextPlanStageId && (nextPlanStageId !== existing.planStageId || nextCandidateId !== existing.candidateId)) {
        try {
            await assertCanScheduleStage(nextRequirementId, nextCandidateId, nextPlanStageId, req.params.id);
        }
        catch (err) {
            if (err instanceof ScheduleStageError) {
                return res.status(err.statusCode).json({ error: err.message });
            }
            throw err;
        }
    }
    else if (!nextPlanStageId && existing.planStageId) {
        return res.status(400).json({ error: 'Interview stage is required' });
    }
    try {
        await assertCandidateInInterviewStage(nextCandidateId, nextRequirementId);
    }
    catch (err) {
        if (err instanceof ScheduleStageError) {
            return res.status(err.statusCode).json({ error: err.message });
        }
        throw err;
    }
    const stageForPanel = nextPlanStageId
        ? await prisma.interviewPlanStage.findUnique({ where: { id: nextPlanStageId } })
        : null;
    if (body.interviewerIds !== undefined && stageForPanel) {
        const interviewerIds = Array.isArray(body.interviewerIds) ? body.interviewerIds : [];
        if (interviewerIds.length === 0) {
            return res.status(400).json({ error: 'Select at least one interviewer' });
        }
        try {
            await assertInterviewerIdsAllowedForStage(stageForPanel.order, interviewerIds, stageForPanel.name, JSON.parse(stageForPanel.defaultInterviewerIds || '[]'));
        }
        catch (err) {
            if (err instanceof ScheduleStageError) {
                return res.status(err.statusCode).json({ error: err.message });
            }
            throw err;
        }
    }
    const data = {};
    if (body.candidateId !== undefined)
        data.candidateId = body.candidateId;
    if (body.requirementId !== undefined)
        data.requirementId = body.requirementId;
    if (body.planStageId !== undefined)
        data.planStageId = body.planStageId;
    if (body.scheduledAt !== undefined)
        data.scheduledAt = new Date(body.scheduledAt);
    if (body.interviewerIds !== undefined) {
        data.interviewerIds = JSON.stringify(body.interviewerIds);
    }
    if (body.type !== undefined)
        data.type = body.type;
    if (body.status !== undefined)
        data.status = body.status;
    if (body.meetingLink !== undefined)
        data.meetingLink = body.meetingLink || null;
    if (body.duration !== undefined)
        data.duration = body.duration;
    if (body.location !== undefined)
        data.location = body.location || null;
    if (body.description !== undefined)
        data.description = body.description || null;
    {
        const panelIds = Array.isArray(body.interviewerIds)
            ? body.interviewerIds.filter((id) => typeof id === 'string')
            : JSON.parse(existing.interviewerIds || '[]');
        const optional = parseOptionalAttendees(body, panelIds);
        if (optional.ids !== undefined)
            data.optionalAttendeeIds = optional.ids;
        if (optional.emails !== undefined)
            data.optionalAttendeeEmails = optional.emails;
    }
    if (typeof body.recordAutomatically === 'boolean')
        data.recordAutomatically = body.recordAutomatically;
    if (typeof body.allowEveryoneToPresent === 'boolean') {
        data.allowEveryoneToPresent = body.allowEveryoneToPresent;
    }
    if (body.createOnlineMeeting === false) {
        data.meetingLink = null;
        data.recordAutomatically = false;
        data.allowEveryoneToPresent = false;
    }
    const meetingOptionsChanged = (data.recordAutomatically !== undefined && data.recordAutomatically !== existing.recordAutomatically) ||
        (data.allowEveryoneToPresent !== undefined &&
            data.allowEveryoneToPresent !== existing.allowEveryoneToPresent);
    if (interviewDetailsWillChange(body, existing)) {
        data.calendarSequence = existing.calendarSequence + 1;
    }
    const row = await prisma.interview.update({ where: { id: req.params.id }, data });
    const rescheduled = body.scheduledAt !== undefined &&
        new Date(body.scheduledAt).getTime() !== existing.scheduledAt.getTime();
    const interviewDetailsChanged = interviewDetailsWillChange(body, existing);
    let synced = row;
    if (interviewDetailsChanged) {
        const createOnlineMeeting = body.createOnlineMeeting !== undefined
            ? body.createOnlineMeeting !== false
            : Boolean(existing.meetingLink);
        synced = await prepareInterviewCalendar(row, {
            createOnlineMeeting,
            ...(meetingOptionsChanged ? { applyMeetingOptions: true } : {}),
        });
        notifyInterviewUpdated({
            id: synced.id,
            type: synced.type,
            scheduledAt: synced.scheduledAt,
            meetingLink: synced.meetingLink,
            location: synced.location,
            description: synced.description,
            duration: synced.duration,
            interviewerIds: synced.interviewerIds,
            candidateId: synced.candidateId,
            requirementId: synced.requirementId,
            calendarEventId: synced.calendarEventId,
            calendarSequence: synced.calendarSequence,
            planStageId: synced.planStageId,
        }, { rescheduled });
    }
    else if (meetingOptionsChanged) {
        // Only recording / presenter options changed: update the Teams meeting, send no new invites.
        await syncInterviewMeetingOptions(row.id, row.meetingLink, {
            recordAutomatically: row.recordAutomatically,
            allowEveryoneToPresent: row.allowEveryoneToPresent,
        });
    }
    const stage = row.planStageId
        ? await prisma.interviewPlanStage.findUnique({ where: { id: row.planStageId } })
        : null;
    await logActivity({
        entityType: 'INTERVIEW',
        entityId: row.id,
        action: rescheduled ? 'RESCHEDULED' : 'UPDATED',
        performedBy: req.auth.userId,
        performerRole: req.auth.role,
        details: rescheduled
            ? { scheduledAt: row.scheduledAt.toISOString() }
            : undefined,
    });
    await logCandidateInterviewActivity({
        candidateId: row.candidateId,
        interviewId: row.id,
        action: rescheduled ? 'INTERVIEW_RESCHEDULED' : 'INTERVIEW_UPDATED',
        performedBy: req.auth.userId,
        performerRole: req.auth.role,
        details: {
            stageName: stage?.name,
            scheduledAt: row.scheduledAt.toISOString(),
            type: row.type,
        },
    });
    const [enriched] = await enrichInterviews([synced], req.auth);
    res.json(enriched);
});
router.patch('/:id/status', requireInterviewScheduler, async (req, res) => {
    const existing = await prisma.interview.findUnique({ where: { id: req.params.id } });
    if (!existing)
        return res.status(404).json({ error: 'Not found' });
    try {
        await assertCanManageInterview(req.auth, req.params.id);
    }
    catch (err) {
        if (err instanceof CandidateAccessError) {
            return res.status(403).json({ error: err.message });
        }
        throw err;
    }
    const row = await prisma.interview.update({
        where: { id: req.params.id },
        data: { status: req.body.status },
    });
    const stage = row.planStageId
        ? await prisma.interviewPlanStage.findUnique({ where: { id: row.planStageId } })
        : null;
    await logActivity({
        entityType: 'INTERVIEW',
        entityId: row.id,
        action: 'STATUS_CHANGED',
        performedBy: req.auth.userId,
        performerRole: req.auth.role,
        details: { status: req.body.status },
    });
    const status = String(req.body.status ?? '');
    if (status === 'CANCELLED') {
        const cancelledRow = await prisma.interview.update({
            where: { id: row.id },
            data: { calendarSequence: row.calendarSequence + 1 },
        });
        notifyInterviewCancelled({
            id: cancelledRow.id,
            type: cancelledRow.type,
            scheduledAt: cancelledRow.scheduledAt,
            meetingLink: cancelledRow.meetingLink,
            location: cancelledRow.location,
            description: cancelledRow.description,
            duration: cancelledRow.duration,
            interviewerIds: cancelledRow.interviewerIds,
            candidateId: cancelledRow.candidateId,
            requirementId: cancelledRow.requirementId,
            calendarEventId: cancelledRow.calendarEventId,
            calendarSequence: cancelledRow.calendarSequence,
            planStageId: cancelledRow.planStageId,
        });
        await logCandidateInterviewActivity({
            candidateId: row.candidateId,
            interviewId: row.id,
            action: 'INTERVIEW_CANCELLED',
            performedBy: req.auth.userId,
            performerRole: req.auth.role,
            details: {
                stageName: stage?.name,
                scheduledAt: row.scheduledAt.toISOString(),
                type: row.type,
            },
        });
    }
    const [enriched] = await enrichInterviews([row], req.auth);
    res.json(enriched);
});
router.delete('/:id', requireRoles('ADMIN'), async (req, res) => {
    await prisma.interview.delete({ where: { id: req.params.id } });
    res.status(204).send();
});
export default router;
