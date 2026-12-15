import { loadSnapshot } from '@/lib/data/snapshot-service';
import { paginate } from '@/lib/kalshi/query';
import { formatZodError, searchParamsToObject, tradesQuerySchema } from '@/lib/validation';
import type { Trade } from '@/types';
import { requireUser } from '@/lib/auth/guard';
import { hasFeature } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const tradeCsv = (rows: Trade[]): string => {
    const header = ['tradeId', 'marketTicker', 'createdAt', 'yesPrice', 'noPrice', 'count', 'takerSide', 'isBlockTrade'];
    const escape = (value: unknown) => {
        const text = value === null || value === undefined ? '' : String(value);
        return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    return [header.join(','), ...rows.map((trade) => [trade.tradeId, trade.marketTicker, trade.createdAt, trade.yesPrice, trade.noPrice, trade.count, trade.takerSide, trade.isBlockTrade].map(escape).join(','))].join('\n');
};

export async function GET(request: Request) {
    try {
        const user = await requireUser();
        const url = new URL(request.url);
        const parsed = tradesQuerySchema.safeParse(searchParamsToObject(url.searchParams));
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const query = parsed.data;
        if (query.format === 'csv' && !hasFeature(user, 'csv')) return fail('CSV export is part of the Pro plan.', 403);

        const snapshot = await loadSnapshot();
        const titles = new Map(snapshot.markets.map((market) => [market.marketTicker, market.title ?? '']));
        const term = query.q?.toLowerCase();

        let rows = snapshot.trades.filter((trade) => {
            if (query.ticker && trade.marketTicker !== query.ticker) return false;
            if (query.minContracts !== undefined && (trade.count ?? 0) < query.minContracts) return false;
            if (query.blockOnly === 'true' && !trade.isBlockTrade) return false;
            if (term) {
                const haystack = `${trade.marketTicker} ${titles.get(trade.marketTicker) ?? ''}`.toLowerCase();
                if (!haystack.includes(term)) return false;
            }
            if (query.from) {
                const from = Date.parse(query.from);
                if (Number.isFinite(from) && Date.parse(trade.createdAt ?? '') < from) return false;
            }
            if (query.to) {
                const to = Date.parse(query.to);
                if (Number.isFinite(to) && Date.parse(trade.createdAt ?? '') > to) return false;
            }
            return true;
        });

        rows = [...rows].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));

        const stats = {
            trades: rows.length,
            contracts: rows.reduce((sum, trade) => sum + (trade.count ?? 0), 0),
            biggest: rows.reduce((max, trade) => Math.max(max, trade.count ?? 0), 0),
            blocks: rows.filter((trade) => trade.isBlockTrade).length,
        };

        if (query.format === 'csv') {
            return new Response(tradeCsv(rows), {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="kalshi-trades-${new Date().toISOString().slice(0, 10)}.csv"`,
                },
            });
        }

        return ok({
            ...paginate(rows, query.page, query.pageSize),
            stats,
            tickers: snapshot.markets
                .filter((market) => snapshot.trades.some((trade) => trade.marketTicker === market.marketTicker))
                .map((market) => ({ ticker: market.marketTicker, title: market.title })),
            provenance: snapshot.provenance,
            warnings: [
                ...snapshot.warnings,
                'Public trades show price, size, time and the taker side only. They never identify who traded or the size of a position.',
            ],
        });
    } catch (error) {
        return errorResponse(error);
    }
}
