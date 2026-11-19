import { prisma } from './prisma.js';
import { env } from '../config/env.js';
import { interviewEndTime } from './calendarInvite.js';
import { fillTemplate } from '../email-templates/workflow.js';
import { interviewInvitePreviewDocument, interviewPrepItems, renderInterviewInviteBody } from '../email-templates/interviewInvite.js';
import { getEmailBrandInlineAttachments } from '../email-templates/assets.js';
import { addM365EventInlineImages, applyTeamsMeetingOptions, calendarOrganizerEmail, cancelM365InterviewEvent, createM365InterviewEvent, createTeamsOnlineMeeting, deletePrivateBusyHold, isM365CalendarEnabled, isTeamsJoinUrl, shouldAutoCreateTeamsMeeting, updateM365InterviewEvent, } from '../integrations/m365/calendar.js';
import { getInterviewerUsers, getUserEmailsByIds } from './emailRecipients.js';
/**
 * New invites are organized from the scheduler's own Outlook calendar when their address is in
 * the tenant (same domain as the shared organizer, or M365_CALENDAR_ORGANIZER_DOMAINS).
 * M365_CALENDAR_USE_SCHEDULER_MAILBOX=false keeps everything on the shared mailbox.
 */
async function schedulerOrganizerEmail(interviewId) {
    const flag = process.env.M365_CALENDAR_USE_SCHEDULER_MAILBOX?.trim().toLowerCase();
    if (flag === 'false' || flag === '0')
        return undefined;
    const interview = await prisma.interview.findUnique({ where: { id: interviewId }, select: { scheduledBy: true } });
    if (!interview?.scheduledBy)
        return undefined;
    const user = await prisma.user.findUnique({ where: { id: interview.scheduledBy }, select: { email: true, status: true } });
    const email = user?.status === 'ACTIVE' ? user.email?.trim().toLowerCase() : undefined;
    if (!email)
        return undefined;
    const domains = (process.env.M365_CALENDAR_ORGANIZER_DOMAINS || calendarOrganizerEmail().split('@')[1] || '')
        .split(',')
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean);
    return domains.includes(email.split('@')[1] ?? '') ? email : undefined;
}
const IST_PARTS = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
});
function interviewInviteWhen(date) {
    const parts = IST_PARTS.formatToParts(date);
    const pick = (type) => parts.find((part) => part.type === type)?.value ?? '';
    const day = Number(pick('day'));
    const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] ?? 'th');
    return {
        date: `${pick('weekday')}, ${day}${suffix} ${pick('month')} ${pick('year')}`,
        time: `${pick('hour')}:${pick('minute')} ${pick('dayPeriod').toUpperCase()}`,
    };
}
function durationLabel(minutes) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const h = hours ? `${hours} hour${hours > 1 ? 's' : ''}` : '';
    const m = rest ? `${rest} minutes` : '';
    return [h, m].filter(Boolean).join(' ') || `${minutes} minutes`;
}
async function requirementRecruiters(requirementId) {
    const requirement = await prisma.requirement.findUnique({
        where: { id: requirementId },
        select: { recruiters: true },
    });
    let ids = [];
    try {
        const parsed = JSON.parse(requirement?.recruiters || '[]');
        ids = Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    }
    catch {
        ids = [];
    }
    const users = ids.length
        ? await prisma.user.findMany({ where: { id: { in: ids }, status: 'ACTIVE' }, select: { name: true, email: true } })
        : [];
    const names = users.map((user) => user.name).filter(Boolean);
    return {
        ids,
        names: names.length ? names.join(', ') : 'Talent Acquisition',
        email: users.find((user) => user.email)?.email ?? calendarOrganizerEmail(),
    };
}
function candidateMeta(totalExperience, currentCompany) {
    const raw = totalExperience?.trim() ?? '';
    const experience = raw ? `${/^\d+(\.\d+)?$/.test(raw) ? `${raw} years` : raw} experience` : '';
    return [experience, currentCompany?.trim()].filter(Boolean).join(' · ');
}
function jsonStrings(raw) {
    try {
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string' && v.trim() !== '') : [];
    }
    catch {
        return [];
    }
}
/** Optional attendees get the panel invite but are not on the panel and give no feedback. */
async function optionalInvitees(src) {
    let ids = src.optionalAttendeeIds;
    let emails = src.optionalAttendeeEmails;
    if ((ids === undefined || emails === undefined) && src.interviewId) {
        const row = await prisma.interview.findUnique({
            where: { id: src.interviewId },
            select: { optionalAttendeeIds: true, optionalAttendeeEmails: true },
        });
        ids ??= row?.optionalAttendeeIds;
        emails ??= row?.optionalAttendeeEmails;
    }
    const users = await getUserEmailsByIds(jsonStrings(ids));
    return [
        ...users.map((u) => ({ email: u.email, name: u.name })),
        ...jsonStrings(emails).map((email) => ({ email: email.trim(), name: email.trim().split('@')[0] })),
    ];
}
export async function buildInviteContext(src) {
    const [candidate, requirement, interviewers, recruiters] = await Promise.all([
        prisma.candidate.findUnique({
            where: { id: src.candidateId },
            select: { name: true, email: true, totalExperience: true, currentCompany: true },
        }),
        prisma.requirement.findUnique({
            where: { id: src.requirementId },
            select: { title: true, client: true, projectName: true },
        }),
        getInterviewerUsers(src.interviewerIds),
        requirementRecruiters(src.requirementId),
    ]);
    const optional = await optionalInvitees(src);
    const candidateName = candidate?.name ?? 'Candidate';
    const stageLabel = src.stageName ?? src.type.replace(/_/g, ' ');
    const jobTitle = requirement?.title ?? 'Open role';
    const minutes = src.duration ?? 60;
    const start = interviewInviteWhen(src.scheduledAt);
    const end = interviewInviteWhen(interviewEndTime(src.scheduledAt, minutes));
    const teams = !src.meetingLink || /teams\.(microsoft|live)\.com/i.test(src.meetingLink);
    const location = src.location?.trim() ?? '';
    const people = [];
    if (candidate?.email)
        people.push({ email: candidate.email, name: candidate.name, role: 'candidate' });
    for (const person of interviewers) {
        if (people.some((p) => p.email.toLowerCase() === person.email.toLowerCase()))
            continue;
        people.push({ email: person.email, name: person.name, role: 'panel' });
    }
    for (const person of optional) {
        if (people.some((p) => p.email.toLowerCase() === person.email.toLowerCase()))
            continue;
        people.push({ email: person.email, name: person.name, role: 'panel', optional: true });
    }
    const optionalNames = people.filter((p) => p.optional).map((p) => p.name);
    const origin = env.clientOrigin.replace(/\/$/, '');
    return {
        summary: `Interview: ${candidateName} - ${jobTitle} - ${stageLabel}`,
        eventLocation: src.online ? (teams ? 'Microsoft Teams Meeting' : 'Online meeting') : location || 'In person',
        people,
        values: {
            candidateName,
            jobTitle,
            interviewRound: stageLabel,
            interviewDate: start.date,
            interviewTime: start.time,
            interviewTimeRange: `${start.time} – ${end.time}`,
            interviewDuration: durationLabel(minutes),
            interviewMode: src.online ? (teams ? 'Microsoft Teams (video call)' : 'Video call') : 'In person',
            interviewModeShort: src.online ? (teams ? 'Teams' : 'Video call') : 'In person',
            interviewWhere: src.online
                ? 'Online. Use the Join button in this invite.'
                : location || 'IGS office. Your recruiter will confirm the address.',
            project: requirement?.projectName?.trim() || requirement?.client?.trim() || jobTitle,
            recruiterName: recruiters.names,
            recruiterEmail: recruiters.email,
            panelNames: (interviewers.map((person) => person.name).join(', ') || 'To be confirmed') +
                (optionalNames.length ? ` (optional: ${optionalNames.join(', ')})` : ''),
            candidateMeta: candidateMeta(candidate?.totalExperience, candidate?.currentCompany),
            panelNotes: src.description?.trim() ?? '',
            prepItems: interviewPrepItems(src.online, teams).join('\n'),
            meetingLink: src.meetingLink ?? '',
            portalUrl: src.interviewId ? `${origin}/interviews/${src.interviewId}` : `${origin}/interviews`,
        },
    };
}
/** Subject and event body for one person. Panel notes never reach the candidate. */
export function buildInviteMessage(template, person, values, fallbackSubject, options = {}) {
    const personal = {
        ...values,
        panelName: person.name,
        ...(person.role === 'candidate' ? { candidateName: person.name, panelNotes: '' } : {}),
    };
    return {
        subject: fillTemplate(template.subject, personal).trim() || fallbackSubject,
        bodyHtml: renderInterviewInviteBody(person.role, template.body, personal, options),
    };
}
export async function syncInterviewCalendar(ctx) {
    const online = ctx.createOnlineMeeting ?? (Boolean(ctx.meetingLink) || !ctx.location);
    const invite = await buildInviteContext({ ...ctx, online, stageName: ctx.stageName });
    let meetingLink = ctx.meetingLink;
    let calendarEventId = ctx.calendarEventId;
    const calendarSequence = ctx.calendarSequence;
    const end = interviewEndTime(ctx.scheduledAt, ctx.duration);
    const holds = await readHolds(ctx.interviewId);
    // Anyone who received an invite always gets its cancellation, so no stale event stays in a calendar.
    if (ctx.cancelled) {
        if (calendarEventId && !holds.some((hold) => hold.eventId === calendarEventId)) {
            const cancelResult = await cancelM365InterviewEvent(calendarEventId);
            if (!cancelResult.ok && cancelResult.reason === 'error')
                console.error('[calendar]', cancelResult.message);
        }
        for (const hold of holds) {
            if (hold.mailbox === 'organizer') {
                const cancelResult = await cancelM365InterviewEvent(hold.eventId, holdOrganizer(hold));
                if (!cancelResult.ok && cancelResult.reason === 'error')
                    console.error('[calendar]', cancelResult.message);
            }
            else
                await deletePrivateBusyHold(hold.email, hold.eventId);
        }
        await writeHolds(ctx.interviewId, []);
        // Outlook's cancel notice can only carry plain text, so the designed "Interview cancelled"
        // emails follow it — only to people who had an invite (all of them for older interviews).
        const invited = new Set(holds.map((hold) => hold.email.toLowerCase()));
        if (invited.size > 0 || calendarEventId) {
            await sendInterviewCancelledMails(ctx, invite, invited.size > 0 ? invited : null).catch((err) => console.error('[calendar] cancellation email failed:', err));
        }
        return { meetingLink, calendarEventId, calendarSequence };
    }
    const sharedOrganizer = calendarOrganizerEmail();
    // Whether the Teams meeting already carries ctx.meetingOptions, and whose mailbox hosts it.
    let meetingOptionsApplied = false;
    let meetingHost;
    if (!meetingLink && shouldAutoCreateTeamsMeeting() && ctx.createOnlineMeeting !== false) {
        const meeting = await createTeamsOnlineMeeting({
            subject: invite.summary,
            start: ctx.scheduledAt,
            end,
            organizer: ctx.organizerEmail,
            options: ctx.meetingOptions,
        });
        if (meeting.ok) {
            meetingLink = meeting.joinUrl;
            meetingOptionsApplied = true;
            meetingHost = ctx.organizerEmail || sharedOrganizer;
        }
        else
            console.error('[calendar]', meeting.message);
    }
    const known = new Set(holds.map((hold) => hold.eventId));
    if (calendarEventId && !known.has(calendarEventId)) {
        const cancelResult = await cancelM365InterviewEvent(calendarEventId);
        if (!cancelResult.ok && cancelResult.reason === 'error')
            console.error('[calendar]', cancelResult.message);
        calendarEventId = null;
    }
    const people = invite.people;
    // Each side's workflow template is its single on/off switch: off means no new invites and
    // no updates, while invites already sent are left as they are.
    const { getWorkflowTemplates } = await import('./workflowMail.js');
    const templates = await getWorkflowTemplates();
    const sharedValues = { ...invite.values, meetingLink: meetingLink ?? '' };
    const nextHolds = [];
    for (const person of people) {
        const template = person.role === 'candidate' ? templates.interviewScheduledCandidate : templates.interviewScheduledPanel;
        const existingHold = holds.find((hold) => hold.email === person.email.toLowerCase() && hold.mailbox === 'organizer');
        if (!template.enabled) {
            if (existingHold)
                nextHolds.push(existingHold);
            continue;
        }
        const buildInput = (logo) => ({
            ...buildInviteMessage(template, person, sharedValues, invite.summary, { logo }),
            start: ctx.scheduledAt,
            end,
            location: invite.eventLocation,
            attendees: [{ email: person.email, name: person.name }],
        });
        // The Stitch ATS | IGS logo image, attached to the event inline.
        const logoImages = getEmailBrandInlineAttachments(buildInput(true).bodyHtml);
        const key = person.email.toLowerCase();
        const existing = existingHold;
        // Standalone onlineMeetings needs a Teams application access policy; when that failed, let the
        // first event host the Teams meeting and reuse its join link for everyone else.
        const hostTeams = !meetingLink && ctx.createOnlineMeeting !== false && shouldAutoCreateTeamsMeeting();
        // Existing invites stay with the mailbox that sent them; new ones go out from the scheduler's
        // calendar, falling back to the shared mailbox when theirs is not reachable.
        let organizer = existing ? holdOrganizer(existing) : ctx.organizerEmail || sharedOrganizer;
        const attachLogo = async (eventId) => {
            const attached = await addM365EventInlineImages(eventId, logoImages, organizer);
            if (!attached.ok)
                console.error('[calendar] logo not attached:', attached.message);
            return attached.ok;
        };
        if (existing) {
            const logo = await attachLogo(existing.eventId);
            const result = await updateM365InterviewEvent(existing.eventId, { ...buildInput(logo), createTeamsMeeting: hostTeams }, organizer);
            if (!result.ok) {
                if (result.reason === 'error')
                    console.error('[calendar]', result.message);
                nextHolds.push(existing);
                continue;
            }
            if (hostTeams && result.meetingLink) {
                meetingLink = result.meetingLink;
                meetingHost = organizer;
                sharedValues.meetingLink = meetingLink;
                const patched = await updateM365InterviewEvent(result.eventId, buildInput(logo), organizer);
                if (!patched.ok && patched.reason === 'error')
                    console.error('[calendar]', patched.message);
            }
            nextHolds.push(existing);
            if (person.role === 'candidate')
                calendarEventId = existing.eventId;
            continue;
        }
        // New invite: create the event with no attendees (nothing is sent yet), let it host the Teams
        // meeting and attach the logo, then add the attendee. Adding the attendee sends exactly one
        // invitation, already carrying the Join button, the meeting link and the logo.
        const draftInput = { ...buildInput(true), attendees: [], createTeamsMeeting: hostTeams };
        let draft = await createM365InterviewEvent(draftInput, organizer);
        if (!draft.ok && organizer !== sharedOrganizer) {
            console.error('[calendar] scheduler mailbox failed, using shared organizer:', draft.message);
            organizer = sharedOrganizer;
            draft = await createM365InterviewEvent(draftInput, organizer);
        }
        if (!draft.ok) {
            if (draft.reason === 'error')
                console.error('[calendar]', draft.message);
            continue;
        }
        if (hostTeams && draft.meetingLink) {
            meetingLink = draft.meetingLink;
            meetingHost = organizer;
            sharedValues.meetingLink = meetingLink;
        }
        const logo = await attachLogo(draft.eventId);
        const sent = await updateM365InterviewEvent(draft.eventId, buildInput(logo), organizer);
        if (!sent.ok) {
            if (sent.reason === 'error')
                console.error('[calendar]', sent.message);
            // Nobody was invited yet; remove the private draft so no orphan stays in the calendar.
            await deletePrivateBusyHold(organizer, draft.eventId);
            continue;
        }
        const result = sent;
        nextHolds.push({ email: key, eventId: result.eventId, mailbox: 'organizer', organizer });
        if (person.role === 'candidate')
            calendarEventId = result.eventId;
    }
    const kept = new Set(nextHolds.map((hold) => hold.eventId));
    for (const hold of holds) {
        if (kept.has(hold.eventId))
            continue;
        if (hold.mailbox === 'organizer')
            await cancelM365InterviewEvent(hold.eventId, holdOrganizer(hold));
        else
            await deletePrivateBusyHold(hold.email, hold.eventId);
    }
    await writeHolds(ctx.interviewId, nextHolds);
    if (!calendarEventId && nextHolds[0])
        calendarEventId = nextHolds[0].eventId;
    // Event-hosted (or previously created) Teams meetings get the options set after the fact.
    if (ctx.meetingOptions && !meetingOptionsApplied && isTeamsJoinUrl(meetingLink)) {
        const applied = await applyTeamsMeetingOptions(meetingLink, [meetingHost ?? '', ctx.organizerEmail ?? '', sharedOrganizer], ctx.meetingOptions);
        if (!applied.ok)
            console.error('[calendar]', applied.message);
    }
    return { meetingLink, calendarEventId, calendarSequence };
}
/** Applies just the meeting options (no invite updates) — for edits that change only those. */
export async function syncInterviewMeetingOptions(interviewId, meetingLink, options) {
    if (!isTeamsJoinUrl(meetingLink))
        return;
    const holds = await readHolds(interviewId);
    const organizers = [
        ...holds.filter((hold) => hold.mailbox === 'organizer').map(holdOrganizer),
        (await schedulerOrganizerEmail(interviewId)) ?? '',
        calendarOrganizerEmail(),
    ];
    const applied = await applyTeamsMeetingOptions(meetingLink, organizers, options);
    if (!applied.ok)
        console.error('[calendar]', applied.message);
}
/** Designed cancellation emails: one to the candidate, one to the panel (recruiter / TA on CC). */
async function sendInterviewCancelledMails(ctx, invite, invited) {
    const { sendWorkflowMail } = await import('./workflowMail.js');
    const wasInvited = (person) => !invited || invited.has(person.email.toLowerCase());
    const candidate = invite.people.find((person) => person.role === 'candidate' && wasInvited(person));
    const panel = invite.people.filter((person) => person.role === 'panel' && wasInvited(person));
    const recruiterIds = (await requirementRecruiters(ctx.requirementId)).ids;
    const values = { ...invite.values, meetingLink: '' };
    if (candidate) {
        const result = await sendWorkflowMail({
            key: 'interviewCancelledCandidate',
            context: { requirementId: ctx.requirementId, recruiterIds, candidate, values },
        });
        if (!result.sent && result.reason === 'error')
            console.error('[calendar] candidate cancellation email:', result.message);
    }
    if (panel.length) {
        const result = await sendWorkflowMail({
            key: 'interviewCancelledPanel',
            context: { requirementId: ctx.requirementId, recruiterIds, panelEmails: panel, values },
        });
        if (!result.sent && result.reason === 'error')
            console.error('[calendar] panel cancellation email:', result.message);
    }
}
/** Exactly what each side will receive, before anything is saved or sent. */
export async function previewInterviewInvites(src) {
    const { getWorkflowTemplates } = await import('./workflowMail.js');
    const [templates, invite] = await Promise.all([getWorkflowTemplates(), buildInviteContext(src)]);
    // Teams links are created on send; show the button with a stand-in link until then.
    const values = src.online && !invite.values.meetingLink
        ? { ...invite.values, meetingLink: 'https://teams.microsoft.com/' }
        : invite.values;
    const side = (role) => {
        const template = role === 'candidate' ? templates.interviewScheduledCandidate : templates.interviewScheduledPanel;
        const recipients = invite.people.filter((person) => person.role === role);
        const sample = recipients[0] ?? {
            role,
            email: '',
            name: role === 'candidate' ? invite.values.candidateName : 'Panel member',
        };
        const message = buildInviteMessage(template, sample, values, invite.summary);
        return {
            enabled: template.enabled,
            recipients: recipients.map(({ name, email }) => ({ name, email })),
            subject: message.subject,
            html: interviewInvitePreviewDocument(message.bodyHtml),
        };
    };
    return { calendarConfigured: isM365CalendarEnabled(), candidate: side('candidate'), panel: side('panel') };
}
function holdOrganizer(hold) {
    return hold.organizer || calendarOrganizerEmail();
}
function holdsKey(interviewId) {
    return `interview_private_holds:${interviewId}`;
}
async function readHolds(interviewId) {
    const row = await prisma.appSetting.findUnique({ where: { key: holdsKey(interviewId) } });
    if (!row)
        return [];
    try {
        const parsed = JSON.parse(row.value);
        return Array.isArray(parsed)
            ? parsed
                .filter((hold) => hold && hold.email && hold.eventId)
                .map((hold) => ({
                email: hold.email,
                eventId: hold.eventId,
                mailbox: hold.mailbox || hold.email,
                organizer: hold.organizer,
            }))
            : [];
    }
    catch {
        return [];
    }
}
async function writeHolds(interviewId, holds) {
    await prisma.appSetting.upsert({
        where: { key: holdsKey(interviewId) },
        create: { key: holdsKey(interviewId), value: JSON.stringify(holds), updatedBy: 'system' },
        update: { value: JSON.stringify(holds), updatedBy: 'system' },
    });
}
export async function releasePrivateBusyHold(interviewId, email) {
    const key = email.trim().toLowerCase();
    const existing = await readHolds(interviewId);
    const hold = existing.find((item) => item.email === key);
    if (!hold)
        return;
    if (hold.mailbox === 'organizer')
        await cancelM365InterviewEvent(hold.eventId, holdOrganizer(hold));
    else
        await deletePrivateBusyHold(hold.email, hold.eventId);
    await writeHolds(interviewId, existing.filter((item) => item.email !== key));
}
export async function interviewRowToCalendarContext(row, options) {
    const meetingOptions = {
        recordAutomatically: !!row.recordAutomatically,
        allowEveryoneToPresent: !!row.allowEveryoneToPresent,
    };
    const applyMeetingOptions = options?.applyMeetingOptions ??
        (meetingOptions.recordAutomatically || meetingOptions.allowEveryoneToPresent);
    let stageName = options?.stageName;
    if (!stageName && row.planStageId) {
        const stage = await prisma.interviewPlanStage.findUnique({
            where: { id: row.planStageId },
            select: { name: true },
        });
        stageName = stage?.name;
    }
    return {
        interviewId: row.id,
        candidateId: row.candidateId,
        requirementId: row.requirementId,
        type: row.type,
        scheduledAt: row.scheduledAt,
        duration: row.duration,
        meetingLink: row.meetingLink,
        location: row.location,
        description: row.description,
        interviewerIds: row.interviewerIds,
        calendarEventId: row.calendarEventId,
        calendarSequence: row.calendarSequence,
        stageName,
        cancelled: options?.cancelled,
        createOnlineMeeting: options?.createOnlineMeeting,
        organizerEmail: await schedulerOrganizerEmail(row.id),
        ...(applyMeetingOptions && !options?.cancelled ? { meetingOptions } : {}),
    };
}
