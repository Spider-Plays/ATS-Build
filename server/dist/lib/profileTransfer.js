import { prisma } from './prisma.js';
import { env } from '../config/env.js';
import { canViewCandidate } from './candidateAccess.js';
import { GATED_REFERRAL_STAGES } from './referralWorkflow.js';
import { isAdminRole } from './orgAccess.js';
import { parseFeatureTags } from './userTags.js';
import { logActivity } from '../services/activityLog.js';
import { queueWorkflow, sendWorkflowMail } from './workflowMail.js';
/**
 * Profile lock (PROFILE_LOCK_DAYS in .env, default 90): a candidate profile belongs to the recruiter who added it for this many days from
 * the day it was added (or handed over). After that another recruiter may ask for it, and the owner
 * accepts or rejects.
 */
export const PROFILE_LOCK_DAYS = env.profileLockDays;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Roles that own candidate profiles and may ask for a co-worker's. */
const REQUESTER_ROLES = new Set(['RECRUITER', 'TA_MANAGER', 'DEVELOPER']);
export class ProfileTransferError extends Error {
    status;
    constructor(message, status = 400) {
        super(message);
        this.status = status;
        this.name = 'ProfileTransferError';
    }
}
export function lockStart(c) {
    return c.ownedSince ?? c.createdAt;
}
export function profileAgeDays(c, now = new Date()) {
    return Math.max(0, Math.floor((now.getTime() - lockStart(c).getTime()) / DAY_MS));
}
export function lockEndsAt(c) {
    return new Date(lockStart(c).getTime() + PROFILE_LOCK_DAYS * DAY_MS);
}
async function userNames(ids) {
    const unique = [...new Set(ids.filter((id) => !!id))];
    if (unique.length === 0)
        return new Map();
    const rows = await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    return new Map(rows.map((u) => [u.id, u.name]));
}
export async function mapRequests(rows) {
    const names = await userNames(rows.flatMap((r) => [r.requestedBy, r.ownerId, r.decidedBy]));
    const candidateIds = [...new Set(rows.map((r) => r.candidateId))];
    const candidates = candidateIds.length
        ? await prisma.candidate.findMany({ where: { id: { in: candidateIds } }, select: { id: true, name: true } })
        : [];
    const candidateNames = new Map(candidates.map((c) => [c.id, c.name]));
    return rows.map((r) => ({
        id: r.id,
        candidateId: r.candidateId,
        candidateName: candidateNames.get(r.candidateId),
        requestedBy: r.requestedBy,
        requesterName: names.get(r.requestedBy),
        ownerId: r.ownerId,
        ownerName: names.get(r.ownerId),
        status: r.status,
        requestNote: r.requestNote,
        decisionNote: r.decisionNote,
        decidedBy: r.decidedBy,
        deciderName: r.decidedBy ? names.get(r.decidedBy) : undefined,
        decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
    }));
}
async function loadCandidate(candidateId) {
    const row = await prisma.candidate.findUnique({
        where: { id: candidateId },
        select: { id: true, name: true, email: true, createdBy: true, createdAt: true, ownedSince: true, referralStage: true },
    });
    if (!row)
        throw new ProfileTransferError('Candidate not found', 404);
    return row;
}
function requestBlockedReason(auth, c, hasPending) {
    if (!REQUESTER_ROLES.has(auth.role))
        return 'Only recruiters can request candidate profiles.';
    if (!c.createdBy)
        return 'This profile has no owning recruiter.';
    if (c.createdBy === auth.userId)
        return 'This profile is already yours.';
    if (c.referralStage && GATED_REFERRAL_STAGES.includes(c.referralStage)) {
        return 'Employee referrals in review cannot be requested.';
    }
    if (hasPending)
        return 'You already have a pending request for this profile.';
    if (Date.now() < lockEndsAt(c).getTime()) {
        return `Locked to the owner until ${lockEndsAt(c).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })} (${PROFILE_LOCK_DAYS}-day lock).`;
    }
    return null;
}
/** The owner decides; admins may decide on the owner's behalf (e.g. the owner has left). */
function canDecide(auth, request) {
    return request.ownerId === auth.userId || isAdminRole(auth.role);
}
export async function getProfileOwnership(auth, candidateId) {
    const c = await loadCandidate(candidateId);
    const [names, mine, pending] = await Promise.all([
        userNames([c.createdBy]),
        prisma.profileTransferRequest.findFirst({
            where: { candidateId, requestedBy: auth.userId, status: 'PENDING' },
            orderBy: { createdAt: 'desc' },
        }),
        prisma.profileTransferRequest.findMany({
            where: { candidateId, status: 'PENDING' },
            orderBy: { createdAt: 'asc' },
        }),
    ]);
    const isOwner = !!c.createdBy && c.createdBy === auth.userId;
    const decider = isOwner || isAdminRole(auth.role);
    const blocked = requestBlockedReason(auth, c, !!mine);
    return {
        ownerId: c.createdBy,
        ownerName: c.createdBy ? names.get(c.createdBy) ?? null : null,
        isOwner,
        ownedSince: lockStart(c).toISOString(),
        ageDays: profileAgeDays(c),
        lockDays: PROFILE_LOCK_DAYS,
        lockEndsAt: lockEndsAt(c).toISOString(),
        locked: Date.now() < lockEndsAt(c).getTime(),
        requestBlockedReason: blocked,
        canRequest: blocked === null,
        myPendingRequest: mine ? (await mapRequests([mine]))[0] : null,
        pendingRequests: decider ? await mapRequests(pending) : [],
        canDecide: decider && pending.length > 0,
    };
}
async function mailValues(c, request, actorId) {
    const names = await userNames([request.requestedBy, request.ownerId, actorId]);
    return {
        candidateName: c.name,
        candidateEmail: c.email,
        requesterName: names.get(request.requestedBy) ?? 'A recruiter',
        ownerName: names.get(request.ownerId) ?? 'the owner',
        actorName: actorId ? names.get(actorId) ?? '' : '',
        profileAgeDays: String(profileAgeDays(c)),
        lockDays: String(PROFILE_LOCK_DAYS),
        requestNote: request.requestNote?.trim() || '—',
        decisionNote: request.decisionNote?.trim() || '—',
        portalUrl: `${env.clientOrigin.replace(/\/$/, '')}/candidates/${c.id}`,
    };
}
function mail(key, request, values) {
    queueWorkflow(sendWorkflowMail({
        key,
        context: { profileOwnerId: request.ownerId, profileRequesterId: request.requestedBy, values },
    }));
}
export async function createProfileRequest(auth, candidateId, note) {
    if (!(await canViewCandidate(auth, candidateId, { includeReferralReview: false }))) {
        throw new ProfileTransferError('Not allowed to view this candidate', 403);
    }
    const c = await loadCandidate(candidateId);
    const existing = await prisma.profileTransferRequest.findFirst({
        where: { candidateId, requestedBy: auth.userId, status: 'PENDING' },
        select: { id: true },
    });
    const blocked = requestBlockedReason(auth, c, !!existing);
    if (blocked)
        throw new ProfileTransferError(blocked, 409);
    const request = await prisma.profileTransferRequest.create({
        data: {
            candidateId,
            requestedBy: auth.userId,
            ownerId: c.createdBy,
            requestNote: note?.trim().slice(0, 1000) || null,
        },
    });
    const values = await mailValues(c, request);
    await logActivity({
        entityType: 'CANDIDATE',
        entityId: candidateId,
        action: 'PROFILE_REQUESTED',
        performedBy: auth.userId,
        details: { requestId: request.id, candidateName: c.name, ownerId: request.ownerId, ownerName: values.ownerName, note: request.requestNote },
    });
    mail('profileRequested', request, values);
    return (await mapRequests([request]))[0];
}
export async function decideProfileRequest(auth, requestId, decision, comment) {
    const request = await prisma.profileTransferRequest.findUnique({ where: { id: requestId } });
    if (!request)
        throw new ProfileTransferError('Request not found', 404);
    if (!canDecide(auth, request))
        throw new ProfileTransferError('Only the profile owner can decide this request', 403);
    if (request.status !== 'PENDING')
        throw new ProfileTransferError('This request has already been decided', 409);
    const decisionNote = comment?.trim().slice(0, 1000) || null;
    if (decision === 'REJECTED' && !decisionNote) {
        throw new ProfileTransferError('Add a comment explaining why the request is rejected');
    }
    const c = await loadCandidate(request.candidateId);
    if (decision === 'APPROVED' && c.createdBy !== request.ownerId) {
        throw new ProfileTransferError('The profile owner has changed since this request was raised', 409);
    }
    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
        const row = await tx.profileTransferRequest.update({
            where: { id: requestId },
            data: { status: decision, decisionNote, decidedBy: auth.userId, decidedAt: now },
        });
        if (decision === 'APPROVED') {
            // The lock restarts for the new owner.
            await tx.candidate.update({
                where: { id: request.candidateId },
                data: { createdBy: request.requestedBy, ownedSince: now },
            });
            await tx.profileTransferRequest.updateMany({
                where: { candidateId: request.candidateId, status: 'PENDING', id: { not: requestId } },
                data: {
                    status: 'CANCELLED',
                    decisionNote: 'Profile was handed over to another recruiter.',
                    decidedBy: auth.userId,
                    decidedAt: now,
                },
            });
        }
        return row;
    });
    const values = await mailValues(c, updated, auth.userId);
    await logActivity({
        entityType: 'CANDIDATE',
        entityId: request.candidateId,
        action: decision === 'APPROVED' ? 'PROFILE_REQUEST_APPROVED' : 'PROFILE_REQUEST_REJECTED',
        performedBy: auth.userId,
        details: {
            requestId,
            candidateName: c.name,
            requestedBy: request.requestedBy,
            requesterName: values.requesterName,
            ownerId: request.ownerId,
            ownerName: values.ownerName,
            comment: decisionNote,
        },
    });
    mail(decision === 'APPROVED' ? 'profileRequestApproved' : 'profileRequestRejected', updated, values);
    return (await mapRequests([updated]))[0];
}
export async function cancelProfileRequest(auth, requestId) {
    const request = await prisma.profileTransferRequest.findUnique({ where: { id: requestId } });
    if (!request)
        throw new ProfileTransferError('Request not found', 404);
    if (request.requestedBy !== auth.userId)
        throw new ProfileTransferError('Only the requester can withdraw this request', 403);
    if (request.status !== 'PENDING')
        throw new ProfileTransferError('This request has already been decided', 409);
    const row = await prisma.profileTransferRequest.update({
        where: { id: requestId },
        data: { status: 'CANCELLED', decidedBy: auth.userId, decidedAt: new Date(), decisionNote: 'Withdrawn by requester.' },
    });
    return (await mapRequests([row]))[0];
}
/**
 * In-app notifications: requests waiting on me, decisions on my requests, and — for TA Operation and
 * TA Managers — every decision, from the last 30 days.
 */
export async function profileRequestNotifications(auth) {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { permissions: true } });
    const oversight = auth.role === 'TA_MANAGER' || parseFeatureTags(user?.permissions).includes('ta_operation');
    const rows = await prisma.profileTransferRequest.findMany({
        where: {
            OR: [
                { ownerId: auth.userId, status: 'PENDING' },
                { requestedBy: auth.userId, status: { in: ['APPROVED', 'REJECTED'] }, decidedAt: { gte: since } },
                { ownerId: auth.userId, status: 'APPROVED', decidedAt: { gte: since }, decidedBy: { not: auth.userId } },
                ...(oversight ? [{ status: { in: ['APPROVED', 'REJECTED'] }, decidedAt: { gte: since } }] : []),
            ],
        },
        orderBy: { updatedAt: 'desc' },
        take: 50,
    });
    return mapRequests(rows);
}
