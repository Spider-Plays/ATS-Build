import '../config/loadEnv.js';
import { parseArgs } from 'node:util';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { BCRYPT_ROUNDS, personalInfoPasswordError } from '../lib/passwordPolicy.js';
import { generateTempPassword } from '../lib/password.js';
import { prisma } from '../lib/prisma.js';
const staffRoles = [
    'ADMIN',
    'DEVELOPER',
    'HR_HEAD',
    'TA_MANAGER',
    'HUMAN_RESOURCE',
    'FINANCE_HEAD',
    'RECRUITER',
    'HIRING_MANAGER',
    'ACCOUNT_MANAGER',
    'INTERVIEWER',
    'CANDIDATE',
    'VENDOR',
    'EMPLOYEE',
];
async function main() {
    const { values } = parseArgs({
        args: process.argv.slice(2),
        options: {
            email: { type: 'string' },
            name: { type: 'string' },
            role: { type: 'string' },
        },
        strict: true,
    });
    const input = z
        .object({
        email: z.string().email().transform((value) => value.trim().toLowerCase()),
        name: z.string().trim().min(1),
        role: z.enum(staffRoles).transform((value) => value.toUpperCase()),
    })
        .safeParse(values);
    if (!input.success) {
        throw new Error('Usage: npm run db:create-user -- --email <email> --name <name> --role <role>. ' +
            `Valid roles: ${staffRoles.join(', ')}`);
    }
    const { email, name, role } = input.data;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing)
        throw new Error(`An account already exists for ${email}; no changes were made.`);
    let temporaryPassword = generateTempPassword();
    while (personalInfoPasswordError(temporaryPassword, { email, name })) {
        temporaryPassword = generateTempPassword();
    }
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
    await prisma.user.create({
        data: {
            email,
            passwordHash,
            name,
            role,
            department: 'Operations',
            status: 'ACTIVE',
            permissions: '[]',
            themePreference: 'light',
            authProvider: 'local',
            mustChangePassword: true,
            mustCompleteProfile: true,
        },
    });
    console.log(`Created ${role} account: ${email}`);
    console.log(`Temporary password (share privately; change at first sign-in): ${temporaryPassword}`);
}
main()
    .catch((error) => {
    console.error(error);
    process.exitCode = 1;
})
    .finally(() => prisma.$disconnect());
