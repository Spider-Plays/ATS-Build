import { Resend } from 'resend';
import sanitizeHtml from 'sanitize-html';
import { env } from '../config/env.js';
import { getEmailBrandInlineAttachments } from '../email-templates/assets.js';
import { getEmailBrandInlineAttachments as getLegacyBrandInlineAttachments } from '../lib/emailBrandAssets.js';
import { renderEmail } from '../email-templates/layout.js';
import * as T from '../email-templates/templates.js';
import { workflowBodyBlocks } from '../email-templates/workflow.js';
import { isM365EmailConfigured, sendM365HtmlEmail } from '../integrations/m365/index.js';
import { isEmailKindEnabled } from '../lib/emailToggles.js';
import { emailCopyLabel, getEmailCopies, resolveEmailWording } from '../lib/emailCopy.js';
import { emailsForRoleSlots } from '../lib/emailRecipients.js';
/**
 * Reduce arbitrary (possibly HTML) input to plain text. A regex tag-strip is not a
 * safe sanitizer — malformed or nested markup can survive — so defer to sanitize-html
 * with no allowed tags, which also decodes entities correctly.
 */
function toPlainText(value) {
    return sanitizeHtml(value, { allowedTags: [], allowedAttributes: {} });
}
/** Greeting for staff emails sent to everyone configured on Email delivery at once. */
const TEAM_GREETING = 'team';
export function isEmailConfigured() {
    return isM365EmailConfigured() || Boolean(env.resendApiKey);
}
/** Prefix QA staging subjects so test mail is easy to spot in inboxes. */
function formatEmailSubject(subject) {
    if (process.env.ATS_ENV !== 'staging')
        return subject;
    return subject.startsWith('[QA] ') ? subject : `[QA] ${subject}`;
}
export async function sendHtmlEmail(params) {
    if (params.kind && !params.force && !(await isEmailKindEnabled(params.kind))) {
        return { sent: false, reason: 'disabled' };
    }
    let subjectText = params.subject;
    let html = params.html;
    let to = params.to;
    let cc = params.cc;
    let bcc = params.bcc;
    if (params.kind && !params.force) {
        const copy = (await getEmailCopies())[params.kind];
        const merge = (base, extra) => {
            const seen = new Set();
            const out = [];
            for (const item of [...(base ?? []), ...extra]) {
                const email = item.trim().toLowerCase();
                if (!email || seen.has(email))
                    continue;
                seen.add(email);
                out.push(email);
            }
            return out;
        };
        const only = Boolean(params.configuredOnly);
        const baseTo = only ? [] : Array.isArray(params.to) ? params.to : [params.to];
        const ctx = { ...params.recipientContext, vendorId: params.vendorId ?? params.recipientContext?.vendorId };
        const [toSlots, ccSlots, bccSlots] = await Promise.all([
            emailsForRoleSlots(copy.to, ctx),
            emailsForRoleSlots(copy.cc, ctx),
            emailsForRoleSlots(copy.bcc, ctx),
        ]);
        const toList = merge(baseTo, [...toSlots, ...(copy.extraTo ?? [])]);
        const toSet = new Set(toList);
        const ccList = merge(only ? [] : params.cc, [...ccSlots, ...(copy.extraCc ?? [])]).filter((email) => !toSet.has(email));
        const bccList = merge(only ? [] : params.bcc, [...bccSlots, ...copy.extraBcc]).filter((email) => !toSet.has(email) && !ccList.includes(email));
        if (only && toList.length === 0)
            return { sent: false, reason: 'no_recipients' };
        to = toList;
        cc = ccList;
        bcc = bccList;
        const wording = await resolveEmailWording(params.kind, { subject: params.subject, html: params.html }, params.vars);
        subjectText = wording.subject;
        // A custom body that leaves out the set-password link (older saved wording used
        // {{tempPassword}}) would strand the recipient, so the standard email is sent instead.
        const dropsSetupLink = Boolean(params.vars?.setupUrl) && !copy.body.includes('{{setupUrl}}');
        if (wording.bodyChanged && !dropsSetupLink) {
            // An admin-written message uses the same layout and blocks as every other email.
            const values = Object.fromEntries(Object.entries(params.vars ?? {}).map(([key, value]) => [key, value ?? '']));
            const label = emailCopyLabel(params.kind);
            const note = renderEmail({
                audience: params.audience ?? 'staff',
                eyebrow: env.appName,
                title: label,
                blocks: workflowBodyBlocks(copy.body, values),
            });
            html = params.kind === 'openRequisitionReport' ? `${note}${params.html}` : note;
        }
    }
    const subject = formatEmailSubject(subjectText);
    // Brand images referenced by cid. The open requisition report still uses the older lockup's ids.
    const referenced = (cid) => html.includes(`cid:${cid}"`);
    const inlineAttachments = [...getEmailBrandInlineAttachments(html), ...getLegacyBrandInlineAttachments(html)].filter((image, index, all) => referenced(image.cid) && all.findIndex((other) => other.cid === image.cid) === index);
    if (isM365EmailConfigured()) {
        return sendM365HtmlEmail({ ...params, to, cc, bcc, subject, html, inlineAttachments });
    }
    if (!env.resendApiKey)
        return { sent: false, reason: 'not_configured' };
    const resend = new Resend(env.resendApiKey);
    try {
        const { data, error } = await resend.emails.send({
            from: env.emailFrom,
            to,
            ...(cc?.length ? { cc } : {}),
            ...(bcc?.length ? { bcc } : {}),
            subject,
            html,
            attachments: [
                ...inlineAttachments.map((item) => ({
                    filename: item.filename,
                    content: item.content,
                    contentType: item.contentType,
                    contentId: item.cid,
                })),
                ...(params.attachments?.map((item) => ({
                    filename: item.filename,
                    content: item.content,
                })) ?? []),
            ],
        });
        if (error)
            return { sent: false, reason: 'error', message: error.message };
        return { sent: true, id: data?.id ?? 'unknown' };
    }
    catch (e) {
        return { sent: false, reason: 'error', message: e instanceof Error ? e.message : 'Failed to send email' };
    }
}
/*
 * Every sender below renders with the shared Stitch email design (email-templates/templates.ts):
 * the Portal layout for candidates, vendors and referrers, the Tonal layout for staff.
 */
/** Staff invite. Carries a single-use link to choose a password; no password is ever emailed. */
export async function sendInviteEmail(params) {
    if (params.role === 'VENDOR') {
        return sendVendorInviteEmail({ to: params.to, name: params.name, setupUrl: params.setupUrl });
    }
    return sendHtmlEmail({
        kind: 'invite',
        vars: { name: params.name, role: params.role, setupUrl: params.setupUrl, appName: env.appName },
        to: params.to,
        ...T.inviteEmail(params),
    });
}
/** Portal invite for a newly created vendor: set-password link plus onboarding instructions. */
export async function sendVendorInviteEmail(params) {
    return sendHtmlEmail({
        kind: 'vendorInvite',
        audience: 'vendor',
        vendorId: params.vendorId,
        vars: { name: params.name, setupUrl: params.setupUrl, appName: env.appName },
        to: params.to,
        ...T.vendorInviteEmail(params),
    });
}
/** Tells the owner an admin changed their password. The admin shares the new one in person, never by email. */
export async function sendAdminPasswordEmail(params) {
    return sendHtmlEmail({
        kind: 'adminPasswordReset',
        vars: { name: params.name, appName: env.appName },
        to: params.to,
        ...T.adminPasswordEmail(params),
    });
}
export async function sendPasswordResetEmail(params) {
    return sendHtmlEmail({
        kind: 'passwordReset',
        vars: { name: params.name, resetUrl: params.resetUrl, appName: env.appName },
        to: params.to,
        ...T.passwordResetEmail(params),
    });
}
export async function sendEmailVerificationEmail(params) {
    return sendHtmlEmail({
        force: true,
        audience: 'candidate',
        vars: { name: params.name, verifyUrl: params.verifyUrl, appName: env.appName },
        to: params.to,
        ...T.emailVerificationEmail(params),
    });
}
export async function sendOfferSentEmail(params) {
    return sendHtmlEmail({
        kind: 'offerSent',
        audience: 'candidate',
        vars: { candidateName: params.candidateName, jobTitle: '', appName: env.appName, portalOfferUrl: params.portalOfferUrl },
        to: params.to,
        ...T.offerSentEmail(params),
    });
}
function sendOfferOutcomeEmail(params, accepted) {
    return sendHtmlEmail({
        kind: accepted ? 'offerAccepted' : 'offerDeclined',
        configuredOnly: true,
        recipientContext: params.recipientContext,
        vars: { recipientName: TEAM_GREETING, candidateName: params.candidateName, jobTitle: params.jobTitle },
        to: [],
        ...T.offerOutcomeEmail({ ...params, recipientName: TEAM_GREETING, accepted }),
    });
}
/** Goes only to the recipients set on Email delivery. */
export function sendOfferAcceptedEmail(params) {
    return sendOfferOutcomeEmail(params, true);
}
/** Goes only to the recipients set on Email delivery. */
export function sendOfferDeclinedEmail(params) {
    return sendOfferOutcomeEmail(params, false);
}
export async function sendInterviewReminderEmail(params) {
    const audience = params.audience ?? 'staff';
    return sendHtmlEmail({
        kind: 'interviewReminder',
        audience,
        vars: { recipientName: params.recipientName, type: params.type, scheduledAt: params.scheduledAt, hoursUntil: String(params.hoursUntil), meetingLink: params.meetingLink, location: params.location, candidateName: params.candidateName },
        to: params.to,
        ...T.interviewReminderEmail({ ...params, audience }),
        attachments: params.calendarInvite
            ? [{ filename: 'interview.ics', contentType: 'text/calendar; method=REQUEST', content: params.calendarInvite }]
            : undefined,
    });
}
export async function sendCandidateStatusEmail(params) {
    const message = T.CANDIDATE_STATUS_MESSAGES[params.status] ?? 'Your application status has been updated.';
    const portalUrl = `${env.clientOrigin.replace(/\/$/, '')}/login`;
    return sendHtmlEmail({
        kind: 'candidateStatus',
        audience: 'candidate',
        vars: { candidateName: params.candidateName, jobTitle: params.jobTitle, status: params.status, message, portalUrl },
        to: params.to,
        ...T.candidateStatusEmail(params),
    });
}
export async function sendJobDescriptionEmail(params) {
    return sendHtmlEmail({
        kind: 'jobDescription',
        audience: 'candidate',
        // Client stays blank so even edited wording never names the client to the candidate.
        vars: { candidateName: params.candidateName, jobTitle: params.jobTitle, client: '', jobCode: params.jobCode ?? '', jobDescription: params.jobDescription },
        to: params.to,
        ...T.jobDescriptionEmail(params),
    });
}
export async function sendVendorAssignmentEmail(params) {
    const portalUrl = `${env.clientOrigin.replace(/\/$/, '')}/staffportal`;
    return sendHtmlEmail({
        kind: 'vendorAssignment',
        audience: 'vendor',
        vendorId: params.vendorId,
        vars: { recipientName: params.recipientName, vendorName: params.vendorName, roles: params.requirements.map((r) => r.title).join(', '), portalUrl },
        to: params.to,
        ...T.vendorAssignmentEmail(params),
    });
}
/**
 * Notification bodies arrive as light HTML (<strong>, <a href>). The template escapes its text and
 * turns bare URLs into links, so keep each link's address next to its label.
 */
function noticeText(html) {
    const withUrls = html.replace(/<a\s[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, (_match, href, label) => `${label}: ${href}`);
    return toPlainText(withUrls).replace(/\s+/g, ' ').trim();
}
/**
 * Staff notification. Without `to`, it goes only to the recipients set on Email delivery
 * (no hard-coded defaults); with `to`, it goes to that person plus anyone configured.
 */
export async function sendStaffNotificationEmail(params) {
    const recipientName = params.recipientName ?? TEAM_GREETING;
    const body = noticeText(params.body);
    return sendHtmlEmail({
        kind: params.kind,
        audience: params.audience,
        vendorId: params.vendorId,
        recipientContext: params.recipientContext,
        configuredOnly: !params.to,
        vars: { recipientName, subject: params.subject, headline: params.headline, body },
        to: params.to ?? [],
        ...T.staffNotificationEmail({ recipientName, subject: params.subject, headline: params.headline, body, audience: params.audience }),
    });
}
export async function sendRequirementAgingAlertEmail(params) {
    return sendHtmlEmail({
        kind: 'requirementAging',
        vars: { recipientName: params.recipientName, title: params.title, jobCode: params.jobCode ?? '', daysOpen: String(params.daysOpen), threshold: String(params.threshold), requirementUrl: params.requirementUrl },
        to: params.to,
        cc: params.cc,
        bcc: params.bcc,
        ...T.requirementAgingAlertEmail(params),
    });
}
export async function sendOpenRequisitionReportEmail(params) {
    return sendHtmlEmail({
        kind: 'openRequisitionReport',
        vars: { asOn: params.asOn, active: '' },
        to: params.to,
        cc: params.cc,
        bcc: params.bcc,
        subject: params.subject || `IGS | Talent Acquisition | Open Requisition status as on ${params.asOn}`,
        html: params.html,
    });
}
