/**
 * Email masking for data that is shown back to staff but was never meant to carry contact details,
 * such as audit-log details. "karthik.vc@igsglobal.co" -> "k***@igsglobal.co".
 */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export function maskEmail(email) {
    const at = email.indexOf('@');
    if (at < 1)
        return '***';
    return `${email[0]}***${email.slice(at)}`;
}
/** Replaces every email address inside a string. */
export function maskEmailsInText(value) {
    return value.replace(EMAIL_RE, (m) => maskEmail(m));
}
/** Deep copy of a JSON value with every email address inside its strings masked. */
export function redactEmails(value) {
    if (typeof value === 'string')
        return maskEmailsInText(value);
    if (Array.isArray(value))
        return value.map((v) => redactEmails(v));
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value))
            out[k] = redactEmails(v);
        return out;
    }
    return value;
}
