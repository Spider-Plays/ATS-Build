/**
 * Request-wide maximum lengths for free-text fields, matched by field name anywhere in a JSON body
 * (nested objects and arrays included). The browser shows the same limits as a live counter; this
 * stops a direct API call from saving longer text. Format rules (names, titles, CTC…) live in the
 * individual routes via lib/fieldValidation.
 */
const LIMITS = {
    // reasons / short notes — 500 (`reason` is 1,000: referral rejections already allow that much)
    reason: ['Reason', 1000],
    closureReason: ['Closure reason', 500],
    repurposeReason: ['Repurpose reason', 500],
    rejectReason: ['Rejection reason', 500],
    rejectionReason: ['Rejection reason', 500],
    remarks: ['Remarks', 500],
    referralNotes: ['Notes', 500],
    // comments — 1,000
    comment: ['Comment', 1000],
    note: ['Note', 1000],
    hrComment: ['Comment', 1000],
    adminComment: ['Comment', 1000],
    developerComment: ['Comment', 1000],
    // long text — 2,000
    comments: ['Comments', 2000],
    notes: ['Notes', 2000],
    strengths: ['Strengths', 2000],
    improvements: ['Improvement areas', 2000],
    risks: ['Risks', 2000],
    recommendation: ['Recommendation', 2000],
    primaryServiceOfferings: ['Primary service offerings', 2000],
    coreServiceCapabilities: ['Core service capabilities', 2000],
    domainIndustryExperience: ['Domain / industry experience', 2000],
    certifications: ['Certifications', 2000],
    qualityAssuranceProcesses: ['Quality assurance processes', 2000],
    slaKpiManagement: ['SLA / KPI management', 2000],
    escalationGovernance: ['Escalation & governance', 2000],
    automationTools: ['Automation / tools', 2000],
    skillAvailabilityBench: ['Skill availability & bench strength', 2000],
    rateCardFulltime: ['Rate card', 2000],
    rateCardContract: ['Rate card', 2000],
    billingPaymentTermsFulltime: ['Billing & payment terms', 2000],
    billingPaymentTermsContract: ['Billing & payment terms', 2000],
    engagementSummary: ['Engagement summary', 2000],
    // addresses — 300
    address: ['Address', 300],
    registeredAddress: ['Registered address', 300],
    candidateAddress: ['Candidate location', 300],
    clientSiteAddress: ['Requirement location', 300],
    // short single-line — 200
    subject: ['Subject', 200],
    openRequisitionSubject: ['Subject', 200],
    location: ['Location', 200],
    contractDurationFlexibilityFulltime: ['Contract duration flexibility', 200],
    contractDurationFlexibilityContract: ['Contract duration flexibility', 200],
    // documents — 5,000
    description: ['Description', 5000],
};
const MAX_DEPTH = 5;
function findTooLong(value, depth) {
    if (depth > MAX_DEPTH || value === null || typeof value !== 'object')
        return null;
    if (Array.isArray(value)) {
        for (const item of value) {
            const hit = findTooLong(item, depth + 1);
            if (hit)
                return hit;
        }
        return null;
    }
    for (const [key, v] of Object.entries(value)) {
        const limit = LIMITS[key];
        if (limit && typeof v === 'string' && v.length > limit[1]) {
            return `${limit[0]} can be at most ${limit[1].toLocaleString('en-IN')} characters`;
        }
        if (v && typeof v === 'object') {
            const hit = findTooLong(v, depth + 1);
            if (hit)
                return hit;
        }
    }
    return null;
}
export function enforceTextLimits(req, res, next) {
    if (req.method === 'GET' || req.method === 'HEAD' || !req.body || typeof req.body !== 'object')
        return next();
    const message = findTooLong(req.body, 0);
    if (message)
        return res.status(400).json({ error: message });
    next();
}
