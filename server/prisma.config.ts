import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { defineConfig } from 'prisma/config'

// Prisma 7 no longer reads .env on its own. The project keeps a single .env at the repo root
// (see src/config/loadEnv.ts); load it without overriding variables already set in the shell.
const serverDir = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.join(serverDir, '..', '.env'), quiet: true })

export default defineConfig({
  schema: path.join(serverDir, 'prisma', 'schema.prisma'),
  // process.env (not env()) so `prisma generate` still works where DATABASE_URL is unset (CI).
  datasource: { url: process.env.DATABASE_URL ?? '' },
})
