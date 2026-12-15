import { loadSnapshot } from '@/lib/data/snapshot-service';
import { fetchPublicOrderbook } from '@/lib/kalshi/orderbook';
import { depthFromLiquidity } from '@/lib/kalshi/metrics';
import type { OrderBookView } from '@/types';
import { requireUser } from '@/lib/auth/guard';
import { hasFeature } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Two clearly separated sources:
 * - the Actor's aggregate depth from the current snapshot (no extra requests)
 * - Kalshi's public order book, read on demand for one ticker, when ?levels=1
 */
export async function GET(request: Request) {
    try {
        const user = await requireUser();
        const url = new URL(request.url);
        const ticker = url.searchParams.get('ticker');
        if (!ticker) return fail('A ticker is required.', 422);
        const wantLevels = url.searchParams.get('levels') === '1';
        if (wantLevels && !hasFeature(user, 'liveLevels')) {
            return fail('Live order book levels are part of the Pro plan.', 403);
        }
        const depth = Number(url.searchParams.get('depth') ?? 20) || 20;

        const snapshot = await loadSnapshot();
        const market = snapshot.markets.find((row) => row.marketTicker === ticker);
        if (!market) return fail(`Market ${ticker} is not in the current snapshot.`, 404);

        const aggregate = {
            liquidity: market.liquidity,
            view: depthFromLiquidity(market.liquidity),
            bestYesBid: market.yesBid,
            bestYesAsk: market.yesAsk,
            bestNoBid: market.noBid,
            bestNoAsk: market.noAsk,
            spread: market.spread,
        };

        let levels: OrderBookView | null = null;
        if (wantLevels) levels = await fetchPublicOrderbook(ticker, depth);

        return ok({
            ticker,
            market: {
                marketTicker: market.marketTicker,
                title: market.title,
                status: market.status,
                collectedAt: market.collectedAt,
            },
            aggregate,
            levels,
            provenance: snapshot.provenance,
            warnings: [
                ...snapshot.warnings,
                'The Actor stores aggregate depth per market. Price levels are read on demand from Kalshi and are never cached.',
            ],
        });
    } catch (error) {
        return errorResponse(error);
    }
}
