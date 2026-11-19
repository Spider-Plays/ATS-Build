import { prisma } from './prisma.js';
import { WORKFLOW_MAIL_KEYS, WORKFLOW_MAIL_LABELS } from './workflowDefaults.js';
/** Emails whose HTML is built in code; admins can switch them off and change subject and recipients. */
const APP_EMAIL_KEYS = [
    'invite',
    'vendorInvite',
    'adminPasswordReset',
    'passwordReset',
    'interviewReminder',
    'offerSent',
    'offerAccepted',
    'offerDeclined',
    'candidateStatus',
    'jobDescription',
    'vendorAssignment',
    'vendorCreationRequest',
    'vendorCreationApproved',
    'vendorCreationRejected',
    'vendorOnboardingSubmitted',
    'vendorOnboardingHrReview',
    'vendorOnboardingApproved',
    'vendorOnboardingRevision',
    'offerPendingHr',
    'offerPendingExecutive',
    'offerApprovedStaff',
    'offerRejectedStaff',
    'candidateStatusStaff',
    'requirementAfterSow',
    'businessRequirementStage',
    'requirementAging',
    'openRequisitionReport',
    'm365Test',
];
/**
 * Every email the app sends, in one list. Requirement, interview and referral emails
 * (WORKFLOW_MAIL_KEYS) also have an admin-editable body that is rendered into design blocks.
 */
export const EMAIL_TOGGLE_KEYS = [...APP_EMAIL_KEYS, ...WORKFLOW_MAIL_KEYS];
export const EMAIL_TOGGLE_LABELS = {
    ...WORKFLOW_MAIL_LABELS,
    invite: 'User invite',
    vendorInvite: 'Vendor invite',
    adminPasswordReset: 'Admin password reset',
    passwordReset: 'Password reset link',
    interviewReminder: 'Interview reminder',
    offerSent: 'Offer sent',
    offerAccepted: 'Offer accepted',
    offerDeclined: 'Offer declined',
    candidateStatus: 'Candidate status update',
    jobDescription: 'Job description',
    vendorAssignment: 'Vendor job assignment',
    vendorCreationRequest: 'New vendor request',
    vendorCreationApproved: 'Vendor request approved',
    vendorCreationRejected: 'Vendor request rejected',
    vendorOnboardingSubmitted: 'Vendor onboarding submitted',
    vendorOnboardingHrReview: 'Vendor onboarding ready for HR review',
    vendorOnboardingApproved: 'Vendor onboarding approved',
    vendorOnboardingRevision: 'Vendor onboarding needs revision',
    offerPendingHr: 'Offer pending HR approval',
    offerPendingExecutive: 'Offer pending executive approval',
    offerApprovedStaff: 'Offer approved (staff)',
    offerRejectedStaff: 'Offer rejected (staff)',
    candidateStatusStaff: 'Candidate status updated (staff)',
    requirementAfterSow: 'New requirement after SOW',
    businessRequirementStage: 'Business requirement stage',
    requirementAging: 'Requirement aging alert',
    openRequisitionReport: 'Open requisition report',
    m365Test: 'Microsoft 365 connection test',
};
export const DEFAULT_EMAIL_TOGGLES = Object.fromEntries(EMAIL_TOGGLE_KEYS.map((key) => [key, true]));
const SETTING_KEY = 'email_toggles';
/** Where workflow emails kept their on/off switch before they joined this list. Read-only fallback. */
export const LEGACY_WORKFLOW_SETTING_KEY = 'workflow_email_templates';
async function readJsonSetting(key) {
    const setting = await prisma.appSetting.findUnique({ where: { key } });
    if (!setting)
        return {};
    try {
        const parsed = JSON.parse(setting.value);
        return parsed && typeof parsed === 'object' ? parsed : {};
    }
    catch {
        return {};
    }
}
/** Legacy workflow rows, keyed by mail key. Used until the next save writes them to the new store. */
export async function readLegacyWorkflowRows() {
    const legacy = await readJsonSetting(LEGACY_WORKFLOW_SETTING_KEY);
    return Object.fromEntries(Object.entries(legacy).filter(([, row]) => row && typeof row === 'object'));
}
export async function getEmailToggles() {
    const [stored, legacy] = await Promise.all([readJsonSetting(SETTING_KEY), readLegacyWorkflowRows()]);
    return Object.fromEntries(EMAIL_TOGGLE_KEYS.map((key) => {
        if (typeof stored[key] === 'boolean')
            return [key, stored[key]];
        const legacyEnabled = legacy[key]?.enabled;
        return [key, typeof legacyEnabled === 'boolean' ? legacyEnabled : DEFAULT_EMAIL_TOGGLES[key]];
    }));
}
export async function isEmailKindEnabled(kind) {
    const toggles = await getEmailToggles();
    return toggles[kind] !== false;
}
export async function saveEmailToggles(flags, updatedBy) {
    const current = await getEmailToggles();
    const next = {
        ...current,
        ...Object.fromEntries(EMAIL_TOGGLE_KEYS.filter((key) => typeof flags[key] === 'boolean').map((key) => [key, flags[key]])),
    };
    await prisma.appSetting.upsert({
        where: { key: SETTING_KEY },
        create: { key: SETTING_KEY, value: JSON.stringify(next), updatedBy },
        update: { value: JSON.stringify(next), updatedBy },
    });
    return next;
}
