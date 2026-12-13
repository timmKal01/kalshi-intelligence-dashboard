import { isConfigured } from '@/lib/apify/client';
import { getStore } from '@/lib/store';
import { readSnapshot } from '@/lib/data/snapshot-service';
import { listWatchlists } from '@/lib/data/watchlists';
import { listMonitors } from '@/lib/data/monitors';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Integration status. Booleans only: no secret ever leaves the server. */
export async function GET() {
    try {
        const store = getStore();
        const [snapshot, watchlists, monitors] = await Promise.all([
            readSnapshot().catch(() => null),
            listWatchlists().catch(() => []),
            listMonitors().catch(() => []),
        ]);
        return ok({
            apify: {
                configured: isConfigured(),
                actorId: process.env.APIFY_ACTOR_ID ?? null,
                hasToken: Boolean(process.env.APIFY_TOKEN),
                historyStore: process.env.APIFY_HISTORY_STORE ?? 'kalshi-market-intelligence-history',
            },
            storage: { kind: store.kind, description: store.describe(), durable: store.kind !== 'memory' },
            runProtection: { requiresSecret: Boolean(process.env.RUN_API_SECRET) },
            alerts: { webhookConfigured: Boolean(process.env.ALERT_WEBHOOK_URL) },
            counts: {
                watchlists: watchlists.length,
                monitors: monitors.length,
            },
            snapshot: snapshot
                ? {
                      mode: snapshot.provenance.mode,
                      demoReason: snapshot.provenance.demoReason,
                      collectedAt: snapshot.provenance.collectedAt,
                      importedAt: snapshot.provenance.importedAt,
                      runId: snapshot.provenance.runId,
                      markets: snapshot.counts.markets,
                      trades: snapshot.counts.trades,
                      candles: snapshot.counts.candles,
                  }
                : null,
            runtime: {
                nodeEnv: process.env.NODE_ENV ?? 'development',
                onVercel: Boolean(process.env.VERCEL),
            },
        });
    } catch (error) {
        return errorResponse(error);
    }
}
