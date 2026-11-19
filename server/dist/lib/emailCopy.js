import { prisma } from './prisma.js';
import { EMAIL_TOGGLE_KEYS, EMAIL_TOGGLE_LABELS, readLegacyWorkflowRows } from './emailToggles.js';
import { DEFAULT_WORKFLOW_TEMPLATES, WORKFLOW_MAIL_KEYS, isOutdatedWorkflowBody, workflowPlaceholders, } from './workflowDefaults.js';
export const EMAIL_COPY_PLACEHOLDERS = {
    ...Object.fromEntries(WORKFLOW_MAIL_KEYS.map((key) => [key, workflowPlaceholders(key)])),
    invite: ['name', 'role', 'setupUrl', 'appName'],
    vendorInvite: ['name', 'setupUrl', 'appName'],
    adminPasswordReset: ['name', 'appName'],
    passwordReset: ['name', 'resetUrl', 'appName'],
    interviewReminder: ['recipientName', 'type', 'scheduledAt', 'hoursUntil', 'meetingLink', 'location', 'candidateName'],
    offerSent: ['candidateName', 'appName', 'portalOfferUrl'],
    offerAccepted: ['recipientName', 'candidateName', 'jobTitle'],
    offerDeclined: ['recipientName', 'candidateName', 'jobTitle'],
    offerPendingHr: ['recipientName', 'subject', 'body'],
    offerPendingExecutive: ['recipientName', 'subject', 'body'],
    offerApprovedStaff: ['recipientName', 'subject', 'body'],
    offerRejectedStaff: ['recipientName', 'subject', 'body'],
    candidateStatus: ['candidateName', 'jobTitle', 'status', 'message', 'portalUrl'],
    candidateStatusStaff: ['recipientName', 'subject', 'body'],
    jobDescription: ['candidateName', 'jobTitle', 'jobCode', 'jobDescription'],
    vendorAssignment: ['recipientName', 'vendorName', 'roles', 'portalUrl'],
    vendorCreationRequest: ['recipientName', 'subject', 'body'],
    vendorCreationApproved: ['recipientName', 'subject', 'body'],
    vendorCreationRejected: ['recipientName', 'subject', 'body'],
    vendorOnboardingSubmitted: ['recipientName', 'subject', 'body'],
    vendorOnboardingHrReview: ['recipientName', 'subject', 'body'],
    vendorOnboardingApproved: ['recipientName', 'subject', 'body'],
    vendorOnboardingRevision: ['recipientName', 'subject', 'body'],
    requirementAfterSow: ['recipientName', 'subject', 'body'],
    businessRequirementStage: ['recipientName', 'subject', 'body'],
    requirementAging: ['recipientName', 'title', 'jobCode', 'daysOpen', 'threshold', 'requirementUrl'],
    openRequisitionReport: ['asOn', 'active'],
    m365Test: ['appName'],
};
export const DEFAULT_EMAIL_COPY = {
    ...Object.fromEntries(WORKFLOW_MAIL_KEYS.map((key) => [key, { subject: DEFAULT_WORKFLOW_TEMPLATES[key].subject, body: DEFAULT_WORKFLOW_TEMPLATES[key].body }])),
    invite: {
        subject: "You're invited to {{appName}}",
        body: 'Hello {{name}},\n\nYou are invited to {{appName}} as {{role}}.\n\nChoose your password (the link works once and expires in 24 hours):\n{{setupUrl}}',
    },
    vendorInvite: {
        subject: 'Welcome to {{appName}} vendor portal — complete your onboarding',
        body: 'Hello {{name}},\n\nYour vendor portal login is ready.\n\nChoose your password (the link works once and expires in 24 hours):\n{{setupUrl}}',
    },
    adminPasswordReset: {
        subject: 'Your {{appName}} password was reset',
        body: 'Hello {{name}},\n\nAn administrator reset your password. They will share the temporary password with you directly.',
    },
    passwordReset: {
        subject: 'Reset your {{appName}} password',
        body: 'Hello {{name}},\n\nUse this link to choose a new password:\n{{resetUrl}}',
    },
    interviewReminder: {
        subject: 'Interview reminder — {{type}}',
        body: 'Hello {{recipientName}},\n\nA {{type}} interview for {{candidateName}} starts in about {{hoursUntil}} hour(s), at {{scheduledAt}}.\nLocation: {{location}}\nMeeting: {{meetingLink}}',
    },
    offerSent: {
        subject: 'Congratulations — your offer from {{appName}}',
        body: 'Hello {{candidateName}},\n\nYour offer from {{appName}} is ready to review.\n{{portalOfferUrl}}',
    },
    offerAccepted: {
        subject: 'Offer accepted — {{candidateName}}',
        body: 'Hello {{recipientName}},\n\n{{candidateName}} accepted the offer for {{jobTitle}}.',
    },
    offerDeclined: {
        subject: 'Offer declined — {{candidateName}}',
        body: 'Hello {{recipientName}},\n\n{{candidateName}} declined the offer for {{jobTitle}}.',
    },
    offerPendingHr: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    offerPendingExecutive: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    offerApprovedStaff: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    offerRejectedStaff: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    candidateStatus: {
        subject: 'Application update — {{jobTitle}}',
        body: 'Hello {{candidateName}},\n\n{{message}}\n\nRole: {{jobTitle}}\nStatus: {{status}}\n{{portalUrl}}',
    },
    candidateStatusStaff: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    jobDescription: {
        subject: 'Job description — {{jobTitle}}',
        body: 'Hello {{candidateName}},\n\nRole: {{jobTitle}}\nCode: {{jobCode}}\n\n{{jobDescription}}',
    },
    vendorAssignment: {
        subject: 'New job assignments — {{vendorName}}',
        body: 'Hello {{recipientName}},\n\n{{vendorName}} has new open roles:\n{{roles}}\n{{portalUrl}}',
    },
    vendorCreationRequest: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    vendorCreationApproved: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    vendorCreationRejected: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    vendorOnboardingSubmitted: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    vendorOnboardingHrReview: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    vendorOnboardingApproved: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    vendorOnboardingRevision: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    requirementAfterSow: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    businessRequirementStage: {
        subject: '{{subject}}',
        body: 'Hello {{recipientName}},\n\n{{body}}',
    },
    requirementAging: {
        subject: 'Requirement aging — {{threshold}} days: {{title}}',
        body: 'Hello {{recipientName}},\n\n{{title}} ({{jobCode}}) has been open {{daysOpen}} days and crossed {{threshold}} days.\n{{requirementUrl}}',
    },
    openRequisitionReport: {
        subject: 'IGS | Talent Acquisition | Open Requisition status as on {{asOn}}',
        body: 'Open requisition status as on {{asOn}}. Active requisitions: {{active}}.\n\nThe report table is attached below this note.',
    },
    m365Test: {
        subject: '{{appName}} — Microsoft 365 test email',
        body: 'This is a test message from {{appName}}. If you received it, Microsoft 365 mail is configured.',
    },
};
const SETTING_KEY = 'email_copy';
const WORKFLOW_KEY_SET = new Set(WORKFLOW_MAIL_KEYS);
export function isWorkflowKey(key) {
    return WORKFLOW_KEY_SET.has(key);
}
function slotList(value) {
    if (!Array.isArray(value))
        return [];
    const allowed = new Set([
        'admin',
        'hr_head',
        'ta_manager',
        'hiring_manager',
        'account_manager',
        'recruiter',
        'ta_operation',
        'candidate',
        'interview_panel',
        'referral_team',
        'referrer',
        'vendor',
        'profile_owner',
        'profile_requester',
    ]);
    return [...new Set(value.map((item) => String(item)).filter((item) => allowed.has(item)))];
}
function addressList(value) {
    if (!Array.isArray(value))
        return [];
    const seen = new Set();
    const out = [];
    for (const item of value) {
        const email = String(item).trim().toLowerCase();
        if (!email || seen.has(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            continue;
        seen.add(email);
        out.push(email);
    }
    return out;
}
function fill(template, vars) {
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => vars[key] ?? '');
}
export function fillEmailCopy(copy, vars) {
    return { ...copy, subject: fill(copy.subject, vars), body: fill(copy.body, vars) };
}
export async function getEmailCopies() {
    const setting = await prisma.appSetting.findUnique({ where: { key: SETTING_KEY } });
    const stored = (() => {
        if (!setting)
            return {};
        try {
            return JSON.parse(setting.value);
        }
        catch {
            return {};
        }
    })();
    const legacy = await readLegacyWorkflowRows();
    return Object.fromEntries(EMAIL_TOGGLE_KEYS.map((key) => {
        const workflowDefault = isWorkflowKey(key) ? DEFAULT_WORKFLOW_TEMPLATES[key] : null;
        // Workflow emails kept their wording in a separate setting before; read it until the next save.
        const row = stored[key] ?? (workflowDefault ? legacy[key] : undefined);
        const storedRow = row && typeof row === 'object' ? row : {};
        let subject = typeof storedRow.subject === 'string' && storedRow.subject.trim() ? storedRow.subject : DEFAULT_EMAIL_COPY[key].subject;
        let body = typeof storedRow.body === 'string' ? storedRow.body : DEFAULT_EMAIL_COPY[key].body;
        let cc = Array.isArray(storedRow.cc) ? slotList(storedRow.cc) : workflowDefault?.cc ?? [];
        if (workflowDefault && isOutdatedWorkflowBody(key, body)) {
            subject = workflowDefault.subject;
            body = workflowDefault.body;
            cc = [...workflowDefault.cc];
        }
        return [
            key,
            {
                subject,
                body,
                // Recipients never set fall back to the email's default audience (none for app emails).
                to: Array.isArray(storedRow.to) ? slotList(storedRow.to) : [...(workflowDefault?.to ?? [])],
                cc,
                bcc: slotList(storedRow.bcc),
                extraTo: addressList(storedRow.extraTo),
                extraCc: addressList(storedRow.extraCc),
                extraBcc: addressList(storedRow.extraBcc),
            },
        ];
    }));
}
export async function saveEmailCopies(input, updatedBy) {
    const current = await getEmailCopies();
    const next = { ...current };
    for (const key of EMAIL_TOGGLE_KEYS) {
        const row = input[key];
        if (!row)
            continue;
        next[key] = {
            subject: String(row.subject ?? current[key].subject),
            body: String(row.body ?? current[key].body),
            to: slotList(row.to ?? current[key].to),
            cc: slotList(row.cc ?? current[key].cc),
            bcc: slotList(row.bcc ?? current[key].bcc),
            extraTo: addressList(row.extraTo ?? current[key].extraTo),
            extraCc: addressList(row.extraCc ?? current[key].extraCc),
            extraBcc: addressList(row.extraBcc ?? current[key].extraBcc),
        };
    }
    await prisma.appSetting.upsert({
        where: { key: SETTING_KEY },
        create: { key: SETTING_KEY, value: JSON.stringify(next), updatedBy },
        update: { value: JSON.stringify(next), updatedBy },
    });
    return next;
}
export async function resolveEmailWording(kind, fallback, vars) {
    const copies = await getEmailCopies();
    const copy = copies[kind];
    const defaults = DEFAULT_EMAIL_COPY[kind];
    const subjectChanged = copy.subject !== defaults.subject;
    const bodyChanged = copy.body !== defaults.body;
    if (!subjectChanged && !bodyChanged) {
        return { subject: fallback.subject, html: fallback.html, bodyChanged: false };
    }
    const filled = fillEmailCopy(copy, vars ?? {});
    return {
        subject: subjectChanged ? filled.subject : fallback.subject,
        html: fallback.html,
        bodyChanged,
    };
}
export function emailCopyLabel(kind) {
    return EMAIL_TOGGLE_LABELS[kind];
}
