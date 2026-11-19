import { env } from '../config/env.js';
import { renderBlocks } from './blocks.js';
import { renderEmail } from './layout.js';
import { ACCENTS, escapeHtml as esc } from './tokens.js';
/**
 * Workflow mails have admin-editable plain-text bodies (Admin → Email delivery).
 * This turns that text into design blocks:
 *   "- Label : value" lines        → detail rows
 *   "- Label :" + following lines  → document panel (e.g. job description)
 *   {{joinMeetingButton}} etc.     → buttons
 *   "Please note …" / "Note : …"   → callouts
 *   "Hello Name,"                  → greeting
 *   {{candidateCard}}              → candidate snapshot (interview panel invite)
 *   {{panelNotes}}                 → recruiter's note callout, dropped when empty
 *   {{prepChecklist}}              → numbered "before your interview" list
 *   {{jobDescriptionCard}}         → job description card (sections, bullets)
 */
export function fillTemplate(template, values) {
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => values[key] ?? '');
}
const BUTTON_TOKENS = {
    joinMeetingButton: { valueKey: 'meetingLink', label: 'Join meeting' },
    portalButton: { valueKey: 'portalUrl', label: 'Go to portal' },
    interviewKitButton: { valueKey: 'portalUrl', label: 'Open resume & JD' },
    acceptInviteButton: { valueKey: 'acceptInviteUrl', label: 'Accept invite' },
    declineInviteButton: { valueKey: 'declineInviteUrl', label: 'Decline' },
};
const linkify = (text) => esc(text).replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" target="_blank" style="font-weight:600;text-decoration:none;">${url}</a>`);
const BLOCK_TOKENS = ['candidateCard', 'panelNotes', 'prepChecklist', 'jobDescriptionCard'];
const MARKER_PATTERN = new RegExp(`\\{\\{\\s*(${[...Object.keys(BUTTON_TOKENS), ...BLOCK_TOKENS].join('|')})\\s*\\}\\}`, 'g');
const initialsOf = (name) => name.trim().split(/\s+/).filter(Boolean).map((p) => p[0]).filter((_, i, all) => i === 0 || i === all.length - 1).join('').toUpperCase();
/** Values-driven blocks. Each returns nothing when it has no data, so the token simply disappears. */
function tokenBlock(token, values) {
    if (token === 'candidateCard') {
        const name = values.candidateName?.trim();
        if (!name)
            return null;
        const chips = [values.interviewRound, values.interviewModeShort]
            .filter(Boolean)
            .map((label, i) => ({ tone: (i === 0 ? 'info' : 'neutral'), label }));
        return { type: 'person', initials: initialsOf(name) || '?', name, meta: values.candidateMeta ?? '', chips };
    }
    if (token === 'jobDescriptionCard') {
        const text = values.jobDescription?.trim();
        if (!text)
            return null;
        const meta = [values.jobTitle, values.client, values.reqId].filter(Boolean).join(' · ');
        return { type: 'document', label: 'Job description', text, meta };
    }
    if (token === 'panelNotes') {
        const note = values.panelNotes?.trim();
        if (!note)
            return null;
        return { type: 'callout', tone: 'warning', title: 'Note from the recruiter', html: linkify(note).replace(/\n/g, '<br/>') };
    }
    const items = (values.prepItems ?? '').split('\n').map((item) => item.trim()).filter(Boolean);
    return items.length ? { type: 'steps', title: 'Before your interview', items: items.map(linkify) } : null;
}
function textToBlocks(lines) {
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        if (lines[i].startsWith('- ')) {
            const rows = [];
            while (i < lines.length && lines[i].startsWith('- ')) {
                const raw = lines[i].replace(/^-\s+/, '');
                const at = raw.indexOf(' :');
                rows.push(at >= 0 ? [raw.slice(0, at).trim(), raw.slice(at + 2).trim()] : [raw, '']);
                i += 1;
            }
            const last = rows[rows.length - 1];
            const rest = [];
            while (i < lines.length && !lines[i].startsWith('- '))
                rest.push(lines[i++]);
            if (last && !last[1] && rest.length) {
                rows.pop();
                if (rows.length)
                    blocks.push({ type: 'details', rows });
                blocks.push({ type: 'document', label: last[0], text: rest.join('\n') });
            }
            else {
                blocks.push({ type: 'details', rows });
                if (rest.length)
                    blocks.push({ type: 'p', html: rest.map(linkify).join('<br/>') });
            }
            continue;
        }
        const text = [];
        while (i < lines.length && !lines[i].startsWith('- '))
            text.push(lines[i++]);
        blocks.push({ type: 'p', html: text.map(linkify).join('<br/>') });
    }
    return blocks;
}
export function workflowBodyBlocks(body, values) {
    const origin = env.clientOrigin.replace(/\/$/, '');
    // Buttons only ever link to http(s) addresses.
    const safeHref = (raw) => {
        try {
            const url = new URL(raw.trim());
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : '';
        }
        catch {
            return '';
        }
    };
    const hrefFor = (token) => {
        const spec = BUTTON_TOKENS[token];
        if (token === 'portalButton' || token === 'interviewKitButton')
            return safeHref(values.portalUrl || `${origin}/staffportal`);
        return safeHref(values[spec.valueKey] ?? '');
    };
    // Values (names, notes) cannot carry a button or block marker of their own.
    values = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value ?? '').replace(/\[\[|\]\]/g, '')]));
    // Keep button and block placeholders as markers until after the text is filled.
    // Block tokens always stand alone; buttons on one line stay together as a row.
    const marked = body
        // Bodies written before the card existed: a "Job description" line followed by the raw text.
        .replace(/(^|\n)[ \t]*Job description[ \t]*:?[ \t]*\n[ \t]*\{\{\s*jobDescription\s*\}\}/gi, '$1{{jobDescriptionCard}}')
        .replace(MARKER_PATTERN, '[[$1]]')
        .replace(new RegExp(`\\[\\[(${BLOCK_TOKENS.join('|')})\\]\\]`, 'g'), '\n\n[[$1]]\n\n');
    const text = fillTemplate(marked, values);
    const blocks = [];
    for (const chunk of text.split(/\n{2,}/).map((c) => c.trim()).filter(Boolean)) {
        const blockToken = /^\[\[(\w+)\]\]$/.exec(chunk)?.[1];
        if (blockToken && BLOCK_TOKENS.includes(blockToken)) {
            const block = tokenBlock(blockToken, values);
            if (block)
                blocks.push(block);
            continue;
        }
        const tokens = chunk.split(/\s+/);
        if (tokens.every((t) => /^\[\[\w+\]\]$/.test(t))) {
            const items = tokens
                .map((t) => t.slice(2, -2))
                .filter((name) => name in BUTTON_TOKENS && hrefFor(name))
                .map((name, index) => ({
                label: BUTTON_TOKENS[name].label,
                href: hrefFor(name),
                variant: index === 0 && name !== 'declineInviteButton' ? 'primary' : 'secondary',
            }));
            if (items.length)
                blocks.push({ type: 'actions', items });
            continue;
        }
        const greeting = /^(hello|hi|dear)\s+([^\n]+?),?$/i.exec(chunk);
        if (greeting) {
            blocks.push({ type: 'greeting', name: greeting[2].trim() });
            continue;
        }
        if (chunk.startsWith('Please note')) {
            blocks.push({ type: 'callout', tone: 'info', title: '', html: linkify(chunk).replace(/\n/g, '<br/>') });
            continue;
        }
        if (/^Note\s*:/.test(chunk)) {
            blocks.push({ type: 'callout', tone: 'neutral', title: 'Note', html: linkify(chunk.replace(/^Note\s*:\s*/, '')).replace(/\n/g, '<br/>') });
            continue;
        }
        blocks.push(...textToBlocks(chunk.split('\n').map((l) => l.trim()).filter(Boolean)));
    }
    return blocks;
}
/** Body-only HTML (no shell) — used inside Outlook calendar invites. */
export function renderWorkflowBodyHtml(body, values, audience = 'staff') {
    const style = { width: 680, panelRadius: 12, btnRadius: 10, details: 'panel', secondary: 'outline' };
    return renderBlocks(ACCENTS[audience], style, workflowBodyBlocks(body, values));
}
const initials = (name) => name.trim().split(/\s+/).filter(Boolean).map((p) => p[0]).filter((_, i, all) => i === 0 || i === all.length - 1).join('').toUpperCase();
function dateTile(dateLabel) {
    const match = /(\d{1,2})\s+([A-Za-z]{3})/.exec(dateLabel ?? '');
    return match ? { top: match[2].toUpperCase(), main: match[1] } : undefined;
}
function headerFor(key, values) {
    const req = [values.jobTitle, values.client].filter(Boolean).join(' · ') || undefined;
    const candidate = [values.candidateName, values.jobTitle].filter(Boolean).join(' · ') || undefined;
    switch (key) {
        case 'requirementRaised': return { eyebrow: 'Requirement', tile: { main: '+' }, subtitle: req };
        case 'requirementApproved': return { eyebrow: 'Requirement', tile: { main: '&#10003;' }, subtitle: req };
        case 'recruiterAssigned': return { eyebrow: 'Assigned to you', tile: { main: '&rarr;' }, subtitle: req };
        case 'recruiterAccepted': return { eyebrow: 'Requirement', tile: { main: '&#10003;' }, subtitle: req };
        case 'requirementUpdated': return { eyebrow: 'Requirement', tile: { main: '&#9998;' }, subtitle: req };
        case 'requirementStageChanged': return { eyebrow: 'Hiring stage', tile: { main: '&rarr;' }, subtitle: req };
        case 'candidateCreated': return { eyebrow: 'Candidate', tile: { top: 'NEW', main: initials(values.candidateName ?? '') || '+' }, subtitle: candidate };
        case 'interviewScheduledCandidate': return { eyebrow: 'Interview invitation', subtitle: [values.jobTitle, values.interviewRound].filter(Boolean).join(' · ') };
        case 'interviewScheduledPanel': return { eyebrow: 'Interview panel', tile: dateTile(values.interviewDate) ?? { main: '&#9679;' }, subtitle: candidate };
        case 'interviewCancelledCandidate': return { eyebrow: 'Interview cancelled', subtitle: [values.jobTitle, values.interviewRound].filter(Boolean).join(' · ') };
        case 'interviewCancelledPanel': return { eyebrow: 'Interview cancelled', tile: { main: '&#10005;' }, subtitle: candidate };
        case 'interviewRsvpAccepted': return { eyebrow: 'Interview RSVP', tile: { main: '&#10003;' }, subtitle: candidate };
        case 'interviewRsvpDeclined': return { eyebrow: 'Interview RSVP', tile: { main: '&#10005;' }, subtitle: candidate };
        case 'interviewFeedback': return { eyebrow: 'Interview feedback', tile: { top: 'RATING', main: esc(values.rating || '–') }, subtitle: candidate };
        case 'referralSubmitted': return { eyebrow: 'Employee referral', tile: { top: 'NEW', main: initials(values.candidateName ?? '') || '+' }, subtitle: candidate };
        case 'referralAssigned': return { eyebrow: 'Assigned to you', tile: { main: '&rarr;' }, subtitle: candidate };
        case 'referralRecruiterRejected': return { eyebrow: 'Employee referral', tile: { main: '&#10005;' }, subtitle: candidate };
        case 'referralReceived': return { eyebrow: 'Referral received', subtitle: candidate };
        case 'referralRejected':
        case 'referralClosed': return { eyebrow: 'Referral update', subtitle: candidate };
        case 'referralJoined': return { eyebrow: 'Referral joined', subtitle: candidate };
        case 'profileRequested': return { eyebrow: 'Profile request', tile: { main: '&rarr;' }, subtitle: values.candidateName };
        case 'profileRequestApproved': return { eyebrow: 'Profile request', tile: { main: '&#10003;' }, subtitle: values.candidateName };
        case 'profileRequestRejected': return { eyebrow: 'Profile request', tile: { main: '&#10005;' }, subtitle: values.candidateName };
        default: return { eyebrow: 'Workflow', subtitle: req };
    }
}
/** Emails addressed to the referring employee use the referral Portal layout. */
const REFERRER_KEYS = new Set(['referralReceived', 'referralRejected', 'referralClosed', 'referralJoined']);
/** Emails addressed to the candidate use the candidate Portal layout, with these titles. */
const CANDIDATE_TITLES = {
    interviewScheduledCandidate: 'You’re invited to interview',
    interviewCancelledCandidate: 'Your interview has been cancelled',
};
const REFERRER_TITLES = {
    referralReceived: 'Thanks for your referral',
    referralRejected: 'Your referral was reviewed',
    referralClosed: 'Your referral has closed',
    referralJoined: 'Your referral has joined!',
};
/**
 * Full workflow email in the shared design. The candidate's interview invitation uses the candidate
 * Portal layout, mails to the referring employee the referral Portal layout, everything else staff Tonal.
 */
export function renderWorkflowEmail(key, title, body, values) {
    const header = headerFor(key, values);
    const candidate = CANDIDATE_TITLES[key] !== undefined;
    const referrer = REFERRER_KEYS.has(key);
    return renderEmail({
        audience: candidate ? 'candidate' : referrer ? 'referral' : 'staff',
        eyebrow: header.eyebrow,
        title: candidate ? CANDIDATE_TITLES[key] : referrer ? REFERRER_TITLES[key] : title,
        subtitle: header.subtitle,
        tile: header.tile,
        blocks: workflowBodyBlocks(body, values),
    });
}
