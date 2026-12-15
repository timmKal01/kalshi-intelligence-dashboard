import { isConfigured, clientFromEnv } from '@/lib/apify/client';
import { loadRuns, invalidateSnapshotMemo } from '@/lib/data/snapshot-service';
import { formatZodError, marketInputSchema } from '@/lib/validation';
import { requireUser } from '@/lib/auth/guard';
import { hasFeature } from '@/lib/auth/entitlement';
import { checkRunPermission, ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
    try {
        await requireUser();
        const { runs, error } = await loadRuns(20);
        return ok({ runs, configured: isConfigured(), actorId: process.env.APIFY_ACTOR_ID ?? null, error });
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request: Request) {
    const permission = checkRunPermission(request);
    if (!permission.allowed) return permission.response!;

    const client = clientFromEnv();
    if (!client) return fail('Apify is not configured. Set APIFY_TOKEN and APIFY_ACTOR_ID.', 412);

    try {
        const user = await requireUser();
        if (!hasFeature(user, 'runStart')) {
            return fail('Starting Actor runs from the dashboard is part of the Pro plan. Imports stay open.', 403);
        }
        const body = await request.json().catch(() => null);
        const parsed = marketInputSchema.safeParse(body ?? {});
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);

        // Menu runs are deliberately small. A 500 market run with candles and trades is
        // easy to ask for and expensive; the form states the cap it is subject to.
        const input = parsed.data;
        const run = await client.startRun(input, { memoryMbytes: input.includeHistoricalCandles || input.includeOrderbook ? 1024 : 512 });
        invalidateSnapshotMemo();
        return ok({ run, input }, { status: 201 });
    } catch (error) {
        return errorResponse(error);
    }
}
