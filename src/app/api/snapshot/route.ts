import { importRun, loadSnapshot, readSnapshot } from '@/lib/data/snapshot-service';
import { requireUser } from '@/lib/auth/guard';
import { ok, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
    try {
        await requireUser();
        const url = new URL(request.url);
        const cachedOnly = url.searchParams.get('cached') === '1';
        const snapshot = cachedOnly ? ((await readSnapshot()) ?? (await loadSnapshot())) : await loadSnapshot();
        return ok({
            provenance: snapshot.provenance,
            counts: snapshot.counts,
            warnings: snapshot.warnings,
            notes: snapshot.notes,
            errors: snapshot.errors,
        });
    } catch (error) {
        return errorResponse(error);
    }
}

/** Re-imports the newest successful run into the cache. */
export async function POST(request: Request) {
    const limited = writeLimit(request, 'snapshot:refresh', 12, 60_000);
    if (limited) return limited;
    try {
        await requireUser();
        const body = (await request.json().catch(() => ({}))) as { runId?: string };
        const { snapshot, warnings } = await importRun(body?.runId);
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
