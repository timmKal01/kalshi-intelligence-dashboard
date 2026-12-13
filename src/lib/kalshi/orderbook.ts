import type { OrderBookLevel, OrderBookView } from '@/types';

/**
 * Level detail for the order-book screen.
 *
 * The Actor deliberately returns aggregate depth (`liquidity`), not the price
 * levels, because levels cost a request per market. This module is the one
 * place that reads Kalshi's public order book directly, only for the market the
 * user opens, and every response says so via `source`.
 */

const BASE = process.env.KALSHI_API_BASE?.trim() || 'https://external-api.kalshi.com/trade-api/v2';
const UA = 'kalshi-intelligence-dashboard/1.0 (+https://apify.com/m_ctim/kalshi-market-intelligence)';

function levelsOf(value: unknown): OrderBookLevel[] {
    if (!Array.isArray(value)) return [];
    return value
        .map((level) => {
            if (Array.isArray(level)) return { price: Number(level[0]), quantity: Number(level[1]) };
            const object = level as Record<string, unknown>;
            return {
                price: Number(object.price_dollars ?? object.price),
                quantity: Number(object.quantity_fp ?? object.quantity),
            };
        })
        .filter((level) => Number.isFinite(level.price) && Number.isFinite(level.quantity))
        .sort((a, b) => b.price - a.price);
}

export async function fetchPublicOrderbook(ticker: string, depth = 20): Promise<OrderBookView> {
    const empty = (message: string): OrderBookView => ({
        ticker,
        source: 'unavailable',
        message,
        yesBids: [],
        noBids: [],
        bestYesBid: null,
        bestYesAsk: null,
        bestNoBid: null,
        bestNoAsk: null,
        spread: null,
        totals: { yesContracts: null, noContracts: null, yesNotional: null, noNotional: null },
    });

    try {
        const url = `${BASE}/markets/${encodeURIComponent(ticker)}/orderbook?depth=${Math.min(Math.max(depth, 1), 100)}`;
        const response = await fetch(url, {
            headers: { 'User-Agent': UA, Accept: 'application/json' },
            signal: AbortSignal.timeout(12_000),
            cache: 'no-store',
        });
        if (!response.ok) {
            return empty(
                response.status === 404
                    ? 'Kalshi has no order book for this ticker, which usually means the market is closed.'
                    : `Kalshi answered HTTP ${response.status} for this order book.`,
            );
        }
        const payload = (await response.json()) as Record<string, unknown>;
        const book = (payload.orderbook_fp ?? payload.orderbook ?? payload) as Record<string, unknown>;
        const yesBids = levelsOf(book.yes_dollars ?? book.yes);
        const noBids = levelsOf(book.no_dollars ?? book.no);
        const bestYesBid = yesBids[0]?.price ?? null;
        const bestNoBid = noBids[0]?.price ?? null;
        const bestYesAsk = bestNoBid === null ? null : Number((1 - bestNoBid).toFixed(4));
        const bestNoAsk = bestYesBid === null ? null : Number((1 - bestYesBid).toFixed(4));

        if (!yesBids.length && !noBids.length) {
            return empty('Kalshi returned an empty order book for this market.');
        }

        const sum = (levels: OrderBookLevel[]) => levels.reduce((total, level) => total + level.quantity, 0);
        const notional = (levels: OrderBookLevel[]) => levels.reduce((total, level) => total + level.quantity * level.price, 0);

        return {
            ticker,
            source: 'kalshi_public_orderbook',
            message: 'Levels read directly from Kalshi public order book for this ticker, outside the Actor run.',
            yesBids,
            noBids,
            bestYesBid,
            bestYesAsk,
            bestNoBid,
            bestNoAsk,
            spread: bestYesBid !== null && bestYesAsk !== null ? Number((bestYesAsk - bestYesBid).toFixed(4)) : null,
            totals: {
                yesContracts: yesBids.length ? sum(yesBids) : null,
                noContracts: noBids.length ? sum(noBids) : null,
                yesNotional: yesBids.length ? Number(notional(yesBids).toFixed(2)) : null,
                noNotional: noBids.length ? Number(notional(noBids).toFixed(2)) : null,
            },
        };
    } catch (error) {
        const reason = error instanceof Error ? error.message : 'network error';
        return empty(`Could not read the public order book: ${reason}`);
    }
}
