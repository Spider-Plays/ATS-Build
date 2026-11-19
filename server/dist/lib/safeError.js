import { env } from '../config/env.js';
export function clientErrorMessage(err, devFallback = 'Internal server error') {
    if (env.isProduction)
        return 'Internal server error';
    if (err instanceof Error && err.message)
        return err.message;
    return devFallback;
}
/**
 * Errors whose message is internal detail rather than something written for a user: database
 * client errors (they name tables, columns and server file paths), operating-system and file
 * errors (paths, hosts) and programming bugs.
 */
export function isInternalError(err) {
    if (!(err instanceof Error))
        return true;
    if (err instanceof TypeError ||
        err instanceof ReferenceError ||
        err instanceof SyntaxError ||
        err instanceof RangeError) {
        return true;
    }
    if (err.name.startsWith('PrismaClient'))
        return true;
    const sys = err;
    return typeof sys.errno === 'number' || typeof sys.syscall === 'string';
}
/**
 * For a route's catch block around business rules: returns the rule's own message for the
 * client, and rethrows anything internal so the central error handler logs it and answers
 * with a generic 500 instead of leaking its text.
 */
export function messageOrRethrow(err, fallback) {
    if (isInternalError(err))
        throw err;
    return err.message || fallback;
}
/**
 * What to write to the server log for an unexpected error. Prisma validation errors print the
 * query's arguments (candidate names, emails, phone numbers) into their message, so in
 * production a Prisma error is reduced to its class, code, metadata and final reason line.
 */
export function errorForLog(err) {
    if (!env.isProduction || !(err instanceof Error) || !err.name.startsWith('PrismaClient'))
        return err;
    const prismaErr = err;
    const reason = err.message.trim().split('\n').filter((line) => line.trim()).pop() ?? '';
    return {
        name: err.name,
        code: prismaErr.code,
        meta: prismaErr.meta,
        reason: reason.slice(0, 300),
    };
}
export function emailDeliveryErrorMessage(detail) {
    if (env.isProduction)
        return 'Email delivery failed';
    const cleaned = detail?.trim();
    if (!cleaned)
        return 'Email delivery failed';
    if (/api key is invalid/i.test(cleaned)) {
        return ('Email delivery failed: RESEND_API_KEY is invalid. ' +
            'Update RESEND_API_KEY or set M365_* in the root .env, then restart the API.');
    }
    return `Email delivery failed: ${cleaned}`;
}
export const EMAIL_NOT_CONFIGURED_WARNING = 'Email is not configured. Set Microsoft 365 (M365_*) or RESEND_API_KEY in the root .env, then restart the API.';
export const EMAIL_NOT_CONFIGURED_DEV_HINT = 'The set-password link was logged to the API server console (dev only).';
export const EMAIL_TEMP_PASSWORD_DEV_HINT = 'Temporary password was logged to the API server console (dev only).';
