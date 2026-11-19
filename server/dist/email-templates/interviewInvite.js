import { brandLockupHtml, inlineBrandImagesAsDataUris } from './assets.js';
import { renderBlocks } from './blocks.js';
import { ifMso } from './outlook.js';
import { workflowBodyBlocks } from './workflow.js';
import { ACCENTS, C, FONT, TABLE, escapeHtml as esc } from './tokens.js';
const WIDTH = 720;
/** "Before your interview" checklist for the candidate invite. */
export function interviewPrepItems(online, teams) {
    if (!online) {
        return [
            'Arrive 15 minutes early and check in at reception.',
            'Carry a government photo ID and a printed copy of your resume.',
            'Call your recruiter if you need help finding the venue.',
        ];
    }
    return [
        teams
            ? 'Install or update Microsoft Teams, then test your camera and microphone.'
            : 'Open the meeting link once beforehand to test your camera and microphone.',
        'Join from a quiet, well-lit place with a stable internet connection.',
        'Join 5 minutes early and keep your resume and a photo ID handy.',
    ];
}
function header(role, values, logo) {
    const a = ACCENTS[role === 'candidate' ? 'candidate' : 'staff'];
    const bg = role === 'candidate' ? a.heroFrom : a.primary;
    const eyebrow = role === 'candidate' ? 'Interview invitation' : 'Interview panel';
    const title = role === 'candidate'
        ? `${values.interviewRound || 'Interview'} — ${values.jobTitle || 'Open role'}`
        : `${values.candidateName || 'Candidate'} · ${values.interviewRound || 'Interview'}`;
    const when = [values.interviewDate, values.interviewTimeRange].filter(Boolean).join(' · ');
    // Same arrangement as every email header: brand on the left, title block on the right. The
    // brand is the pre-rendered Stitch ATS | IGS logo, attached to the event as an inline image;
    // the text wordmark is only a fallback for events whose image could not be attached.
    const brand = logo ? brandLockupHtml(a, { onDark: true }) : `<div style="font-size:17px;line-height:1.2;font-weight:800;color:#FFFFFF;"><font color="#FFFFFF">Stitch</font> <span style="font-size:12px;font-weight:700;color:${a.soft};"><font color="${a.soft}">ATS</font></span></div>
<div style="margin-top:3px;font-size:12px;line-height:1.3;font-weight:700;letter-spacing:0.08em;color:${a.soft};"><font color="${a.soft}">IGS</font></div>`;
    return `<table ${TABLE} width="100%" bgcolor="${bg}" style="background-color:${bg};border-radius:12px;">
<tr>
<td valign="middle" width="236" style="width:236px;padding:18px 0 20px 24px;font-family:${FONT};">${brand}</td>
<td valign="middle" align="right" style="text-align:right;padding:18px 24px 20px 12px;font-family:${FONT};">
<div style="font-size:11px;line-height:1.4;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:${a.soft};"><font color="${a.soft}">${esc(eyebrow)}</font></div>
<div style="margin-top:6px;font-size:20px;line-height:1.3;font-weight:800;color:#FFFFFF;"><font color="#FFFFFF">${esc(title)}</font></div>
${when ? `<div style="margin-top:4px;font-size:14px;line-height:1.45;color:${a.soft};"><font color="${a.soft}">${esc(when)}</font></div>` : ''}
</td>
</tr></table>`;
}
/** HTML for the body of one calendar event. */
export function renderInterviewInviteBody(role, body, values, options = {}) {
    const a = ACCENTS[role === 'candidate' ? 'candidate' : 'staff'];
    const style = { width: WIDTH - 8, panelRadius: 12, btnRadius: 10, details: 'panel', secondary: 'outline' };
    // Centred in the reading pane: fluid up to WIDTH everywhere, and a fixed centred table in
    // classic Outlook, which ignores max-width and auto margins.
    return `<table ${TABLE} width="100%" style="width:100%;"><tr><td align="center" style="text-align:center;">
${ifMso(`<table ${TABLE} width="${WIDTH}" align="center" style="width:${WIDTH}px;"><tr><td>`)}
<table ${TABLE} width="100%" align="center" bgcolor="#FFFFFF" style="width:100%;max-width:${WIDTH}px;margin:0 auto;background-color:#FFFFFF;font-family:${FONT};text-align:left;">
<tr><td>${header(role, values, options.logo ?? true)}</td></tr>
<tr><td style="padding:22px 4px 8px;color:${C.onSurface};text-align:left;">${renderBlocks(a, style, workflowBodyBlocks(body, values))}</td></tr>
</table>
${ifMso('</td></tr></table>')}
</td></tr></table>`;
}
/** Stand-alone page around an invite body, for in-app and admin previews. */
export function interviewInvitePreviewDocument(rawBodyHtml) {
    const bodyHtml = inlineBrandImagesAsDataUris(rawBodyHtml);
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&amp;display=swap" rel="stylesheet"/>
<style>body{margin:0;padding:20px 16px;background:${C.surfaceLow};}a{text-decoration:none;}</style></head>
<body><table ${TABLE} width="100%"><tr><td align="center"><div style="max-width:${WIDTH}px;margin:0 auto;background:#FFFFFF;border:1px solid ${C.hairline};border-radius:16px;padding:16px;text-align:left;">${bodyHtml}</div></td></tr></table></body></html>`;
}
