/**
 * Delete data from the entire database or from specific tables.
 *
 *   npm run db:reset -- truncate                      # empty EVERY table
 *   npm run db:reset -- truncate Candidate Offer      # empty only these tables
 *   npm run db:reset -- truncate --drop               # DROP every table (run db:push to recreate)
 *   npm run db:reset -- truncate Offer --drop         # DROP only these tables
 *   npm run db:reset -- truncate --list               # list tables + row counts, change nothing
 *
 * Table names match the Prisma model name or the Postgres table name (case-insensitive).
 * Uses CASCADE, so rows / tables that reference the targets are removed too.
 * Requires CONFIRM_TRUNCATE=yes and a local DATABASE_URL.
 */
import '../../config/loadEnv.js';
import { prisma } from '../../lib/prisma.js';
import { assertSafeClearTarget, requireEnvConfirm, targetDbLabel } from './safety.js';
const PROTECTED_TABLES = new Set(['_prisma_migrations']);
function quoteIdent(name) {
    return `"${name.replace(/"/g, '""')}"`;
}
async function listTables() {
    const rows = await prisma.$queryRaw `
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema()
    ORDER BY tablename`;
    return rows.map((r) => r.tablename).filter((t) => !PROTECTED_TABLES.has(t));
}
async function rowCount(table) {
    const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::bigint AS n FROM ${quoteIdent(table)}`);
    return Number(rows[0]?.n ?? 0);
}
function resolveTables(requested, existing) {
    const byLower = new Map(existing.map((t) => [t.toLowerCase(), t]));
    const resolved = [];
    const unknown = [];
    for (const name of requested) {
        const match = byLower.get(name.toLowerCase());
        if (match)
            resolved.push(match);
        else
            unknown.push(name);
    }
    if (unknown.length) {
        console.error(`Unknown table(s): ${unknown.join(', ')}`);
        console.error(`Available: ${existing.join(', ')}`);
        process.exit(1);
    }
    return [...new Set(resolved)];
}
export async function run(argv = []) {
    const flags = new Set(argv.filter((a) => a.startsWith('--')));
    const names = argv.filter((a) => !a.startsWith('--'));
    const drop = flags.has('--drop');
    const existing = await listTables();
    if (flags.has('--list')) {
        console.log(`Tables on ${targetDbLabel()}:`);
        for (const t of existing)
            console.log(`  ${t.padEnd(28)} ${await rowCount(t)}`);
        return;
    }
    assertSafeClearTarget();
    const targets = names.length ? resolveTables(names, existing) : existing;
    if (!targets.length) {
        console.log('No tables to process.');
        return;
    }
    const scope = names.length ? targets.join(', ') : `ALL ${targets.length} tables`;
    const action = drop ? 'DROP' : 'TRUNCATE';
    requireEnvConfirm('CONFIRM_TRUNCATE', `This will ${action} ${scope} (with CASCADE).`);
    console.log(`${action} ${scope} on ${targetDbLabel()}…`);
    const list = targets.map(quoteIdent).join(', ');
    if (drop) {
        await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS ${list} CASCADE`);
        console.log('Tables dropped. Run `npm run db:push` to recreate the schema.');
    }
    else {
        await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
        console.log('Done — target tables are empty.');
        if (!names.length)
            console.log('Run `npm run db:bootstrap` to create a login account again.');
    }
}
