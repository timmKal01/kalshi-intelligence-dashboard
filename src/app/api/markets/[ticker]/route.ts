import { loadSnapshot, marketHistoryFromActor } from '@/lib/data/snapshot-service';
import { depthFromLiquidity, probabilityOfCandle } from '@/lib/kalshi/metrics';
import { normalizeMarket } from '@/lib/kalshi/normalize';
import { requireUser } from '@/lib/auth/guard';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ ticker: string }> }) {
    try {
        await requireUser();
        const { ticker } = await context.params;
        const url = new URL(request.url);
        const includeHistory = url.searchParams.get('history') === '1';
        const snapshot = await loadSnapshot();
        const market = snapshot.markets.find((row) => row.marketTicker === ticker);
        if (!market) {
            return fail(`Market ${ticker} is not in the current snapshot. It may come from a run that was not imported.`, 404);
        }

        const candles = snapshot.candles.filter((candle) => candle.marketTicker === ticker).sort((a, b) => a.time - b.time);
        const trades = snapshot.trades.filter((trade) => trade.marketTicker === ticker).slice(0, 200);
        const related = snapshot.markets
            .filter((row) => row.eventTicker && row.eventTicker === market.eventTicker && row.marketTicker !== ticker)
            .slice(0, 20);

        let history: { rows: Array<{ t: string; probability: number | null }>; error: string | null; source: string | null } | null = null;
        if (includeHistory && snapshot.provenance.mode === 'live') {
            const result = await marketHistoryFromActor(ticker);
            const rows = (result.rows ?? [])
                .map((row) => normalizeMarket(row))
                .filter((row): row is NonNullable<ReturnType<typeof normalizeMarket>> => row !== null)
                .map((row) => ({ t: row.collectedAt, probability: row.impliedProbability }));
            history = { rows: rows.slice(-200), error: result.error, source: rows.length ? 'actor_snapshot_history' : null };
        }

        return ok({
            market,
            candles,
            trades,
            related,
            liquidity: depthFromLiquidity(market.liquidity),
            candleProbability: candles.map((candle) => ({ t: new Date(candle.time * 1000).toISOString(), probability: probabilityOfCandle(candle) })),
            history,
            warnings: snapshot.warnings,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
