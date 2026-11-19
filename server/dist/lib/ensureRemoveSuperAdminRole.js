import { prisma } from './prisma.js';
/**
 * One-time removal of the retired SUPER_ADMIN role: its accounts and stored role references
 * become ADMIN, which now holds Super Admin's powers.
 * Idempotent: every statement only touches rows that still hold the old code.
 */
export async function ensureRemoveSuperAdminRole() {
    const statements = [
        // Bump tokenVersion so sessions issued under the old role are re-issued.
        `UPDATE "User" SET "role" = 'ADMIN', "tokenVersion" = "tokenVersion" + 1 WHERE "role" = 'SUPER_ADMIN'`,
        // Admin now gets every page by default (including user management); drop both saved configs.
        `DELETE FROM "RolePageAccess" WHERE "role" IN ('SUPER_ADMIN', 'ADMIN') AND EXISTS (SELECT 1 FROM "RolePageAccess" WHERE "role" = 'SUPER_ADMIN')`,
        `UPDATE "VendorOnboarding" SET "decidedByRole" = 'ADMIN' WHERE "decidedByRole" = 'SUPER_ADMIN'`,
        `UPDATE "ClientDeal" SET "createdByRole" = 'ADMIN' WHERE "createdByRole" = 'SUPER_ADMIN'`,
        `UPDATE "BusinessRequirement" SET "createdByRole" = 'ADMIN' WHERE "createdByRole" = 'SUPER_ADMIN'`,
        `UPDATE "Requirement" SET "createdByRole" = 'ADMIN' WHERE "createdByRole" = 'SUPER_ADMIN'`,
        `UPDATE "ActivityLog" SET "performerRole" = 'ADMIN' WHERE "performerRole" = 'SUPER_ADMIN'`,
        `UPDATE "ChangeRequest" SET "requestedByRole" = 'ADMIN' WHERE "requestedByRole" = 'SUPER_ADMIN'`,
        `UPDATE "ChangeRequest" SET "history" = REPLACE("history", '"SUPER_ADMIN"', '"ADMIN"') WHERE "history" LIKE '%"SUPER_ADMIN"%'`,
        // JSON text columns (offer approval chains, saved settings such as workflow mail recipients).
        `UPDATE "Offer" SET "approvalChainJson" = REPLACE("approvalChainJson", '"SUPER_ADMIN"', '"ADMIN"') WHERE "approvalChainJson" LIKE '%"SUPER_ADMIN"%'`,
        `UPDATE "AppSetting" SET "value" = REPLACE("value", '"SUPER_ADMIN"', '"ADMIN"') WHERE "value" LIKE '%"SUPER_ADMIN"%'`,
    ];
    for (const sql of statements) {
        try {
            await prisma.$executeRawUnsafe(sql);
        }
        catch (err) {
            // A table may not exist yet on a fresh DB; its own ensure step creates it with new values.
            console.warn('[role-remove]', err instanceof Error ? err.message.split('\n')[0] : err);
        }
    }
}
