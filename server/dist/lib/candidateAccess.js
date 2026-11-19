import { prisma } from './prisma.js';
import { CAREERS_CANDIDATE_WHERE, ERP_CANDIDATE_WHERE, VENDOR_SUBMISSION_CANDIDATE_WHERE, } from './featureCandidates.js';
import { hasOrgWideAccess } from './orgAccess.js';
import { parseRecruiterIds, requirementIdsForAuth, requirementIdsForInterviewer, requirementVisibleToAuth } from './requirementAccess.js';
import { hasFeatureTag, parseFeatureTags } from './userTags.js';
import { GATED_REFERRAL_STAGES, REFERRAL_VISIBLE_WHERE } from './referralWorkflow.js';
export class CandidateAccessError extends Error {
    constructor(message) {
        super(message);
        this.name = 'CandidateAccessError';
    }
}
export function parseInterviewerIds(raw) {
    try {
        const ids = JSON.parse(raw || '[]');
        return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
    }
    catch {
        return [];
    }
}
async function featureTagScopeClauses(auth) {
    const user = await prisma.user.findUnique({
        where: { id: auth.userId },
        select: { permissions: true },
    });
    const tags = parseFeatureTags(user?.permissions);
    const clauses = [];
    if (hasFeatureTag(auth.role, tags, 'careers')) {
        clauses.push(CAREERS_CANDIDATE_WHERE);
    }
    if (hasFeatureTag(auth.role, tags, 'employee_referral')) {
        clauses.push(ERP_CANDIDATE_WHERE);
    }
    if (hasFeatureTag(auth.role, tags, 'vendor_submission')) {
        clauses.push(VENDOR_SUBMISSION_CANDIDATE_WHERE);
    }
    return clauses;
}
function withFeatureScopes(base, scopes) {
    if (scopes.length === 0)
        return base;
    return { OR: [base, ...scopes] };
}
/**
 * Org-wide roles see all candidates; others are scoped by role, assignments, and feature tags.
 * Employee referrals still in review are excluded unless `includeReferralReview` is set, which
 * adds them back for the referral team, TA Operation, and the recruiter they are assigned to.
 */
/** Portal roles never see the staff candidate pool; their own data comes through the portal routes. */
export const EXTERNAL_ROLES = new Set(['CANDIDATE', 'VENDOR', 'EMPLOYEE']);
export async function buildCandidateListWhere(auth, opts = {}) {
    if (EXTERNAL_ROLES.has(auth.role))
        return { id: { in: ['__none__'] } };
    if (auth.role === 'RECRUITER' && opts.purpose !== 'own') {
        // Open book: referrals still in review stay hidden unless this recruiter is on them.
        if (!opts.includeReferralReview)
            return REFERRAL_VISIBLE_WHERE;
        return { OR: [REFERRAL_VISIBLE_WHERE, await referralReviewScope(auth)] };
    }
    const scoped = await buildScopedCandidateWhere(auth);
    if (!opts.includeReferralReview) {
        return isEmptyWhere(scoped) ? REFERRAL_VISIBLE_WHERE : { AND: [scoped, REFERRAL_VISIBLE_WHERE] };
    }
    if (isEmptyWhere(scoped))
        return scoped;
    return { OR: [scoped, await referralReviewScope(auth)] };
}
function isEmptyWhere(where) {
    return Object.keys(where).length === 0;
}
async function referralReviewScope(auth) {
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { permissions: true } });
    const tags = parseFeatureTags(user?.permissions);
    if (hasFeatureTag(auth.role, tags, 'employee_referral') || hasFeatureTag(auth.role, tags, 'ta_operation')) {
        return { referralStage: { in: GATED_REFERRAL_STAGES } };
    }
    return { referralStage: 'ASSIGNED', referralAssignedToUserId: auth.userId };
}
async function buildScopedCandidateWhere(auth) {
    if (hasOrgWideAccess(auth.role)) {
        return {};
    }
    // Referrals past the validity window are open to every recruiter.
    const tagScopes = [...(await featureTagScopeClauses(auth))];
    if (auth.role !== 'INTERVIEWER')
        tagScopes.push({ referralStage: 'EXPIRED' });
    if (auth.role === 'INTERVIEWER') {
        const ids = await candidateIdsForInterviewer(auth.userId);
        const base = ids.length > 0 ? { id: { in: ids } } : { id: { in: ['__none__'] } };
        return withFeatureScopes(base, tagScopes);
    }
    const own = { createdBy: auth.userId };
    if (auth.role === 'RECRUITER') {
        return withFeatureScopes({ createdBy: auth.userId }, tagScopes);
    }
    const reqIds = await requirementIdsForAuth(auth);
    const base = reqIds.length === 0
        ? own
        : { OR: [own, { requirementId: { in: reqIds } }] };
    return withFeatureScopes(base, tagScopes);
}
/**
 * Candidates eligible for AI matching on a requirement.
 * Includes the normal list scope plus all unlinked candidates when the user can work that requirement.
 */
export async function buildCandidateMatchPoolWhere(auth, requirementId) {
    const listWhere = await buildCandidateListWhere(auth);
    if (hasOrgWideAccess(auth.role) || EXTERNAL_ROLES.has(auth.role) || auth.role === 'RECRUITER') {
        return listWhere;
    }
    const requirement = await prisma.requirement.findUnique({
        where: { id: requirementId },
        select: {
            id: true,
            createdBy: true,
            hiringManager: true,
            accountManager: true,
            recruiters: true,
            status: true,
        },
    });
    if (!requirement) {
        return listWhere;
    }
    // Only accepted assignees get the unlinked candidate pool for linking.
    if (auth.role === 'RECRUITER' &&
        !parseRecruiterIds(requirement.recruiters).includes(auth.userId)) {
        return listWhere;
    }
    const interviewerReqIds = auth.role === 'INTERVIEWER'
        ? new Set(await requirementIdsForInterviewer(auth.userId))
        : undefined;
    if (!requirementVisibleToAuth(auth, requirement, interviewerReqIds, {
        includeOpenBook: true,
    })) {
        return listWhere;
    }
    return { OR: [listWhere, { AND: [{ requirementId: null }, REFERRAL_VISIBLE_WHERE] }] };
}
export async function canViewCandidate(auth, candidateId, opts = { includeReferralReview: true }) {
    const where = await buildCandidateListWhere(auth, opts);
    // AND — interviewers get { id: { in: [...] } } which must not overwrite candidateId.
    const row = await prisma.candidate.findFirst({
        where: { AND: [{ id: candidateId }, where] },
        select: { id: true },
    });
    return !!row;
}
export async function assertCanViewCandidate(auth, candidateId) {
    const ok = await canViewCandidate(auth, candidateId);
    if (!ok) {
        throw new CandidateAccessError('Not allowed to view this candidate');
    }
}
/** Referrals in review are changed only through the referral review actions. */
export async function assertCanMutateCandidate(auth, candidateId) {
    const ok = await canViewCandidate(auth, candidateId, { includeReferralReview: false, purpose: 'own' });
    if (!ok) {
        throw new CandidateAccessError('Not allowed to change this candidate');
    }
}
async function authTags(auth) {
    if (auth.tags)
        return auth.tags;
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { permissions: true } });
    return parseFeatureTags(user?.permissions);
}
/** TA Operation tag holders (and org-wide roles) schedule and manage interviews for anyone's candidates. */
export async function canManageAllInterviews(auth) {
    if (hasOrgWideAccess(auth.role))
        return true;
    return (await authTags(auth)).includes('ta_operation');
}
/**
 * Scheduling an interview: TA Operation may schedule for any candidate they can see (e.g. covering a
 * recruiter on leave); every other scheduler only for candidates they own.
 */
export async function assertCanScheduleForCandidate(auth, candidateId) {
    if (await canManageAllInterviews(auth)) {
        if (await canViewCandidate(auth, candidateId, { includeReferralReview: false }))
            return;
        throw new CandidateAccessError('Not allowed to schedule interviews for this candidate');
    }
    if (!(await canViewCandidate(auth, candidateId, { includeReferralReview: false, purpose: 'own' }))) {
        throw new CandidateAccessError('You can only schedule interviews for your own candidates');
    }
}
/**
 * Narrow at the database first: only non-cancelled interviews whose interviewerIds JSON text
 * contains this userId, instead of loading every interview. The JSON parse below is still the
 * authoritative membership check (a unique cuid cannot be a coincidental substring, but the
 * exact array match stays as defence).
 */
const interviewerScopeWhere = (userId) => ({
    status: { not: 'CANCELLED' },
    interviewerIds: { contains: userId },
});
export async function candidateIdsForInterviewer(userId) {
    const interviews = await prisma.interview.findMany({
        where: interviewerScopeWhere(userId),
        select: { candidateId: true, interviewerIds: true, status: true },
    });
    const ids = new Set();
    for (const i of interviews) {
        if (i.status === 'CANCELLED')
            continue;
        if (parseInterviewerIds(i.interviewerIds).includes(userId)) {
            ids.add(i.candidateId);
        }
    }
    return [...ids];
}
export async function interviewIdsForInterviewer(userId) {
    const interviews = await prisma.interview.findMany({
        where: interviewerScopeWhere(userId),
        select: { id: true, interviewerIds: true, status: true },
    });
    const ids = [];
    for (const i of interviews) {
        if (i.status === 'CANCELLED')
            continue;
        if (parseInterviewerIds(i.interviewerIds).includes(userId)) {
            ids.push(i.id);
        }
    }
    return ids;
}
async function assignedInterviewWhere(userId) {
    const ids = await interviewIdsForInterviewer(userId);
    return ids.length > 0 ? { id: { in: ids } } : { id: { in: ['__none__'] } };
}
/**
 * Dashboard calendar and interview lists:
 * - Org-wide (admin, developer, HR head, TA Manager) and TA Operation tag holders: every interview.
 * - Recruiter: interviews they organised, plus ones TA Operation organised on their own candidates
 *   (cover while they were away) — and ones they sit on as a panelist.
 * - Everyone else (finance head, hiring manager, account manager, interviewer): assigned only.
 */
export async function buildInterviewListWhere(auth) {
    if (await canManageAllInterviews(auth))
        return {};
    const assigned = await assignedInterviewWhere(auth.userId);
    if (auth.role === 'RECRUITER') {
        const own = await prisma.candidate.findMany({ where: { createdBy: auth.userId }, select: { id: true } });
        const clauses = [{ scheduledBy: auth.userId }, assigned];
        if (own.length > 0)
            clauses.push({ candidateId: { in: own.map((c) => c.id) } });
        return { OR: clauses };
    }
    return assigned;
}
/**
 * Rescheduling / cancelling: TA Operation (and org-wide roles) on any interview; a recruiter on
 * interviews they organised or that are for their own candidates.
 */
export async function assertCanManageInterview(auth, interviewId) {
    const row = await prisma.interview.findUnique({
        where: { id: interviewId },
        select: { id: true, scheduledBy: true, candidateId: true },
    });
    if (!row)
        throw new CandidateAccessError('Interview not found');
    if (await canManageAllInterviews(auth))
        return;
    if (row.scheduledBy === auth.userId)
        return;
    if (await canViewCandidate(auth, row.candidateId, { includeReferralReview: false, purpose: 'own' }))
        return;
    throw new CandidateAccessError('Only the organiser or TA Operation can change this interview');
}
export async function canViewInterview(auth, interviewId) {
    const where = await buildInterviewListWhere(auth);
    // AND — interviewers get { id: { in: [...] } } which must not overwrite interviewId.
    const row = await prisma.interview.findFirst({
        where: { AND: [{ id: interviewId }, where] },
        select: { id: true },
    });
    return !!row;
}
export async function assertCanViewInterview(auth, interviewId) {
    const ok = await canViewInterview(auth, interviewId);
    if (!ok) {
        throw new CandidateAccessError('Not allowed to view this interview');
    }
}
export async function buildOfferListWhere(auth) {
    if (hasOrgWideAccess(auth.role))
        return {};
    // Offers stay with the owning recruiter even though every recruiter can view the profile.
    const candidateWhere = await buildCandidateListWhere(auth, { purpose: 'own' });
    const candidates = await prisma.candidate.findMany({
        where: candidateWhere,
        select: { id: true },
    });
    const candidateIds = candidates.map((c) => c.id);
    const candidateFilter = candidateIds.length > 0
        ? { candidateId: { in: candidateIds } }
        : { candidateId: { in: ['__none__'] } };
    return candidateFilter;
}
export async function canViewOffer(auth, offerId) {
    const where = await buildOfferListWhere(auth);
    const row = await prisma.offer.findFirst({
        where: { AND: [{ id: offerId }, where] },
        select: { id: true },
    });
    return !!row;
}
export async function assertCanViewOffer(auth, offerId) {
    const ok = await canViewOffer(auth, offerId);
    if (!ok) {
        throw new CandidateAccessError('Not allowed to view this offer');
    }
}
/** Candidate-profile activity actions visible to assigned interviewers. */
export const INTERVIEWER_VISIBLE_CANDIDATE_ACTIONS = [
    'INTERVIEW_SCHEDULED',
    'INTERVIEW_RESCHEDULED',
    'INTERVIEW_UPDATED',
    'INTERVIEW_CANCELLED',
    'INTERVIEW_FEEDBACK_DELETED',
];
