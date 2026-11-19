import { prisma } from './prisma.js';
import { env } from '../config/env.js';
import { sendHtmlEmail } from '../services/email.js';
import { renderWorkflowEmail } from '../email-templates/workflow.js';
import { emailsForRoleSlots, getUserEmailsByIds, getUserEmailsByRoles } from './emailRecipients.js';
import { interviewInvitePreviewDocument, interviewPrepItems, renderInterviewInviteBody } from '../email-templates/interviewInvite.js';
import { getEmailCopies } from './emailCopy.js';
import { getEmailToggles } from './emailToggles.js';
import { DEFAULT_WORKFLOW_TEMPLATES, WORKFLOW_MAIL_KEYS, WORKFLOW_MAIL_LABELS, WORKFLOW_SLOTS, } from './workflowDefaults.js';
export { DEFAULT_WORKFLOW_TEMPLATES, WORKFLOW_MAIL_KEYS, WORKFLOW_MAIL_LABELS, WORKFLOW_SLOTS, };
export { WORKFLOW_SLOT_LABELS } from './workflowDefaults.js';
/**
 * Requirement, interview and referral emails live in the same store as every other app email
 * (on/off in email toggles; subject, body and recipients in email copy). This reads them in the
 * shape the senders below use.
 */
export async function getWorkflowTemplates() {
    const [copies, toggles] = await Promise.all([getEmailCopies(), getEmailToggles()]);
    const slots = (list) => list.filter((slot) => WORKFLOW_SLOTS.includes(slot));
    return Object.fromEntries(WORKFLOW_MAIL_KEYS.map((key) => {
        const copy = copies[key];
        return [
            key,
            {
                enabled: toggles[key] !== false,
                subject: copy.subject,
                body: copy.body,
                to: slots(copy.to),
                cc: slots(copy.cc),
                bcc: slots(copy.bcc),
                extraTo: copy.extraTo,
                extraCc: copy.extraCc,
                extraBcc: copy.extraBcc,
            },
        ];
    }));
}
function fill(template, values) {
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => values[key] ?? '');
}
/** Full email in the shared Stitch design: candidate invites in the candidate layout, the rest Tonal. */
function workflowHtml(key, body, values) {
    return renderWorkflowEmail(key, WORKFLOW_MAIL_LABELS[key], body, values);
}
export function renderWorkflowPreview(key, tpl) {
    const sample = {
        jobTitle: 'Senior Java Developer',
        client: 'Acme Corp',
        reqId: 'REQ-1042',
        businessType: 'Staffing',
        orgUnit: 'Engineering',
        domain: 'Banking',
        project: 'Core payments',
        targetStartDate: '1 Nov 2026',
        location: 'Bengaluru',
        employmentType: 'Permanent',
        designation: 'Senior Java Developer',
        experience: '5–8 years',
        qualification: 'B.E. / B.Tech',
        primarySkills: 'Java, Spring Boot',
        secondarySkills: 'Kafka, AWS',
        salaryBudget: '24,00,000',
        hireCategory: 'Lateral',
        hireType: 'New',
        jobDescription: [
            'We are looking for a Senior Java Developer to build and own the core payment services for a leading bank.',
            '',
            'Responsibilities',
            '- Design and build Spring Boot microservices for card and UPI payments',
            '- Own Kafka event flows, from schema design to production monitoring',
            '- Review code and mentor two junior developers',
            '',
            'Must have',
            '- 5+ years of Java, including Spring Boot',
            '- Hands-on Kafka and SQL performance tuning',
            '',
            'Good to have',
            '- AWS (EKS, RDS) and payments domain experience',
        ].join('\n'),
        recruiterName: 'Recruiter',
        candidateName: 'Asha Rao',
        candidateEmail: 'asha@example.com',
        scheduledAt: 'Tue, 6 Oct 2026, 11:00 AM',
        interviewTime: '11:00 AM',
        panelName: 'Karthik V C',
        interviewRound: 'L1',
        notice: 'You are assigned to this interview.',
        meetingLink: 'https://teams.microsoft.com/l/meetup-join/example',
        portalUrl: `${env.clientOrigin.replace(/\/$/, '')}/interviews/example`,
        acceptInviteUrl: `${env.clientOrigin.replace(/\/$/, '')}/api/interview-rsvp/example?response=accept`,
        declineInviteUrl: `${env.clientOrigin.replace(/\/$/, '')}/api/interview-rsvp/example?response=decline`,
        respondentName: 'Asha Rao',
        respondentRole: 'Candidate',
        recommendation: 'HIRE',
        rating: '4',
        feedbackBody: 'Strong in Java and system design. Recommend moving to the next round.',
        previousStage: 'SOURCING',
        hiringStage: 'INTERVIEW',
        candidatePhone: '+91 98450 12345',
        totalExperience: '6 years',
        currentCompany: 'Infosys',
        referrerName: 'Sneha Iyer',
        referralRelationship: 'Former colleague',
        rejectionReason: 'Skills do not match current openings.',
        actorName: 'Priya (Employee referral team)',
        joiningDate: '2 Nov 2026',
        updatedDetails: '- Location : Hyderabad → Bengaluru\n- Salary budget : 18,00,000 → 24,00,000',
        interviewDate: 'Tuesday, 6th October 2026',
        interviewTimeRange: '11:00 AM – 12:00 PM',
        interviewDuration: '1 hour',
        interviewMode: 'Microsoft Teams (video call)',
        interviewModeShort: 'Teams',
        interviewWhere: 'Online. Use the Join button in this invite.',
        recruiterEmail: 'recruiter@igs.example',
        panelNames: 'Karthik V C, Meera S',
        candidateMeta: '6 years · Infosys',
        panelNotes: 'Focus on Spring Boot microservices and Kafka. The client asked for a live coding exercise.',
        prepItems: interviewPrepItems(true, true).join('\n'),
        outcome: 'l1 interview reject',
        source: 'vendor',
        submittedBy: 'Talentbridge Staffing',
        candidateStatus: 'L1 INTERVIEW → MANAGERIAL INTERVIEW',
        requesterName: 'Rahul Menon',
        ownerName: 'Divya K',
        profileAgeDays: '104',
        lockDays: '90',
        requestNote: 'Candidate fits REQ-1042 that I am working on.',
        decisionNote: 'Go ahead, I am not working with this candidate any more.',
    };
    const subject = fill(tpl.subject, sample);
    if (key === 'interviewScheduledCandidate' || key === 'interviewScheduledPanel') {
        const role = key === 'interviewScheduledCandidate' ? 'candidate' : 'panel';
        return { subject, html: interviewInvitePreviewDocument(renderInterviewInviteBody(role, tpl.body, sample)) };
    }
    const html = workflowHtml(key, tpl.body, sample);
    return { subject, html };
}
async function emailsForSlot(slot, ctx) {
    if (slot === 'vendor')
        return emailsForRoleSlots(['vendor'], ctx.vendorId);
    if (slot === 'admin')
        return (await getUserEmailsByRoles(['ADMIN'])).map((u) => u.email);
    if (slot === 'hr_head')
        return (await getUserEmailsByRoles(['HR_HEAD'])).map((u) => u.email);
    if (slot === 'ta_manager')
        return (await getUserEmailsByRoles(['TA_MANAGER'])).map((u) => u.email);
    if (slot === 'ta_operation' || slot === 'referral_team') {
        const tag = slot === 'ta_operation' ? 'ta_operation' : 'employee_referral';
        const users = await prisma.user.findMany({
            where: { status: 'ACTIVE' },
            select: { email: true, permissions: true },
        });
        return users
            .filter((u) => {
            try {
                const tags = JSON.parse(u.permissions || '[]');
                return Array.isArray(tags) && tags.includes(tag);
            }
            catch {
                return false;
            }
        })
            .map((u) => u.email);
    }
    if (slot === 'referrer') {
        return ctx.referrerId ? (await getUserEmailsByIds([ctx.referrerId])).map((u) => u.email) : [];
    }
    if (slot === 'profile_owner' || slot === 'profile_requester') {
        const id = slot === 'profile_owner' ? ctx.profileOwnerId : ctx.profileRequesterId;
        return id ? (await getUserEmailsByIds([id])).map((u) => u.email) : [];
    }
    if (slot === 'candidate')
        return ctx.candidate?.email ? [ctx.candidate.email] : [];
    if (slot === 'interview_panel')
        return (ctx.panelEmails ?? []).map((p) => p.email);
    if (slot === 'recruiter') {
        const ids = ctx.recruiterIds ?? [];
        return (await getUserEmailsByIds(ids)).map((u) => u.email);
    }
    if (!ctx.requirementId)
        return [];
    const requirement = await prisma.requirement.findUnique({
        where: { id: ctx.requirementId },
        select: { hiringManager: true, accountManager: true },
    });
    if (!requirement)
        return [];
    const id = slot === 'hiring_manager' ? requirement.hiringManager : requirement.accountManager;
    if (!id)
        return [];
    const byId = await getUserEmailsByIds([id]);
    if (byId.length)
        return byId.map((u) => u.email);
    const byName = await prisma.user.findMany({
        where: { status: 'ACTIVE', name: { equals: id, mode: 'insensitive' } },
        select: { email: true },
    });
    return byName.map((u) => u.email);
}
function uniqueEmails(list) {
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        const email = raw.trim();
        const key = email.toLowerCase();
        if (!email.includes('@') || seen.has(key))
            continue;
        seen.add(key);
        out.push(email);
    }
    return out;
}
export async function sendWorkflowMail(input) {
    const templates = await getWorkflowTemplates();
    const tpl = templates[input.key];
    if (!tpl.enabled)
        return { sent: false, reason: 'disabled' };
    const values = input.context.values;
    const [to, cc, bccSlots] = await Promise.all([
        Promise.all(tpl.to.map((slot) => emailsForSlot(slot, input.context))).then((g) => uniqueEmails(g.flat())),
        Promise.all(tpl.cc.map((slot) => emailsForSlot(slot, input.context))).then((g) => uniqueEmails(g.flat())),
        Promise.all(tpl.bcc.map((slot) => emailsForSlot(slot, input.context))).then((g) => uniqueEmails(g.flat())),
    ]);
    const toSet = new Set(to.map((e) => e.toLowerCase()));
    const toAll = uniqueEmails([...to, ...(tpl.extraTo ?? [])]);
    const ccClean = uniqueEmails([...cc, ...(tpl.extraCc ?? [])]).filter((e) => !toSet.has(e.toLowerCase()) && !toAll.some((t) => t.toLowerCase() === e.toLowerCase()));
    const bcc = uniqueEmails([...bccSlots, ...tpl.extraBcc]).filter((e) => !toSet.has(e.toLowerCase()) && !ccClean.some((c) => c.toLowerCase() === e.toLowerCase()));
    if (toAll.length === 0)
        return { sent: false, reason: 'no_recipients' };
    const subject = fill(tpl.subject, values);
    const html = workflowHtml(input.key, tpl.body, values);
    return sendHtmlEmail({
        force: true,
        to: toAll,
        cc: ccClean,
        bcc,
        subject,
        html,
        attachments: input.attachments,
    });
}
const UPDATED_FIELD_LABELS = {
    title: 'Title',
    client: 'Client',
    department: 'Department',
    hiringManager: 'Hiring manager',
    accountManager: 'Account manager',
    location: 'Location',
    locationCity: 'City',
    workMode: 'Work mode',
    isRemote: 'Remote',
    openings: 'Openings',
    priority: 'Priority',
    seniorityLevel: 'Seniority',
    employmentType: 'Employment type',
    businessType: 'Business type',
    domain: 'Domain',
    jobType: 'Job type',
    employmentChannel: 'Employment channel',
    requirementFor: 'Requirement for',
    replacementEmployeeName: 'Replacement for',
    hireCategory: 'Hire category',
    hireType: 'Hire type',
    education: 'Qualification',
    experienceLabel: 'Experience',
    experienceMinYears: 'Minimum experience',
    experienceMaxYears: 'Maximum experience',
    primarySkills: 'Primary skills',
    secondarySkills: 'Secondary skills',
    salaryBand: 'Salary budget',
    projectName: 'Project',
    orgUnit: 'Org unit',
    targetStartDate: 'Target start date',
    jobDescription: 'Job description',
    description: 'Description',
};
function formatFieldValue(value) {
    if (value == null || value === '')
        return '';
    if (typeof value === 'boolean')
        return value ? 'Yes' : 'No';
    if (value instanceof Date)
        return value.toLocaleDateString('en-IN');
    if (Array.isArray(value))
        return value.map((item) => String(item)).filter(Boolean).join(', ');
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed))
                    return parsed.map((item) => String(item)).filter(Boolean).join(', ');
            }
            catch {
                /* keep the string */
            }
        }
        return trimmed.replace(/\s+/g, ' ');
    }
    if (typeof value === 'number')
        return String(value);
    return '';
}
/** Dash lines for fields whose value actually changed: previous → new. */
export function formatUpdatedDetails(data, previous) {
    const lines = Object.entries(UPDATED_FIELD_LABELS)
        .filter(([key]) => Object.prototype.hasOwnProperty.call(data, key))
        .map(([key, label]) => {
        const next = formatFieldValue(data[key]);
        const prior = previous ? formatFieldValue(previous[key]) : '';
        if (previous && next === prior)
            return '';
        if (!next && !prior)
            return '';
        const value = previous ? `${prior || '—'} → ${next || '—'}` : next;
        return `- ${label} : ${value}`;
    })
        .filter(Boolean);
    return lines.length ? lines.join('\n') : '- Updated : No field values changed';
}
function skillList(raw) {
    try {
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string').join(', ') : '';
    }
    catch {
        return '';
    }
}
export async function requirementMailValues(requirementId, extra = {}) {
    const row = await prisma.requirement.findUnique({ where: { id: requirementId } });
    if (!row)
        return null;
    const experience = row.experienceLabel ||
        [row.experienceMinYears, row.experienceMaxYears].filter((n) => n != null).join('–') +
            (row.experienceMinYears != null || row.experienceMaxYears != null ? ' years' : '');
    let qualification = '';
    try {
        const edu = JSON.parse(row.education || '[]');
        qualification = Array.isArray(edu) ? edu.join(', ') : String(row.education || '');
    }
    catch {
        qualification = row.education || '';
    }
    const values = {
        jobTitle: row.title,
        client: row.client ?? '',
        reqId: row.jobCode ?? row.id,
        businessType: row.businessType ?? '',
        orgUnit: row.orgUnit || row.department || '',
        domain: row.domain ?? '',
        project: row.projectName ?? '',
        targetStartDate: row.targetStartDate ? row.targetStartDate.toLocaleDateString('en-IN') : '',
        location: row.location || row.locationCity || '',
        employmentType: row.employmentType ?? '',
        designation: row.title,
        experience: experience.replace(/ years years/, ' years'),
        qualification,
        primarySkills: skillList(row.primarySkills),
        secondarySkills: skillList(row.secondarySkills),
        salaryBudget: row.salaryBand ?? '',
        hireCategory: row.hireCategory ?? '',
        hireType: row.hireType ?? '',
        jobDescription: row.jobDescription || row.description || '',
        hiringStage: row.hiringStage ?? '',
        portalUrl: `${env.clientOrigin.replace(/\/$/, '')}/requirements/${row.id}`,
        ...extra,
    };
    let recruiterIds = [];
    try {
        const parsed = JSON.parse(row.recruiters || '[]');
        const pending = JSON.parse(row.pendingRecruiters || '[]');
        recruiterIds = [...(Array.isArray(parsed) ? parsed : []), ...(Array.isArray(pending) ? pending : [])];
    }
    catch {
        recruiterIds = [];
    }
    return { row, values, recruiterIds };
}
export function queueWorkflow(work) {
    work
        .then((result) => {
        if (result && typeof result === 'object' && 'sent' in result && result.sent === false) {
            console.error('[workflow-mail] not sent', result);
        }
    })
        .catch((err) => console.error('[workflow-mail]', err instanceof Error ? err.message : err));
}
