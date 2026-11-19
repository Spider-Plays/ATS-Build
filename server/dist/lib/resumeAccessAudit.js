import { prisma } from './prisma.js';
import { logActivity } from '../services/activityLog.js';
/**
 * Every recruiter can open every candidate's resume (open-book visibility), so each access is
 * recorded on the candidate's activity history. It is an audit entry, not news: it is kept out of
 * dashboard feeds and notifications (see activityLogAccess.ts).
 */
export const RESUME_ACCESSED_ACTION = 'RESUME_ACCESSED';
/** Repeated opens by the same person (preview, then download) inside this window count once. */
const RESUME_ACCESS_DEDUPE_MS = 10 * 60 * 1000;
export async function recordResumeAccess(auth, candidateId) {
    const recent = await prisma.activityLog.findFirst({
        where: {
            entityType: 'CANDIDATE',
            entityId: candidateId,
            action: RESUME_ACCESSED_ACTION,
            performedBy: auth.userId,
            timestamp: { gt: new Date(Date.now() - RESUME_ACCESS_DEDUPE_MS) },
        },
        select: { id: true },
    });
    if (recent)
        return;
    await logActivity({
        entityType: 'CANDIDATE',
        entityId: candidateId,
        action: RESUME_ACCESSED_ACTION,
        performedBy: auth.userId,
        performerRole: auth.role,
    });
}
