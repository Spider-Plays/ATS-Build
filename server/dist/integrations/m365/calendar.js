import { m365Config } from './config.js';
import { getGraphAccessToken, isM365EmailConfigured } from './client.js';
export function calendarOrganizerEmail() {
    return (process.env.M365_CALENDAR_ORGANIZER_EMAIL?.trim() ||
        m365Config.senderEmail);
}
export function isM365CalendarEnabled() {
    if (!isM365EmailConfigured())
        return false;
    const flag = process.env.M365_CALENDAR_ENABLED?.trim().toLowerCase();
    if (flag === 'false' || flag === '0')
        return false;
    return true;
}
export function shouldAutoCreateTeamsMeeting() {
    const flag = process.env.M365_AUTO_TEAMS_MEETING?.trim().toLowerCase();
    if (flag === 'false' || flag === '0')
        return false;
    return true;
}
function calendarTimeZone() {
    return process.env.M365_CALENDAR_TIMEZONE?.trim() || 'UTC';
}
function toGraphDateTime(date, tz = calendarTimeZone()) {
    const zone = tz === 'India Standard Time' ? 'Asia/Kolkata' : tz;
    if (zone === 'UTC') {
        return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: zone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        }).formatToParts(date);
        const get = (type) => parts.find((p) => p.type === type)?.value ?? '00';
        return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
    }
    catch {
        return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
}
async function graphRequest(path, init) {
    const token = await getGraphAccessToken();
    const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
        ...init,
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            ...(init.headers ?? {}),
        },
    });
    const text = await response.text();
    if (!response.ok) {
        return { ok: false, status: response.status, text };
    }
    const json = text ? JSON.parse(text) : {};
    return { ok: true, json };
}
function buildEventPayload(input) {
    const tz = 'India Standard Time';
    return {
        subject: input.subject,
        body: {
            contentType: 'HTML',
            content: input.bodyHtml,
        },
        start: { dateTime: toGraphDateTime(input.start, tz), timeZone: tz },
        end: { dateTime: toGraphDateTime(input.end, tz), timeZone: tz },
        location: { displayName: input.location?.trim() || 'Microsoft Teams Meeting' },
        hideAttendees: true,
        showAs: 'busy',
        responseRequested: true,
        attendees: input.attendees.map((a) => ({
            emailAddress: { address: a.email, name: a.name },
            type: 'required',
        })),
        ...(input.createTeamsMeeting ? { isOnlineMeeting: true, onlineMeetingProvider: 'teamsForBusiness' } : {}),
    };
}
/**
 * Graph onlineMeeting fields for the scheduler's choices, matching Teams "Meeting options":
 * - "Record and transcribe automatically" → recordAutomatically, with recording and
 *   transcription allowed so Teams starts both when the meeting begins.
 * - "Who can present: Everyone" → allowedPresenters 'everyone'. Unticked keeps presenting to
 *   people in the organization, so the candidate cannot share their screen unless allowed.
 */
function teamsMeetingOptionFields(options) {
    return {
        recordAutomatically: options.recordAutomatically,
        ...(options.recordAutomatically ? { allowRecording: true, allowTranscription: true } : {}),
        allowedPresenters: options.allowEveryoneToPresent ? 'everyone' : 'organization',
    };
}
export function isTeamsJoinUrl(url) {
    return !!url && /teams\.(microsoft|live)\.com/i.test(url);
}
export async function createTeamsOnlineMeeting(input) {
    if (!isM365CalendarEnabled())
        return { ok: false, message: 'Calendar is not configured' };
    const organizer = input.organizer || calendarOrganizerEmail();
    const result = await graphRequest(`/users/${encodeURIComponent(organizer)}/onlineMeetings`, {
        method: 'POST',
        body: JSON.stringify({
            subject: input.subject,
            startDateTime: input.start.toISOString(),
            endDateTime: input.end.toISOString(),
            lobbyBypassSettings: { scope: 'everyone' },
            ...(input.options ? teamsMeetingOptionFields(input.options) : {}),
        }),
    });
    if (!result.ok) {
        return { ok: false, message: `Graph online meeting failed (${result.status}): ${result.text.slice(0, 320)}` };
    }
    const joinUrl = result.json.joinWebUrl;
    if (!joinUrl)
        return { ok: false, message: 'Graph online meeting returned no joinWebUrl' };
    return { ok: true, joinUrl };
}
/**
 * Applies recording / presenter options to an existing Teams meeting (e.g. one hosted by a calendar
 * event, where Graph gives no way to set them at creation). The meeting is found by its join link
 * in each candidate organizer's mailbox. Needs the same Teams application access policy as
 * standalone onlineMeetings; tenant meeting policies (recording allowed) still apply on top.
 */
export async function applyTeamsMeetingOptions(joinUrl, organizers, options) {
    if (!isM365CalendarEnabled())
        return { ok: false, message: 'Calendar is not configured' };
    const filter = encodeURIComponent(`JoinWebUrl eq '${joinUrl.replace(/'/g, "''")}'`);
    const errors = [];
    for (const organizer of [...new Set(organizers.filter(Boolean))]) {
        const base = `/users/${encodeURIComponent(organizer)}/onlineMeetings`;
        const found = await graphRequest(`${base}?$filter=${filter}`, { method: 'GET' });
        if (!found.ok) {
            errors.push(`${organizer}: find failed (${found.status}) ${found.text.slice(0, 200)}`);
            continue;
        }
        const meetingId = found.json.value?.[0]?.id;
        if (!meetingId) {
            errors.push(`${organizer}: meeting not found`);
            continue;
        }
        const patched = await graphRequest(`${base}/${encodeURIComponent(meetingId)}`, {
            method: 'PATCH',
            body: JSON.stringify(teamsMeetingOptionFields(options)),
        });
        if (patched.ok)
            return { ok: true };
        errors.push(`${organizer}: update failed (${patched.status}) ${patched.text.slice(0, 200)}`);
    }
    return { ok: false, message: `Teams meeting options not applied — ${errors.join('; ')}` };
}
export async function createM365InterviewEvent(input, organizer = calendarOrganizerEmail()) {
    if (!isM365CalendarEnabled())
        return { ok: false, reason: 'not_configured' };
    const result = await graphRequest(`/users/${encodeURIComponent(organizer)}/events`, {
        method: 'POST',
        body: JSON.stringify(buildEventPayload(input)),
    });
    if (!result.ok) {
        return {
            ok: false,
            reason: 'error',
            message: `Graph create event failed (${result.status}): ${result.text.slice(0, 320)}`,
        };
    }
    const payload = result.json;
    if (!payload.id) {
        return { ok: false, reason: 'error', message: 'Graph create event returned no event id' };
    }
    return {
        ok: true,
        eventId: payload.id,
        meetingLink: payload.onlineMeeting?.joinUrl ?? input.meetingLink,
    };
}
export async function updateM365InterviewEvent(eventId, input, organizer = calendarOrganizerEmail()) {
    if (!isM365CalendarEnabled())
        return { ok: false, reason: 'not_configured' };
    const result = await graphRequest(`/users/${encodeURIComponent(organizer)}/events/${encodeURIComponent(eventId)}`, {
        method: 'PATCH',
        body: JSON.stringify(buildEventPayload(input)),
    });
    if (!result.ok) {
        return {
            ok: false,
            reason: 'error',
            message: `Graph update event failed (${result.status}): ${result.text.slice(0, 320)}`,
        };
    }
    const payload = result.json;
    return {
        ok: true,
        eventId: payload.id ?? eventId,
        meetingLink: payload.onlineMeeting?.joinUrl ?? input.meetingLink,
    };
}
/**
 * Attaches inline images (the email logo) to an event so `cid:` references in its body render.
 * Attachments already on the event (matched by content id) are not added twice. Done before
 * attendees are added, so it never causes an extra update email.
 */
export async function addM365EventInlineImages(eventId, images, organizer = calendarOrganizerEmail()) {
    if (!isM365CalendarEnabled())
        return { ok: false, message: 'Calendar is not configured' };
    if (images.length === 0)
        return { ok: true };
    const base = `/users/${encodeURIComponent(organizer)}/events/${encodeURIComponent(eventId)}/attachments`;
    const existing = await graphRequest(`${base}?$select=id,name`, { method: 'GET' });
    if (!existing.ok)
        return { ok: false, message: `Graph list attachments failed (${existing.status}): ${existing.text.slice(0, 320)}` };
    const names = new Set((existing.json.value ?? []).map((a) => a.name));
    for (const image of images) {
        if (names.has(image.filename))
            continue;
        const result = await graphRequest(base, {
            method: 'POST',
            body: JSON.stringify({
                '@odata.type': '#microsoft.graph.fileAttachment',
                name: image.filename,
                contentType: image.contentType,
                contentBytes: image.content.toString('base64'),
                contentId: image.cid,
                isInline: true,
            }),
        });
        if (!result.ok)
            return { ok: false, message: `Graph add attachment failed (${result.status}): ${result.text.slice(0, 320)}` };
    }
    return { ok: true };
}
export async function cancelM365InterviewEvent(eventId, organizer = calendarOrganizerEmail()) {
    if (!isM365CalendarEnabled())
        return { ok: false, reason: 'not_configured' };
    const result = await graphRequest(`/users/${encodeURIComponent(organizer)}/events/${encodeURIComponent(eventId)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
            // Plain text only (Graph limitation); the designed cancellation email follows separately.
            comment: 'This interview has been cancelled and removed from your calendar.',
        }),
    });
    if (!result.ok) {
        return {
            ok: false,
            reason: 'error',
            message: `Graph cancel event failed (${result.status}): ${result.text.slice(0, 320)}`,
        };
    }
    return { ok: true, eventId };
}
export async function deletePrivateBusyHold(mailbox, eventId) {
    if (!isM365CalendarEnabled())
        return;
    await graphRequest(`/users/${encodeURIComponent(mailbox)}/events/${encodeURIComponent(eventId)}`, {
        method: 'DELETE',
    });
}
