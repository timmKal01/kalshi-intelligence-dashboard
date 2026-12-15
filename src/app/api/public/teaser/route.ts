import { readSnapshot, loadSnapshot } from '@/lib/data/snapshot-service';
import { isConfigured } from '@/lib/apify/client';
import { aggregateMetrics, impliedProbability } from '@/lib/kalshi/metrics';
import { sortMarkets } from '@/lib/kalshi/query';
import { PLANS } from '@/lib/auth/entitlement';
import { billingConfigured } from '@/lib/billing/polar';
import { ok, errorResponse, rateLimit, clientIp, fail } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * The small public window the landing page is allowed to see: aggregate counts
 * and at most three markets. Nothing here is personal or saved by any account,
 * and the same honesty rules apply as inside the terminal: the provenance block
 * always says live or demo, and a missing value stays null.
 */
export async function GET(request: Request) {
    const limit = rateLimit(`teaser:${clientIp(request)}`, 60, 60_000);
    if (!limit.allowed) return fail(`Too many requests. Try again in ${limit.retryAfter}s.`, 429);
    try {
        let snapshot = await readSnapshot().catch(() => null);
        // With no stored snapshot and no Apify credentials, the app's normal
        // fallback is the labelled demo fixture. It touches no network.
        if (!snapshot && !isConfigured()) snapshot = await loadSnapshot().catch(() => null);

        const plans = {
            free: PLANS.free,
            pro: PLANS.pro,
        };
        // True only when Polar checkout is actually wired up on this deployment,
        // so the landing page never advertises a checkout that would answer 412.
        const billing = { configured: billingConfigured() };

        if (!snapshot) {
            return ok({
                snapshot: null,
                metrics: null,
                markets: [],
                plans,
                billing,
                provenance: { mode: 'demo', demoReason: 'No snapshot has been imported yet.' },
            });
        }

        const metrics = aggregateMetrics(snapshot.markets);
        const markets = sortMarkets(snapshot.markets, 'volume24h', 'desc')
            .slice(0, 3)
            .map((market) => ({
                ticker: market.marketTicker,
                title: market.title,
                category: market.category,
                status: market.status,
                impliedProbability: impliedProbability(market),
                volume24h: market.volume24h,
                spread: market.spread,
                closeTime: market.closeTime,
            }));

        return ok({
            snapshot: {
                provenance: snapshot.provenance,
                counts: {
                    markets: snapshot.counts.markets,
                    events: snapshot.counts.events,
                    categories: snapshot.counts.categories,
                    trades: snapshot.counts.trades,
                    candles: snapshot.counts.candles,
                },
            },
            provenance: snapshot.provenance,
            metrics: {
                activeMarkets: metrics.activeMarkets,
                volume24h: metrics.volume24h,
                openInterest: metrics.openInterest,
                averageProbability: metrics.averageProbability,
                medianSpread: metrics.medianSpread,
                pricedShare: metrics.pricedShare,
            },
            markets,
            plans,
            billing,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
