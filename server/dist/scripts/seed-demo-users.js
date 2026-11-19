/**
 * Upsert one demo login per role (demo.<role>@ats.igsglobal.co).
 * Removed again by `npm run db:clear-demo`.
 *
 *   $env:DEMO_PASSWORD='...'   # optional; defaults to DEFAULT_PASSWORD below
 *   npm run db:seed-demo-users
 */
import '../config/loadEnv.js';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma.js';
import { BCRYPT_ROUNDS, passwordPolicyError } from '../lib/passwordPolicy.js';
import { encryptSecret, generateTotpSecret, mfaRequiredForRole } from '../lib/mfa.js';
import { refuseProductionUnlessForced } from './reset/safety.js';
const DEFAULT_PASSWORD = 'Harbor#Kite2026';
const DEMO_VENDOR_CODE = 'DEMO-VENDOR';
const ROLES = [
    { role: 'ADMIN', name: 'Demo Admin', department: 'Operations' },
    { role: 'DEVELOPER', name: 'Demo Developer', department: 'Engineering' },
    { role: 'HR_HEAD', name: 'Demo HR Head', department: 'Human Resources' },
    { role: 'FINANCE_HEAD', name: 'Demo Finance Head', department: 'Finance' },
    { role: 'TA_MANAGER', name: 'Demo TA Manager', department: 'Talent Acquisition' },
    { role: 'HUMAN_RESOURCE', name: 'Demo Human Resource', department: 'Human Resources' },
    { role: 'RECRUITER', name: 'Demo Recruiter', department: 'Talent Acquisition' },
    { role: 'HIRING_MANAGER', name: 'Demo Hiring Manager', department: 'Engineering' },
    { role: 'ACCOUNT_MANAGER', name: 'Demo Account Manager', department: 'Sales' },
    { role: 'INTERVIEWER', name: 'Demo Interviewer', department: 'Engineering' },
    { role: 'EMPLOYEE', name: 'Demo Employee', department: 'Engineering' },
    { role: 'VENDOR', name: 'Demo Vendor', department: 'External' },
    { role: 'CANDIDATE', name: 'Demo Candidate', department: 'External' },
];
async function main() {
    refuseProductionUnlessForced(process.argv.slice(2), 'seeding demo users');
    const password = process.env.DEMO_PASSWORD || DEFAULT_PASSWORD;
    const policyError = passwordPolicyError(password);
    if (policyError) {
        console.error(`DEMO_PASSWORD rejected: ${policyError}`);
        process.exit(1);
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const vendor = await prisma.vendor.upsert({
        where: { code: DEMO_VENDOR_CODE },
        update: {},
        create: {
            name: 'Demo Staffing Partner',
            code: DEMO_VENDOR_CODE,
            email: 'demo.vendor@ats.igsglobal.co',
            contactName: 'Demo Vendor',
        },
    });
    for (const { role, name, department } of ROLES) {
        const email = `demo.${role.toLowerCase().replace(/_/g, '-')}@ats.igsglobal.co`;
        // Pre-enrol MFA so sign-in goes straight to the code prompt; with DEMO_MFA_CODE set the
        // API accepts that static code for these accounts (the random secret is never shown).
        const mfa = mfaRequiredForRole(role)
            ? {
                mfaEnabled: true,
                mfaSecretEnc: encryptSecret(generateTotpSecret()),
                mfaPendingSecretEnc: null,
                mfaEnrolledAt: new Date(),
                mfaLastStep: null,
                mfaFailedAttempts: 0,
            }
            : {};
        const fields = {
            ...mfa,
            name,
            role,
            department,
            passwordHash,
            status: 'ACTIVE',
            authProvider: 'local',
            mustChangePassword: false,
            mustCompleteProfile: false,
            failedLoginAttempts: 0,
            lockedAt: null,
            emailVerifiedAt: new Date(),
            vendorId: role === 'VENDOR' ? vendor.id : null,
        };
        await prisma.user.upsert({
            where: { email },
            update: fields,
            create: { email, permissions: '[]', themePreference: 'light', ...fields },
        });
        console.log(`${role.padEnd(16)} ${email}`);
    }
    console.log(`\nPassword for all demo accounts: ${process.env.DEMO_PASSWORD ? '(DEMO_PASSWORD)' : DEFAULT_PASSWORD}`);
    console.log(process.env.DEMO_MFA_CODE
        ? 'MFA code for demo accounts: (DEMO_MFA_CODE) — restart the API so it picks it up.'
        : 'DEMO_MFA_CODE is not set: demo accounts cannot pass MFA until it is set in .env.');
}
main()
    .catch((e) => {
    console.error(e);
    process.exit(1);
})
    .finally(() => prisma.$disconnect());
