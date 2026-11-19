import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
/**
 * Prisma 7 talks to Postgres through the node-postgres driver adapter.
 * node-postgres ignores Prisma's `?schema=` URL parameter, so it is applied explicitly: to the
 * adapter (generated queries) and to search_path (raw SQL), matching Prisma 6 behaviour.
 */
export function createPrismaClient(databaseUrl = process.env.DATABASE_URL ?? '') {
    if (!databaseUrl)
        throw new Error('DATABASE_URL is not set');
    const url = new URL(databaseUrl);
    const schema = url.searchParams.get('schema') || undefined;
    url.searchParams.delete('schema');
    const adapter = new PrismaPg({
        connectionString: url.toString(),
        // Prisma 6 gave up connecting after 5s; node-postgres would otherwise wait indefinitely.
        connectionTimeoutMillis: 5_000,
        ...(schema && schema !== 'public' ? { options: `-c search_path="${schema.replace(/"/g, '""')}"` } : {}),
    }, schema ? { schema } : undefined);
    return new PrismaClient({ adapter });
}
export const prisma = createPrismaClient();
/** Ensures generated client matches schema (new models require db:generate + API restart). */
export function assertPrismaClientModels() {
    const client = prisma;
    if (!client.interviewPlan?.findUnique) {
        throw new Error('Prisma client is out of date (missing interviewPlan). Stop the API, run `npm run db:generate --prefix server`, then restart.');
    }
    if (!client.clientCatalog?.count) {
        throw new Error('Prisma client is out of date (missing clientCatalog). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
    if (!client.interviewPanelLevel?.findUnique) {
        throw new Error('Prisma client is out of date (missing interviewPanelLevel). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
    const client3 = prisma;
    if (!client3.clientDeal?.findMany) {
        throw new Error('Prisma client is out of date (missing clientDeal). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
    const client4 = prisma;
    if (!client4.skillMarketRow?.findMany || !client4.locationMultiplier?.findMany) {
        throw new Error('Prisma client is out of date (missing skillMarketRow/locationMultiplier). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
    const clientDealFields = Prisma.dmmf.datamodel.models.find((m) => m.name === 'ClientDeal')?.fields;
    if (!clientDealFields?.some((f) => f.name === 'sowGatewayReached')) {
        throw new Error('Prisma client is out of date (missing ClientDeal.sowGatewayReached). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
    const client5 = prisma;
    if (!client5.vendorOnboarding?.findUnique) {
        throw new Error('Prisma client is out of date (missing vendorOnboarding). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
    const client6 = prisma;
    if (!client6.refreshToken?.findUnique) {
        throw new Error('Prisma client is out of date (missing refreshToken). Stop the API, run `npm run db:generate --prefix server`, then restart `npm run dev`.');
    }
}
