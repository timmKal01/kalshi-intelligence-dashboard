import { clientFromEnv } from '@/lib/apify/client';
import { importRun, invalidateSnapshotMemo } from '@/lib/data/snapshot-service';
import { requireUser } from '@/lib/auth/guard';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ runId: string }> }) {
    const client = clientFromEnv();
    if (!client) return fail('Apify is not configured.', 412);
    try {
        await requireUser();
        const { runId } = await context.params;
        const run = await client.getRun(runId);
        let preview: { items: unknown[]; itemCount: number | null } | null = null;
        if (run.defaultDatasetId) {
            try {
                const [items, dataset] = await Promise.all([
                    client.listDatasetItems(run.defaultDatasetId, { limit: 15 }),
                    client.getDataset(run.defaultDatasetId),
                ]);
                preview = { items, itemCount: dataset.itemCount ?? null };
            } catch {
                preview = { items: [], itemCount: null };
            }
        }
        return ok({ run, preview });
    } catch (error) {
        return errorResponse(error);
    }
}

/** Imports this run's dataset into the dashboard cache. */
export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
    const limited = writeLimit(request, 'runs:import', 20, 60_000);
    if (limited) return limited;
    try {
        await requireUser();
        const { runId } = await context.params;
        const { snapshot, warnings } = await importRun(runId);
        invalidateSnapshotMemo();
        return ok({
            imported: {
                markets: snapshot.counts.markets,
                trades: snapshot.counts.trades,
                candles: snapshot.counts.candles,
                collectedAt: snapshot.provenance.collectedAt,
                runId: snapshot.provenance.runId,
            },
            warnings,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
