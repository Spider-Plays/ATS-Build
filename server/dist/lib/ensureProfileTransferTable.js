import { prisma } from './prisma.js';
/** Adds the profile-request table and Candidate.ownedSince when the schema push has not been applied yet. */
export async function ensureProfileTransferTable() {
    await prisma.$executeRawUnsafe(`
    ALTER TABLE "Candidate" ADD COLUMN IF NOT EXISTS "ownedSince" TIMESTAMP(3)
  `);
    await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "ProfileTransferRequest" (
      "id" TEXT NOT NULL,
      "candidateId" TEXT NOT NULL,
      "requestedBy" TEXT NOT NULL,
      "ownerId" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "requestNote" TEXT,
      "decisionNote" TEXT,
      "decidedBy" TEXT,
      "decidedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ProfileTransferRequest_pkey" PRIMARY KEY ("id")
    )
  `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "ProfileTransferRequest_candidateId_idx" ON "ProfileTransferRequest"("candidateId")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "ProfileTransferRequest_ownerId_status_idx" ON "ProfileTransferRequest"("ownerId", "status")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "ProfileTransferRequest_requestedBy_status_idx" ON "ProfileTransferRequest"("requestedBy", "status")`);
}
/** Adds the interview optional-attendee columns when the schema push has not been applied yet. */
export async function ensureInterviewOptionalAttendeeColumns() {
    await prisma.$executeRawUnsafe(`
    ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "optionalAttendeeIds" TEXT NOT NULL DEFAULT '[]'
  `);
    await prisma.$executeRawUnsafe(`
    ALTER TABLE "Interview" ADD COLUMN IF NOT EXISTS "optionalAttendeeEmails" TEXT NOT NULL DEFAULT '[]'
  `);
}
