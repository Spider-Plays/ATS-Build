/**
 * Company (staff) email domains that may not be used for candidate portal accounts.
 * Staff sign in through the team login (Microsoft SSO), never as candidates.
 */
export const BLOCKED_CANDIDATE_EMAIL_DOMAINS = ['igsglobal.co', 'igsglobal.com'];
export const BLOCKED_CANDIDATE_EMAIL_MESSAGE = 'Company email addresses cannot be used for the candidate portal. Use a personal email address.';
/** True when the address is on a blocked domain or one of its subdomains. */
export function isBlockedCandidateEmail(email) {
    const domain = (email.split('@').pop() ?? '').trim().toLowerCase().replace(/\.$/, '');
    return BLOCKED_CANDIDATE_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}
