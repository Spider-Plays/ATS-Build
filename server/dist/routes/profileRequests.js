import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireActiveUser, requireRoles } from '../middleware/auth.js';
import { INTERNAL_ROLES } from '../lib/roles.js';
import { CandidateAccessError, assertCanViewCandidate } from '../lib/candidateAccess.js';
import { ProfileTransferError, cancelProfileRequest, createProfileRequest, decideProfileRequest, getProfileOwnership, profileRequestNotifications, } from '../lib/profileTransfer.js';
/** Recruiters borrowing a co-worker's candidate profile once its 90-day lock has passed. */
const router = Router();
router.use(requireAuth, requireActiveUser, requireRoles(...INTERNAL_ROLES));
function fail(res, err) {
    if (err instanceof ProfileTransferError)
        return res.status(err.status).json({ error: err.message });
    if (err instanceof CandidateAccessError)
        return res.status(403).json({ error: err.message });
    throw err;
}
const noteSchema = z.object({ note: z.string().max(1000).optional() });
const commentSchema = z.object({ comment: z.string().max(1000).optional() });
router.get('/notifications', async (req, res) => {
    res.json(await profileRequestNotifications(req.auth));
});
/** Owner, lock state and open requests for one candidate, as seen by the viewer. */
router.get('/candidate/:candidateId', async (req, res) => {
    try {
        await assertCanViewCandidate(req.auth, req.params.candidateId);
        res.json(await getProfileOwnership(req.auth, req.params.candidateId));
    }
    catch (err) {
        fail(res, err);
    }
});
router.post('/candidate/:candidateId', async (req, res) => {
    const parsed = noteSchema.safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ error: 'Note is too long' });
    try {
        res.status(201).json(await createProfileRequest(req.auth, req.params.candidateId, parsed.data.note));
    }
    catch (err) {
        fail(res, err);
    }
});
router.post('/:id/approve', async (req, res) => {
    const parsed = commentSchema.safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ error: 'Comment is too long' });
    try {
        res.json(await decideProfileRequest(req.auth, req.params.id, 'APPROVED', parsed.data.comment));
    }
    catch (err) {
        fail(res, err);
    }
});
router.post('/:id/reject', async (req, res) => {
    const parsed = commentSchema.safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ error: 'Comment is too long' });
    try {
        res.json(await decideProfileRequest(req.auth, req.params.id, 'REJECTED', parsed.data.comment));
    }
    catch (err) {
        fail(res, err);
    }
});
router.post('/:id/cancel', async (req, res) => {
    try {
        res.json(await cancelProfileRequest(req.auth, req.params.id));
    }
    catch (err) {
        fail(res, err);
    }
});
export default router;
