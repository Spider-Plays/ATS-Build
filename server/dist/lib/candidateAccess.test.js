import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCandidateListWhere } from './candidateAccess.js';
const NONE = { id: { in: ['__none__'] } };
describe('buildCandidateListWhere for portal roles', () => {
    // Regression: portal accounts used to inherit the staff scope, including every EXPIRED referral.
    for (const role of ['CANDIDATE', 'VENDOR', 'EMPLOYEE']) {
        it(`${role} matches no staff candidates`, async () => {
            const auth = { userId: 'portal-user', role };
            assert.deepEqual(await buildCandidateListWhere(auth), NONE);
            assert.deepEqual(await buildCandidateListWhere(auth, { includeReferralReview: true }), NONE);
        });
    }
});
describe('buildCandidateListWhere for recruiters', () => {
    // Every recruiter can view the whole pool; referrals in review stay hidden.
    it('views every non-gated profile', async () => {
        const where = await buildCandidateListWhere({ userId: 'recruiter-1', role: 'RECRUITER' });
        assert.equal(JSON.stringify(where).includes('recruiter-1'), false);
        assert.equal(JSON.stringify(where).includes('referralStage'), true);
    });
});
