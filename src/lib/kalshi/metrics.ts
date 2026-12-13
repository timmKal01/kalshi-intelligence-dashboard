import type { Candle, Liquidity, Market, Snapshot, Trade } from '@/types';
import { round } from '@/lib/kalshi/normalize';

/**
 * Every calculation here is explicit about its source. Missing inputs stay null:
 * the dashboard must never turn an unquoted market into a 0% one.
 */

export function yesMidpoint(market: Pick<Market, 'yesBid' | 'yesAsk'>): number | null {
    if (market.yesBid === null || market.yesAsk === null) return null;
    if (market.yesBid > market.yesAsk) return null;
    return round((market.yesBid + market.yesAsk) / 2, 6);
}

/** Midpoint first, last trade second, a single quote third. Mirrors the Actor's own order. */
export function impliedProbability(market: Pick<Market, 'yesBid' | 'yesAsk' | 'lastPrice' | 'impliedProbability'>): number | null {
    if (typeof market.impliedProbability === 'number') return market.impliedProbability;
    const mid = yesMidpoint(market);
    if (mid !== null) return round(mid * 100, 4);
    if (market.lastPrice !== null) return round(market.lastPrice * 100, 4);
    const single = market.yesBid ?? market.yesAsk;
    return single === null ? null : round(single * 100, 4);
}

export function spreadOf(market: Pick<Market, 'yesBid' | 'yesAsk'>): number | null {
    if (market.yesBid === null || market.yesAsk === null) return null;
    return round(Math.max(0, market.yesAsk - market.yesBid), 6);
}

export function percentChange(from: number | null, to: number | null): number | null {
    if (from === null || to === null) return null;
    if (from === 0) return null;
    return round(((to - from) / Math.abs(from)) * 100, 4);
}

export function median(values: number[]): number | null {
    const clean = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
    if (!clean.length) return null;
    const middle = Math.floor(clean.length / 2);
    return clean.length % 2 ? clean[middle] : (clean[middle - 1] + clean[middle]) / 2;
}

export function mean(values: number[]): number | null {
    const clean = values.filter((value) => Number.isFinite(value));
    if (!clean.length) return null;
    return clean.reduce((sum, value) => sum + value, 0) / clean.length;
}

export function probabilityOfCandle(candle: Candle): number | null {
    const bid = candle.yesBid.close;
    const ask = candle.yesAsk.close;
    if (bid !== null && ask !== null && bid <= ask) return round(((bid + ask) / 2) * 100, 4);
    if (candle.price.close !== null) return round(candle.price.close * 100, 4);
    return null;
}

export interface SeriesPoint {
    t: string;
    probability: number | null;
    count: number;
}

/**
 * Daily average of the implied probability across every market that has candles
 * in this snapshot. Days with no candle are left out rather than zeroed.
 */
export function probabilitySeriesFromCandles(candles: Candle[]): SeriesPoint[] {
    const buckets = new Map<string, number[]>();
    for (const candle of candles) {
        const value = probabilityOfCandle(candle);
        if (value === null) continue;
        const day = new Date(candle.time * 1000).toISOString().slice(0, 10);
        const list = buckets.get(day) ?? [];
        list.push(value);
        buckets.set(day, list);
    }
    return [...buckets.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([day, values]) => ({ t: day, probability: round(mean(values) ?? 0, 2), count: values.length }));
}

/** One point per distinct collection timestamp, for snapshots from monitor mode. */
export function probabilitySeriesFromSnapshots(markets: Market[]): SeriesPoint[] {
    const buckets = new Map<string, number[]>();
    for (const market of markets) {
        const value = impliedProbability(market);
        if (value === null) continue;
        const stamp = market.collectedAt;
        const list = buckets.get(stamp) ?? [];
        list.push(value);
        buckets.set(stamp, list);
    }
    const points = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    return points.slice(-120).map(([stamp, values]) => ({ t: stamp, probability: round(mean(values) ?? 0, 2), count: values.length }));
}

export function volumeSeriesFromCandles(candles: Candle[]): Array<{ t: string; volume: number }> {
    const buckets = new Map<string, number>();
    for (const candle of candles) {
        const day = new Date(candle.time * 1000).toISOString().slice(0, 10);
        buckets.set(day, (buckets.get(day) ?? 0) + candle.volume);
    }
    return [...buckets.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([t, volume]) => ({ t, volume: round(volume, 2) }));
}

export interface Mover {
    ticker: string;
    title: string;
    change: number;
    from: number | null;
    to: number | null;
}

/** Change in percentage points between the first and last candle of each market. */
export function moversFromCandles(candles: Candle[], markets: Market[], limit = 10): Mover[] {
    const byTicker = new Map<string, Candle[]>();
    for (const candle of candles) {
        const list = byTicker.get(candle.marketTicker) ?? [];
        list.push(candle);
        byTicker.set(candle.marketTicker, list);
    }
    const titles = new Map(markets.map((market) => [market.marketTicker, market.title ?? market.marketTicker]));
    const movers: Mover[] = [];
    for (const [ticker, list] of byTicker) {
        const sorted = [...list].sort((a, b) => a.time - b.time);
        const withProbability = sorted
            .map((candle) => ({ candle, value: probabilityOfCandle(candle) }))
            .filter((point): point is { candle: Candle; value: number } => point.value !== null);
        if (withProbability.length < 2) continue;
        const first = withProbability[0];
        const last = withProbability[withProbability.length - 1];
        movers.push({
            ticker,
            title: titles.get(ticker) ?? ticker,
            change: round(last.value - first.value, 2),
            from: first.value,
            to: last.value,
        });
    }
    return movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limit);
}

/** Changes between two imports of the same ticker, using the previous snapshot the app kept. */
export function moversFromPrevious(current: Market[], previous: Market[], limit = 10): Mover[] {
    const before = new Map(previous.map((market) => [market.marketTicker, market]));
    const movers: Mover[] = [];
    for (const market of current) {
        const old = before.get(market.marketTicker);
        if (!old) continue;
        const from = impliedProbability(old);
        const to = impliedProbability(market);
        if (from === null || to === null) continue;
        movers.push({ ticker: market.marketTicker, title: market.title ?? market.marketTicker, change: round(to - from, 2), from, to });
    }
    return movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limit);
}

export interface LargeTradeOptions {
    /** Contracts. A trade at or above this size is flagged. */
    minContracts: number;
    includeBlockTrades?: boolean;
}

export function detectLargeTrades(trades: Trade[], options: LargeTradeOptions): Trade[] {
    return trades
        .filter((trade) => (trade.count ?? 0) >= options.minContracts)
        .filter((trade) => (options.includeBlockTrades === false ? !trade.isBlockTrade : true))
        .sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
}

export function depthFromLiquidity(liquidity: Liquidity) {
    if (!liquidity.available) {
        return {
            available: false as const,
            reason: liquidity.reason ?? liquidity.measurement ?? 'not_collected',
            message:
                liquidity.message ??
                (liquidity.measurement === 'not_collected'
                    ? 'Order-book depth was not collected in this run. Run the Actor with order books on.'
                    : 'Order-book depth is unavailable for this market.'),
        };
    }
    return {
        available: true as const,
        yesContracts: liquidity.yesBidContracts ?? null,
        noContracts: liquidity.noBidContracts ?? null,
        yesNotional: liquidity.yesBidNotional ?? null,
        noNotional: liquidity.noBidNotional ?? null,
        levels: { yes: liquidity.yesBidLevels ?? null, no: liquidity.noBidLevels ?? null },
    };
}

/** A market is unusual when its 24h volume is at least 3x the rest of the field, and above 0. */
export function unusualActivity(markets: Market[]): Market[] {
    const volumes = markets.map((market) => market.volume24h ?? 0).filter((volume) => volume > 0);
    const typical = median(volumes);
    if (typical === null || typical <= 0) return [];
    return markets.filter((market) => (market.volume24h ?? 0) >= typical * 3);
}

export function approachingResolution(markets: Market[], withinDays = 7, now = Date.now()): Market[] {
    const limit = now + withinDays * 24 * 60 * 60 * 1000;
    return markets.filter((market) => {
        const close = market.closeTime ?? market.expirationTime;
        if (!close) return false;
        const time = Date.parse(close);
        if (!Number.isFinite(time)) return false;
        return time >= now && time <= limit && (market.status === 'active' || market.status === 'open' || market.status === null);
    });
}

export function recentlyListed(markets: Market[], withinDays = 7, now = Date.now()): Market[] {
    const since = now - withinDays * 24 * 60 * 60 * 1000;
    return markets.filter((market) => {
        if (!market.openTime) return false;
        const time = Date.parse(market.openTime);
        return Number.isFinite(time) && time >= since && time <= now;
    });
}

export function groupByCategory(markets: Market[]): Array<{ category: string; markets: number; volume24h: number; openInterest: number }> {
    const groups = new Map<string, { category: string; markets: number; volume24h: number; openInterest: number }>();
    for (const market of markets) {
        const category = market.category ?? 'Uncategorized';
        const group = groups.get(category) ?? { category, markets: 0, volume24h: 0, openInterest: 0 };
        group.markets += 1;
        group.volume24h += market.volume24h ?? 0;
        group.openInterest += market.openInterest;
        groups.set(category, group);
    }
    return [...groups.values()].sort((a, b) => b.volume24h - a.volume24h);
}

export interface AggregateMetrics {
    activeMarkets: number;
    totalVolume: number;
    volume24h: number;
    openInterest: number;
    averageProbability: number | null;
    avgProbabilityBasis: 'midpoint' | 'mixed';
    medianSpread: number | null;
    pricedShare: number | null;
}

export function aggregateMetrics(markets: Market[]): AggregateMetrics {
    const active = markets.filter((market) => !market.status || ['active', 'open', 'initialized'].includes(market.status));
    const probabilities = active.map((market) => impliedProbability(market)).filter((value): value is number => value !== null);
    const spreads = active.map((market) => market.spread).filter((value): value is number => value !== null);
    const midpointOnly = active
        .filter((market) => market.probabilityMethod === 'yes_bid_ask_midpoint')
        .map((market) => impliedProbability(market))
        .filter((value): value is number => value !== null);
    return {
        activeMarkets: active.length,
        totalVolume: round(active.reduce((sum, market) => sum + (market.volume ?? 0), 0), 2),
        volume24h: round(active.reduce((sum, market) => sum + (market.volume24h ?? 0), 0), 2),
        openInterest: round(active.reduce((sum, market) => sum + (market.openInterest ?? 0), 0), 2),
        averageProbability: probabilities.length ? round(probabilities.reduce((a, b) => a + b, 0) / probabilities.length, 2) : null,
        avgProbabilityBasis: midpointOnly.length === probabilities.length && probabilities.length > 0 ? 'midpoint' : 'mixed',
        medianSpread: median(spreads),
        pricedShare: markets.length ? round((probabilities.length / markets.length) * 100, 1) : null,
    };
}

export function snapshotOf(snapshot: Snapshot) {
    return {
        markets: snapshot.markets,
        trades: snapshot.trades,
        candles: snapshot.candles,
    };
}
