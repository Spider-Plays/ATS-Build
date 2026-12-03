import { parseOnboardingJson, parseEvaluationJson, VENDOR_CATEGORY_LABELS, } from '../lib/vendorOnboarding.js';
function parseScoringJson(raw) {
    if (!raw)
        return null;
    try {
        return JSON.parse(raw);
    }
    catch {
        return null;
    }
}
export function mapVendorOnboarding(row, opts) {
    const status = row.status;
    const includeScoring = opts?.includeScoring === true ||
        (opts?.role != null &&
            ['ADMIN', 'TA_MANAGER', 'HR_HEAD'].includes(opts.role));
    const category = row.category ?? null;
    const scoring = includeScoring ? parseScoringJson(row.scoringJson) : undefined;
    return {
        id: row.id,
        vendorId: row.vendorId,
        status,
        onboarding: parseOnboardingJson(row.onboardingJson),
        onboardingCompletedAt: row.onboardingCompletedAt?.toISOString() ?? null,
        evaluation: parseEvaluationJson(row.evaluationJson),
        evaluationCompletedAt: row.evaluationCompletedAt?.toISOString() ?? null,
        submittedAt: row.submittedAt?.toISOString() ?? null,
        submittedBy: row.submittedBy ?? null,
        ...(includeScoring
            ? {
                scoring: scoring ?? null,
                overallPercentage: row.overallPercentage ?? null,
                category,
                categoryLabel: category ? VENDOR_CATEGORY_LABELS[category] : null,
            }
            : {}),
        evaluator: {
            strengths: row.evaluatorStrengths ?? null,
            improvements: row.evaluatorImprovements ?? null,
            risks: row.evaluatorRisks ?? null,
            recommendation: row.evaluatorRecommendation ?? null,
        },
        taReview: {
            action: row.taReviewAction ?? null,
            reason: row.taReviewReason ?? null,
            reviewedByName: row.taReviewedByName ?? null,
            reviewedAt: row.taReviewedAt?.toISOString() ?? null,
        },
        decision: {
            status: status === 'APPROVED' || status === 'REJECTED' ? status : null,
            reason: row.decisionReason ?? null,
            decidedBy: row.decidedBy ?? null,
            decidedByName: row.decidedByName ?? null,
            decidedByRole: row.decidedByRole ?? null,
            decidedAt: row.decidedAt?.toISOString() ?? null,
        },
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}
/**
 * Onboarding packet as the vendor sees it in its own portal: its answers and the outcome, without
 * the staff review (evaluator strengths / risks, TA review notes) or who reviewed and decided.
 */
export function mapVendorOnboardingForPortal(row) {
    const { evaluator: _evaluator, taReview: _taReview, decision, submittedBy: _submittedBy, ...rest } = mapVendorOnboarding(row, { includeScoring: false });
    return {
        ...rest,
        decision: { status: decision.status, reason: decision.reason, decidedAt: decision.decidedAt },
    };
}
/** Slim status payload for portal gate / list badges (never includes scoring). */
export function mapVendorOnboardingStatus(row) {
    if (!row)
        return null;
    return {
        id: row.id,
        vendorId: row.vendorId,
        status: row.status,
        onboardingCompletedAt: row.onboardingCompletedAt?.toISOString() ?? null,
        evaluationCompletedAt: row.evaluationCompletedAt?.toISOString() ?? null,
        submittedAt: row.submittedAt?.toISOString() ?? null,
        decisionReason: row.decisionReason ?? null,
        decidedAt: row.decidedAt?.toISOString() ?? null,
    };
}
