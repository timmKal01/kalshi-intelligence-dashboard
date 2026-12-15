import { isConfigured } from '@/lib/apify/client';
import { getStore } from '@/lib/store';
import { readSnapshot } from '@/lib/data/snapshot-service';
import { listWatchlists } from '@/lib/data/watchlists';
import { listMonitors } from '@/lib/data/monitors';
import { requireUser } from '@/lib/auth/guard';
import { planSummary } from '@/lib/auth/entitlement';
import { isAdmin, publicUser } from '@/lib/auth/users';
import { billingConfigured } from '@/lib/billing/polar';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Integration status for the signed in user. Booleans and names only: no secret ever leaves the server. */
export async function GET() {
    try {
        const user = await requireUser();
        const store = getStore();
        const [snapshot, watchlists, monitors] = await Promise.all([
            readSnapshot().catch(() => null),
            listWatchlists(user.id).catch(() => []),
            listMonitors(user.id).catch(() => []),
        ]);
        return ok({
            account: {
                ...publicUser(user),
                admin: isAdmin(user),
                plan: planSummary(user),
            },
            apify: {
                configured: isConfigured(),
                actorId: process.env.APIFY_ACTOR_ID ?? null,
                hasToken: Boolean(process.env.APIFY_TOKEN),
                historyStore: process.env.APIFY_HISTORY_STORE ?? 'kalshi-market-intelligence-history',
            },
            storage: { kind: store.kind, description: store.describe(), durable: store.kind !== 'memory' },
            billing: { configured: billingConfigured() },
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
