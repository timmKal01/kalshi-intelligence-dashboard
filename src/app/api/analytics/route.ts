import { loadSnapshot } from '@/lib/data/snapshot-service';
import { impliedProbability, median, moversFromCandles, probabilitySeriesFromCandles } from '@/lib/kalshi/metrics';
import type { Market } from '@/types';
import { requireUser } from '@/lib/auth/guard';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const BUCKETS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

function distribution(markets: Market[]) {
    const buckets = BUCKETS.slice(0, -1).map((from, index) => ({
        bucket: `${from}-${BUCKETS[index + 1]}%`,
        mid: (from + BUCKETS[index + 1]) / 2 / 100,
        count: 0,
    }));
    let priced = 0;
    for (const market of markets) {
        const value = impliedProbability(market);
        if (value === null) continue;
        priced += 1;
        const index = Math.min(buckets.length - 1, Math.max(0, Math.floor(value / 10)));
        buckets[index].count += 1;
    }
    return { buckets, priced };
}

export async function GET() {
    try {
        await requireUser();
        const snapshot = await loadSnapshot();
        const markets = snapshot.markets;
        const { buckets, priced } = distribution(markets);

        const categories = new Map<
            string,
            { category: string; markets: number; priced: number; volume24h: number; openInterest: number; probabilities: number[]; spreads: number[] }
        >();
        for (const market of markets) {
            const key = market.category ?? 'Uncategorized';
            const entry =
                categories.get(key) ?? { category: key, markets: 0, priced: 0, volume24h: 0, openInterest: 0, probabilities: [], spreads: [] };
            entry.markets += 1;
            entry.volume24h += market.volume24h ?? 0;
            entry.openInterest += market.openInterest ?? 0;
            const probability = impliedProbability(market);
            if (probability !== null) {
                entry.priced += 1;
                entry.probabilities.push(probability);
            }
            if (market.spread !== null) entry.spreads.push(market.spread);
            categories.set(key, entry);
        }

        const categoryRows = [...categories.values()]
            .map((entry) => ({
                category: entry.category,
                markets: entry.markets,
                priced: entry.priced,
                volume24h: Number(entry.volume24h.toFixed(2)),
                openInterest: Number(entry.openInterest.toFixed(2)),
                medianProbability: median(entry.probabilities),
                medianSpread: median(entry.spreads),
            }))
            .sort((a, b) => b.volume24h - a.volume24h);

        const spreads = markets.map((market) => market.spread).filter((value): value is number => value !== null);
        const quoted = markets.filter((market) => market.spread !== null);

        const highest = [...markets]
            .filter((market) => impliedProbability(market) !== null)
            .sort((a, b) => (impliedProbability(b) ?? 0) - (impliedProbability(a) ?? 0))
            .slice(0, 8)
            .map(pick);
        const lowest = [...markets]
            .filter((market) => impliedProbability(market) !== null)
            .sort((a, b) => (impliedProbability(a) ?? 0) - (impliedProbability(b) ?? 0))
            .slice(0, 8)
            .map(pick);

        const withDepth = markets.filter((market) => market.liquidity?.available);
        const sum = (values: Array<number | undefined>): number => values.reduce<number>((total, value) => total + (value ?? 0), 0);

        const tradeTickers = new Set(snapshot.trades.map((trade) => trade.marketTicker));
        const candleTickers = new Set(snapshot.candles.map((candle) => candle.marketTicker));

        return ok({
            provenance: snapshot.provenance,
            counts: snapshot.counts,
            warnings: snapshot.warnings,
            distribution: buckets,
            priced,
            unpriced: markets.length - priced,
            categories: categoryRows,
            spread: {
                median: median(spreads),
                average: spreads.length ? Number((spreads.reduce((a, b) => a + b, 0) / spreads.length).toFixed(4)) : null,
                quoted: quoted.length,
                tightest: [...quoted].sort((a, b) => (a.spread ?? 1) - (b.spread ?? 1)).slice(0, 5).map(pick),
                widest: [...quoted].sort((a, b) => (b.spread ?? 0) - (a.spread ?? 0)).slice(0, 5).map(pick),
            },
            extremes: { highest, lowest },
            liquidity: {
                marketsWithDepth: withDepth.length,
                marketsWithoutDepth: markets.length - withDepth.length,
                yesContracts: withDepth.length ? sum(withDepth.map((market) => market.liquidity.yesBidContracts)) : null,
                noContracts: withDepth.length ? sum(withDepth.map((market) => market.liquidity.noBidContracts)) : null,
                yesNotional: withDepth.length ? Number(sum(withDepth.map((market) => market.liquidity.yesBidNotional)).toFixed(2)) : null,
                noNotional: withDepth.length ? Number(sum(withDepth.map((market) => market.liquidity.noBidNotional)).toFixed(2)) : null,
            },
            coverage: {
                markets: markets.length,
                withTrades: tradeTickers.size,
                withCandles: candleTickers.size,
                withFees: markets.filter((market) => market.fees?.available).length,
                withSettlementSources: markets.filter((market) => (market.settlementSources ?? []).length > 0).length,
                priced,
            },
            movers: moversFromCandles(snapshot.candles, markets, 10),
            series: probabilitySeriesFromCandles(snapshot.candles),
        });
    } catch (error) {
        return errorResponse(error);
    }
}

function pick(market: Market) {
    return {
        ticker: market.marketTicker,
        title: market.title,
        category: market.category,
        probability: impliedProbability(market),
        spread: market.spread,
        volume24h: market.volume24h,
    };
}
