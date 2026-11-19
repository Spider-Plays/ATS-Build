/**
 * Default subject, body and recipients for the emails whose body is admin-editable text rendered
 * into design blocks (requirements, interviews, referrals). No imports: emailToggles, emailCopy and
 * workflowMail all read this, so it must not pull any of them in.
 */
export const WORKFLOW_MAIL_KEYS = [
    'requirementRaised',
    'requirementApproved',
    'recruiterAssigned',
    'recruiterAccepted',
    'requirementUpdated',
    'candidateCreated',
    'interviewScheduledCandidate',
    'interviewScheduledPanel',
    'interviewCancelledCandidate',
    'interviewCancelledPanel',
    'interviewRsvpAccepted',
    'interviewRsvpDeclined',
    'interviewFeedback',
    'requirementStageChanged',
    'referralSubmitted',
    'referralRejected',
    'referralAssigned',
    'referralRecruiterRejected',
    'referralJoined',
    'referralReceived',
    'referralClosed',
    'profileRequested',
    'profileRequestApproved',
    'profileRequestRejected',
];
export const WORKFLOW_SLOTS = [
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
];
export const WORKFLOW_SLOT_LABELS = {
    admin: 'Admin',
    hr_head: 'HR Head',
    ta_manager: 'TA Manager',
    hiring_manager: 'Hiring manager of the requirement',
    account_manager: 'Account manager of the requirement',
    recruiter: 'Assigned recruiter',
    ta_operation: 'Users with TA Operation tag',
    candidate: 'Candidate',
    interview_panel: 'Interview panel',
    referral_team: 'Users with Employee referral tag',
    referrer: 'Referring employee',
    vendor: 'Vendor portal user',
    profile_owner: 'Recruiter who owns the profile',
    profile_requester: 'Recruiter requesting the profile',
};
export const WORKFLOW_MAIL_LABELS = {
    requirementRaised: 'Requirement raised',
    requirementApproved: 'Requirement approved',
    recruiterAssigned: 'Recruiter assigned',
    recruiterAccepted: 'Recruiter accepted',
    requirementUpdated: 'Requirement updated',
    candidateCreated: 'Candidate profile created',
    interviewScheduledCandidate: 'Interview scheduled — candidate',
    interviewScheduledPanel: 'Interview scheduled',
    interviewCancelledCandidate: 'Interview cancelled — candidate',
    interviewCancelledPanel: 'Interview cancelled',
    interviewRsvpAccepted: 'Interview invite accepted',
    interviewRsvpDeclined: 'Interview invite declined',
    interviewFeedback: 'Interview feedback submitted',
    requirementStageChanged: 'Requirement stage changed',
    referralSubmitted: 'Employee referral submitted',
    referralRejected: 'Employee referral rejected',
    referralAssigned: 'Employee referral assigned to recruiter',
    referralRecruiterRejected: 'Employee referral rejected by recruiter',
    referralJoined: 'Employee referral joined',
    referralReceived: 'Employee referral received — to referrer',
    referralClosed: 'Employee referral closed — to referrer',
    profileRequested: 'Candidate profile requested',
    profileRequestApproved: 'Candidate profile request approved',
    profileRequestRejected: 'Candidate profile request rejected',
};
const RAISED_BODY = `A new requirement has been raised for {{jobTitle}} — {{client}}.

- Req ID : {{reqId}}
- Client : {{client}}
- Business Type : {{businessType}}
- Org Unit : {{orgUnit}}
- Domain : {{domain}}
- Project : {{project}}
- Target Start Date : {{targetStartDate}}
- Location : {{location}}
- Type of employment : {{employmentType}}
- Designation : {{designation}}
- Experience : {{experience}}
- Qualification : {{qualification}}
- Primary Skill set : {{primarySkills}}
- Secondary Skill set : {{secondarySkills}}
- Sal Budget : {{salaryBudget}}
- Hire Category : {{hireCategory}}
- Hire Type : {{hireType}}

{{jobDescriptionCard}}`;
const REFERRAL_DETAILS = `- Candidate : {{candidateName}}
- Email : {{candidateEmail}}
- Phone : {{candidatePhone}}
- Total experience : {{totalExperience}}
- Current company : {{currentCompany}}
- Role : {{jobTitle}}
- Req ID : {{reqId}}
- Referred by : {{referrerName}}
- Relationship : {{referralRelationship}}`;
function template(partial) {
    return {
        enabled: true,
        bcc: [],
        extraTo: [],
        extraCc: [],
        extraBcc: [],
        ...partial,
    };
}
export const DEFAULT_WORKFLOW_TEMPLATES = {
    requirementRaised: template({
        to: ['hr_head'],
        cc: ['ta_manager', 'hiring_manager', 'account_manager', 'recruiter', 'ta_operation'],
        subject: 'Requirement raised — {{jobTitle}} — {{client}}',
        body: RAISED_BODY,
    }),
    requirementApproved: template({
        to: ['hiring_manager'],
        cc: ['ta_manager', 'hr_head', 'account_manager', 'recruiter', 'ta_operation'],
        subject: 'Requirement approved — {{jobTitle}} — {{client}}',
        body: `The requirement {{jobTitle}} — {{client}} ({{reqId}}) has been approved and is live.\n\n${RAISED_BODY}`,
    }),
    recruiterAssigned: template({
        to: ['recruiter'],
        cc: ['ta_manager', 'ta_operation'],
        subject: 'Requirement assigned to you — {{jobTitle}}',
        body: `This requirement is assigned to you. Go to ATS, accept it, and start working on it.\n\n{{portalButton}}\n\n${RAISED_BODY}`,
    }),
    recruiterAccepted: template({
        to: ['ta_operation'],
        cc: ['ta_manager', 'recruiter'],
        subject: 'Recruiter accepted — {{jobTitle}} — {{client}}',
        body: `{{recruiterName}} has accepted the requirement {{jobTitle}} — {{client}} ({{reqId}}).`,
    }),
    requirementUpdated: template({
        to: ['recruiter', 'ta_manager', 'ta_operation'],
        cc: ['hiring_manager', 'account_manager'],
        subject: 'Requirement updated — {{jobTitle}} — {{client}}',
        body: `The requirement {{jobTitle}} — {{client}} ({{reqId}}) was updated. Only the fields below changed. Everything else is the same.\n\n{{updatedDetails}}`,
    }),
    candidateCreated: template({
        to: ['recruiter'],
        cc: ['ta_operation'],
        subject: 'Candidate profile created — {{candidateName}}',
        body: `A candidate profile has been created.\n\n- Name : {{candidateName}}\n- Email : {{candidateEmail}}\n- Role : {{jobTitle}}\n- Req ID : {{reqId}}\n- Source : {{source}}\n- Submitted by : {{submittedBy}}\n\n{{portalButton}}`,
    }),
    interviewScheduledCandidate: template({
        to: ['candidate'],
        cc: [],
        subject: 'Interview invitation — {{jobTitle}} ({{interviewRound}}) | IGS',
        body: `Hello {{candidateName}},

Thank you for your interest in the {{jobTitle}} role at IGS. We would like to invite you to the next interview round: {{interviewRound}}.

- Date : {{interviewDate}}
- Time : {{interviewTimeRange}} IST
- Duration : {{interviewDuration}}
- Mode : {{interviewMode}}
- Where : {{interviewWhere}}

{{joinMeetingButton}}

{{prepChecklist}}

Please accept this calendar invite to confirm you can attend. If the time does not work for you, reply to this invite or write to {{recruiterName}} at {{recruiterEmail}} and we will find another slot.

All the best,
Talent Acquisition, IGS Global`,
    }),
    interviewScheduledPanel: template({
        to: ['interview_panel'],
        cc: ['recruiter', 'ta_operation'],
        subject: 'Interview: {{candidateName}} · {{jobTitle}} · {{interviewRound}}',
        body: `Hello {{panelName}},

You are on the interview panel for this {{interviewRound}} round. Please accept this invite to confirm.

{{candidateCard}}

- When : {{interviewDate}}, {{interviewTimeRange}} IST ({{interviewDuration}})
- Mode : {{interviewMode}}
- Where : {{interviewWhere}}
- Position : {{jobTitle}}
- Project : {{project}}
- Panel : {{panelNames}}

{{panelNotes}}

{{interviewKitButton}} {{joinMeetingButton}}

Please note : For the {{interviewRound}}, your assessment comment must give detailed feedback against the JD (skills, domain, tools). Keep the JD open while you interview, and submit feedback in Stitch ATS on the same day.

Note : Sign in to Stitch ATS with your IGS account (Continue with Microsoft). If you cannot sign in, contact the Stitch ATS admin. For changes to this interview, contact {{recruiterName}}.`,
    }),
    interviewCancelledCandidate: template({
        to: ['candidate'],
        cc: [],
        subject: 'Interview cancelled — {{jobTitle}} ({{interviewRound}}) | IGS',
        body: `Hello {{candidateName}},

Your {{interviewRound}} interview for the {{jobTitle}} role at IGS has been cancelled. We are sorry for any inconvenience.

- Date : {{interviewDate}}
- Time : {{interviewTimeRange}} IST
- Mode : {{interviewMode}}

The calendar invite has been withdrawn, so you do not need to join. Your application is still active, and {{recruiterName}} will be in touch about next steps. If you have any questions, write to {{recruiterEmail}}.

Best regards,
Talent Acquisition, IGS Global`,
    }),
    interviewCancelledPanel: template({
        to: ['interview_panel'],
        cc: ['recruiter', 'ta_operation'],
        subject: 'Interview cancelled: {{candidateName}} · {{jobTitle}} · {{interviewRound}}',
        body: `Hello,

The {{interviewRound}} interview below has been cancelled. It has been removed from your calendar, and no feedback is needed.

{{candidateCard}}

- Was scheduled : {{interviewDate}}, {{interviewTimeRange}} IST
- Mode : {{interviewMode}}
- Position : {{jobTitle}}
- Project : {{project}}
- Panel : {{panelNames}}

If it is rescheduled, you will receive a new invite. For questions, contact {{recruiterName}}.

{{portalButton}}`,
    }),
    interviewRsvpAccepted: template({
        to: ['recruiter'],
        cc: ['ta_operation'],
        subject: 'Interview accepted — {{respondentName}} — {{jobTitle}}',
        body: `{{respondentName}} ({{respondentRole}}) accepted the interview invite for {{candidateName}} — {{jobTitle}} ({{client}}).\n\n- When : {{scheduledAt}}\n- Round : {{interviewRound}}`,
    }),
    interviewRsvpDeclined: template({
        to: ['recruiter'],
        cc: ['ta_operation'],
        subject: 'Interview declined — {{respondentName}} — {{jobTitle}}',
        body: `{{respondentName}} ({{respondentRole}}) declined the interview invite for {{candidateName}} — {{jobTitle}} ({{client}}).\n\n- When : {{scheduledAt}}\n- Round : {{interviewRound}}`,
    }),
    interviewFeedback: template({
        to: ['recruiter'],
        cc: ['ta_manager', 'ta_operation'],
        subject: 'Interview feedback — {{candidateName}} — {{interviewRound}}',
        body: `Feedback was submitted for {{candidateName}} on {{jobTitle}} ({{reqId}}).\n\n- Round : {{interviewRound}}\n- Recommendation : {{recommendation}}\n- Rating : {{rating}}\n- Candidate status : {{candidateStatus}}\n\n{{feedbackBody}}`,
    }),
    requirementStageChanged: template({
        to: ['hiring_manager', 'recruiter'],
        cc: ['ta_manager', 'ta_operation'],
        subject: 'Requirement stage changed — {{jobTitle}}',
        body: `{{jobTitle}} — {{client}} ({{reqId}}) moved from {{previousStage}} to {{hiringStage}}.`,
    }),
    referralReceived: template({
        to: ['referrer'],
        cc: [],
        subject: 'Thank you for your referral — {{candidateName}}',
        body: `Hello {{referrerName}},

Thank you for referring {{candidateName}} for {{jobTitle}}. The employee referral team will review the profile and we will email you when there is an update.

- Candidate : {{candidateName}}
- Role : {{jobTitle}}
- Req ID : {{reqId}}

{{portalButton}}`,
    }),
    referralClosed: template({
        to: ['referrer'],
        cc: ['referral_team'],
        subject: 'Employee referral update — {{candidateName}}',
        body: `Hello {{referrerName}},

Thank you for referring {{candidateName}}. Their application for {{jobTitle}} has closed and will not be taken forward.

- Candidate : {{candidateName}}
- Role : {{jobTitle}}
- Outcome : {{outcome}}

You can refer them again for another role, and keep the referrals coming.`,
    }),
    referralSubmitted: template({
        to: ['referral_team'],
        cc: ['ta_operation', 'ta_manager'],
        subject: 'Employee referral — {{candidateName}} — {{jobTitle}}',
        body: `{{referrerName}} referred {{candidateName}}. Review the profile and assign it to a recruiter or reject it.

${REFERRAL_DETAILS}

{{portalButton}}`,
    }),
    referralRejected: template({
        to: ['referrer'],
        cc: ['referral_team', 'ta_operation', 'ta_manager'],
        subject: 'Employee referral not taken forward — {{candidateName}}',
        body: `The referral of {{candidateName}} by {{referrerName}} was reviewed and will not be taken forward.

- Reason : {{rejectionReason}}
- Reviewed by : {{actorName}}

${REFERRAL_DETAILS}`,
    }),
    referralAssigned: template({
        to: ['recruiter'],
        cc: ['referral_team', 'ta_operation', 'ta_manager'],
        subject: 'Employee referral assigned to you — {{candidateName}}',
        body: `{{actorName}} assigned the referral of {{candidateName}} to {{recruiterName}}. Open Approvals in Stitch ATS to accept or reject the profile.

${REFERRAL_DETAILS}

{{portalButton}}`,
    }),
    referralRecruiterRejected: template({
        to: ['referral_team'],
        cc: ['ta_operation', 'ta_manager'],
        subject: 'Employee referral rejected by recruiter — {{candidateName}}',
        body: `{{recruiterName}} rejected the referral of {{candidateName}}. The profile is moved to Bank and stays on the Employee Referral page, where it can be assigned to another recruiter.

- Reason : {{rejectionReason}}

${REFERRAL_DETAILS}

{{portalButton}}`,
    }),
    referralJoined: template({
        to: ['referrer'],
        cc: ['referral_team', 'ta_operation', 'ta_manager'],
        subject: 'Employee referral joined — {{candidateName}}',
        body: `{{candidateName}}, referred by {{referrerName}}, has joined IGS.

- Candidate : {{candidateName}}
- Email : {{candidateEmail}}
- Role : {{jobTitle}}
- Req ID : {{reqId}}
- Date of joining : {{joiningDate}}
- Recruiter : {{recruiterName}}
- Total experience : {{totalExperience}}

The referral bonus is processed after the candidate completes 6 months.`,
    }),
    profileRequested: template({
        to: ['profile_owner'],
        cc: [],
        subject: 'Profile request — {{candidateName}} — from {{requesterName}}',
        body: `{{requesterName}} has asked you to hand over the candidate profile of {{candidateName}}. The profile has been with you for {{profileAgeDays}} days, past the {{lockDays}}-day lock.

- Candidate : {{candidateName}}
- Email : {{candidateEmail}}
- Current owner : {{ownerName}}
- Requested by : {{requesterName}}
- Note : {{requestNote}}

Open the candidate in Stitch ATS to accept or reject the request.

{{portalButton}}`,
    }),
    profileRequestApproved: template({
        to: ['profile_requester', 'profile_owner'],
        cc: ['ta_manager', 'ta_operation'],
        subject: 'Profile request approved — {{candidateName}} moves to {{requesterName}}',
        body: `{{actorName}} approved the request. The candidate profile of {{candidateName}} now belongs to {{requesterName}}.

- Candidate : {{candidateName}}
- Previous owner : {{ownerName}}
- New owner : {{requesterName}}
- Comments : {{decisionNote}}

{{portalButton}}`,
    }),
    profileRequestRejected: template({
        to: ['profile_requester', 'profile_owner'],
        cc: ['ta_operation'],
        subject: 'Profile request rejected — {{candidateName}}',
        body: `{{actorName}} rejected the request from {{requesterName}} for the candidate profile of {{candidateName}}. The profile stays with {{ownerName}}.

- Candidate : {{candidateName}}
- Owner : {{ownerName}}
- Requested by : {{requesterName}}
- Comments : {{decisionNote}}

{{portalButton}}`,
    }),
};
/**
 * Bodies built around a token added in a later layout. A stored body without it is the older
 * layout, so it moves to the current default once; edits that keep the token are kept.
 */
const REQUIRED_BODY_TOKEN = {
    candidateCreated: '{{submittedBy}}',
    interviewScheduledCandidate: '{{prepChecklist}}',
    interviewScheduledPanel: '{{candidateCard}}',
    interviewFeedback: '{{candidateStatus}}',
};
/** True when a stored body should be replaced by the current default. */
export function isOutdatedWorkflowBody(key, body) {
    if (!body.trim())
        return true;
    const token = REQUIRED_BODY_TOKEN[key];
    if (token && !body.includes(token))
        return true;
    return body.includes('{{updatedDetails}}') && !body.includes('Only the fields below changed');
}
/** Placeholders an editor can insert, read from the default wording. */
export function workflowPlaceholders(key) {
    const tpl = DEFAULT_WORKFLOW_TEMPLATES[key];
    const found = new Set();
    for (const match of `${tpl.subject}\n${tpl.body}`.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g))
        found.add(match[1]);
    return [...found];
}
