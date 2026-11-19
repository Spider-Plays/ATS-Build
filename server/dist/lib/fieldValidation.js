import { z } from 'zod';
/**
 * Server copy of the input rules in `src/lib/fieldValidation.ts`. The browser blocks bad input while
 * typing; these checks make sure a request that skips the browser is rejected with a 400 as well.
 * Keep the two files in step when a rule changes.
 */
export const PERSON_NAME_MAX = 50;
export const SHORT_NAME_MAX = 25;
export const COMPANY_NAME_MAX = 25;
export const CTC_MAX = 1_00_00_000;
export const EXPERIENCE_YEARS_MAX = 30;
export const EXPERIENCE_MONTHS_MAX = 11;
export const EMPLOYEES_MAX = 10_00_000;
export const OPENINGS_MAX = 999;
export const EMAIL_MAX = 254;
export const LETTERS_RE = /^[A-Za-z]+(?: [A-Za-z]+)*$/;
export const ALPHANUMERIC_RE = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/;
export const PHONE_RE = /^[6-9]\d{9}$/;
export const EMAIL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;
export const LINKEDIN_RE = /^https:\/\/www\.linkedin\.com\/[A-Za-z0-9\-_/%.?=&]+$/;
export const EXPERIENCE_RE = /^(\d{1,2}) Years (\d{1,2}) Months$/;
export const WEBSITE_RE = /^https?:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(\/[A-Za-z0-9\-_/%.?=&#]*)?$/;
export const SERVING_NOTICE = 'Serving notice period';
export const NOTICE_PERIOD_VALUES = ['Immediate Joiner', '15 Days', '30 Days', '45 Days', '60 Days'];
export const ctcAmount = (v) => {
    const d = (v ?? '').replace(/,/g, '').trim();
    return /^\d+$/.test(d) ? Number(d) : NaN;
};
export function isValidExperience(v) {
    const m = (v ?? '').trim().match(EXPERIENCE_RE);
    return !!m && Number(m[1]) <= EXPERIENCE_YEARS_MAX && Number(m[2]) <= EXPERIENCE_MONTHS_MAX;
}
export function isValidNoticePeriod(v) {
    const s = (v ?? '').trim();
    if (NOTICE_PERIOD_VALUES.some((o) => o.toLowerCase() === s.toLowerCase()))
        return true;
    return new RegExp(`^${SERVING_NOTICE} \\(LWD: \\d{4}-\\d{2}-\\d{2}\\)$`).test(s);
}
export const isValidEmail = (v) => v.length <= EMAIL_MAX && EMAIL_RE.test(v) && !v.includes('..');
// ---- Zod field schemas ----
export const zPersonName = (label, max = PERSON_NAME_MAX) => z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} can be at most ${max} characters`)
    .regex(LETTERS_RE, `${label} can contain letters only`);
export const zOrgName = (label, max = COMPANY_NAME_MAX) => z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} can be at most ${max} characters`)
    .regex(ALPHANUMERIC_RE, `${label} can contain letters and numbers only`);
export const zEmail = (label = 'Email') => z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine(isValidEmail, `${label} is not a valid email address`);
export const zPhone = (label = 'Phone number') => z.string().trim().regex(PHONE_RE, `${label} must be a valid 10-digit mobile number`);
export const zCtc = (label) => z
    .string()
    .trim()
    .refine((v) => /^[\d,]+$/.test(v), `${label} can contain numbers only`)
    .refine((v) => ctcAmount(v) >= 1 && ctcAmount(v) <= CTC_MAX, `${label} must be between 1 and 1,00,00,000`);
export const zExperience = () => z.string().trim().refine(isValidExperience, `Total experience must be up to ${EXPERIENCE_YEARS_MAX} years and ${EXPERIENCE_MONTHS_MAX} months`);
export const zNoticePeriod = () => z.string().trim().refine(isValidNoticePeriod, 'Notice period must be one of the listed options');
/** Optional LinkedIn URL; '' and undefined are allowed, and '' is normalised to undefined. */
export const zLinkedinOptional = () => z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => !v || LINKEDIN_RE.test(v), 'LinkedIn URL must start with https://www.linkedin.com/')
    .transform((v) => (v ? v : undefined));
export const zYearOfIncorporation = () => z
    .string()
    .trim()
    .refine((v) => /^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= new Date().getFullYear(), `Year of incorporation must be between 1900 and ${new Date().getFullYear()}`);
export const zEmployeeCount = () => z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= EMPLOYEES_MAX, 'Total employees must be between 1 and 10,00,000');
export const zWebsite = () => z.string().trim().refine((v) => WEBSITE_RE.test(v), 'Website must be a valid http(s) URL');
/** Runs a rule against one value; returns the first error message or null. */
export function fieldError(schema, value) {
    const r = schema.safeParse(value);
    return r.success ? null : (r.error.issues[0]?.message ?? 'Invalid value');
}
/**
 * Validates the candidate fields present on a staff create/update body. On update, pass the stored
 * row so unchanged legacy values (e.g. "24 LPA") don't block saving other fields.
 * Returns the first error message, or null.
 */
export function candidateBodyError(body, existing) {
    const rules = [
        ['name', zPersonName('Name', PERSON_NAME_MAX * 2 + 1)],
        ['email', zEmail()],
        ['phone', zPhone()],
        ['totalExperience', zExperience()],
        ['currentCompany', zOrgName('Current company')],
        ['currentCTC', zCtc('Current CTC')],
        ['expectedCTC', zCtc('Expected CTC')],
        ['noticePeriod', zNoticePeriod()],
        ['linkedIn', zLinkedinOptional()],
    ];
    for (const [key, schema] of rules) {
        const raw = body[key];
        if (raw === undefined || raw === null)
            continue;
        const value = String(raw).trim();
        if (!value)
            continue;
        if (existing && value === String(existing[key] ?? '').trim())
            continue;
        const msg = fieldError(schema, value);
        if (msg)
            return msg;
    }
    return null;
}
// =====================================================================================
// Round 2: titles, company names, codes, long text, and other numeric caps.
// =====================================================================================
export const TEXT_MAX = {
    reason: 500,
    comment: 1000,
    long: 2000,
    address: 300,
    document: 5000,
    short: 200,
    location: 200,
    search: 100,
};
export const TITLE_MAX = 100;
export const LEGAL_NAME_MAX = 100;
export const DESIGNATION_MAX = 50;
export const STAGE_LABEL_MAX = 60;
export const REQ_EXPERIENCE_MAX = 30;
export const TEAM_SIZE_MAX = 10_000;
export const TITLE_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9 .\-/+#()]+$/;
export const LEGAL_NAME_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9 .&-]+$/;
export const DESIGNATION_RE = /^(?=.*[A-Za-z])[A-Za-z .&-]+$/;
export const PROJECT_NAME_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9 .\-&/]+$/;
export const STAGE_LABEL_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9 \-/]+$/;
export const INDUSTRY_RE = /^(?=.*[A-Za-z])[A-Za-z &-]+$/;
export const VENDOR_CODE_RE = /^[A-Z0-9]{1,10}$/;
export const HTTPS_URL_RE = /^https:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:\d+)?(\/[^\s<>"'`]*)?$/;
const pattern = (label, re, min, max, allowed) => z
    .string()
    .trim()
    .min(min, min <= 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
    .max(max, `${label} can be at most ${max} characters`)
    .regex(re, `${label} can contain ${allowed} only`);
export const zTitle = (label, min = 1, max = TITLE_MAX) => pattern(label, TITLE_RE, min, max, 'letters, numbers, spaces and . - / + # ( )');
export const zLegalName = (label, max = LEGAL_NAME_MAX) => pattern(label, LEGAL_NAME_RE, 1, max, 'letters, numbers, spaces and . & -');
export const zDesignation = (label = 'Designation') => pattern(label, DESIGNATION_RE, 2, DESIGNATION_MAX, 'letters, spaces and . - &');
export const zProjectName = () => pattern('Project name', PROJECT_NAME_RE, 1, TITLE_MAX, 'letters, numbers, spaces and . - & /');
export const zStageLabel = (label) => pattern(label, STAGE_LABEL_RE, 1, STAGE_LABEL_MAX, 'letters, numbers, spaces and - /');
export const zIndustry = () => pattern('Industry', INDUSTRY_RE, 1, 50, 'letters, spaces and & -');
export const zVendorCode = () => z.string().trim().regex(VENDOR_CODE_RE, 'Vendor code can contain capital letters and numbers only (max 10)');
export const zHttpsUrl = (label = 'Link') => z.string().trim().refine((v) => v === '' || HTTPS_URL_RE.test(v), `${label} must start with https://`);
export const zTeamSize = () => z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= TEAM_SIZE_MAX, 'Average team size must be between 1 and 10,000');
export const zReferenceContact = () => z
    .string()
    .trim()
    .refine((v) => v === '' || PHONE_RE.test(v) || isValidEmail(v), 'Reference contact must be a 10-digit mobile number or an email');
/** Text length check: returns an error when the value is longer than `max` (or shorter than `min`). */
export function textError(label, value, max, min = 0) {
    if (value === undefined || value === null)
        return null;
    const s = String(value);
    if (s.length > max)
        return `${label} can be at most ${max.toLocaleString('en-IN')} characters`;
    if (min > 0 && s.trim().length < min)
        return `${label} must be at least ${min} characters`;
    return null;
}
/** Whole-number range check for numeric body fields. */
export function rangeError(label, value, min, max) {
    if (value === undefined || value === null || value === '')
        return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) {
        return `${label} must be a whole number between ${min.toLocaleString('en-IN')} and ${max.toLocaleString('en-IN')}`;
    }
    return null;
}
/**
 * Requirement / business requirement body checks. On update pass the stored row: text values
 * that haven't changed are skipped so older records can still be saved.
 */
export function requirementBodyError(body, existing) {
    const changed = (key) => body[key] !== undefined && body[key] !== null && body[key] !== '' &&
        (!existing || String(body[key]).trim() !== String(existing[key] ?? '').trim());
    const checks = [
        () => (changed('title') ? fieldError(zTitle('Job title', 3), body.title) : null),
        () => (changed('projectName') ? fieldError(zProjectName(), body.projectName) : null),
        () => changed('replacementEmployeeName')
            ? fieldError(zPersonName('Employee name'), body.replacementEmployeeName)
            : null,
        () => (changed('jobDescription') ? textError('Job description', body.jobDescription, TEXT_MAX.document, 20) : null),
        () => (changed('openings') ? rangeError('Openings', body.openings, 1, OPENINGS_MAX) : null),
        () => (changed('experienceMinYears') ? rangeError('Minimum experience', body.experienceMinYears, 0, REQ_EXPERIENCE_MAX) : null),
        () => (changed('experienceMaxYears') ? rangeError('Maximum experience', body.experienceMaxYears, 0, REQ_EXPERIENCE_MAX) : null),
        () => {
            if (!changed('salaryBand'))
                return null;
            const n = ctcAmount(String(body.salaryBand).replace(/₹|\s/g, ''));
            return Number.isFinite(n) && n >= 1 && n <= CTC_MAX ? null : 'Salary / CTC must be a whole number from 1 to 1,00,00,000';
        },
    ];
    for (const check of checks) {
        const msg = check();
        if (msg)
            return msg;
    }
    return null;
}
/** Offer letter fields; only keys present in `meta` are checked. Returns the first error or null. */
export function offerLetterError(meta) {
    if (!meta || typeof meta !== 'object')
        return null;
    const m = meta;
    const has = (k) => m[k] !== undefined && m[k] !== null;
    if (has('positionTitle')) {
        const msg = fieldError(zTitle('Position title'), m.positionTitle);
        if (msg)
            return msg;
    }
    if (has('clientCompanyName')) {
        const msg = fieldError(zLegalName('Client company'), m.clientCompanyName);
        if (msg)
            return msg;
    }
    for (const [k, label] of [['candidateAddress', 'Candidate location'], ['clientSiteAddress', 'Requirement location']]) {
        if (has(k)) {
            const msg = textError(label, m[k], TEXT_MAX.address, 5);
            if (msg)
                return msg;
        }
    }
    if (has('reportingTime') && m.reportingTime !== '' && !/^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/.test(String(m.reportingTime))) {
        return 'Reporting time must look like 9:30 AM';
    }
    return null;
}
