import { describe, expect, it } from 'vitest';
import {
    aggregateMetrics,
    approachingResolution,
    impliedProbability,
    mean,
    median,
    moversFromCandles,
    moversFromPrevious,
    percentChange,
    probabilityOfCandle,
    probabilitySeriesFromCandles,
    spreadOf,
    unusualActivity,
    yesMidpoint,
} from '@/lib/kalshi/metrics';
import type { Candle, Market } from '@/types';

function market(overrides: Partial<Market> = {}): Market {
    return {
        rowType: 'market',
        source: 'test',
        marketTicker: 'KXTEST-1-YES',
        eventTicker: 'KXTEST-1',
        seriesTicker: 'KXTEST',
        title: 'Test market',
        subtitle: null,
        category: 'Test',
        seriesTags: [],
        status: 'active',
        result: null,
        yesBid: 0.4,
        yesAsk: 0.44,
        noBid: 0.56,
        noAsk: 0.6,
        lastPrice: 0.42,
        impliedProbability: null,
        probabilityMethod: 'yes_bid_ask_midpoint',
        spread: 0.04,
        volume: 1000,
        volume24h: 100,
        openInterest: 500,
        liquidity: { available: false, measurement: 'not_collected' },
        openTime: null,
        closeTime: null,
        expirationTime: null,
        latestExpirationTime: null,
        rulesPrimary: null,
        rulesSecondary: null,
        collectedAt: '2026-12-12T10:00:00.000Z',
        rawSourceUpdatedAt: null,
        ...overrides,
    };
}

function candle(time: number, bidClose: number, askClose: number): Candle {
    return {
        rowType: 'candle',
        source: 'test',
        marketTicker: 'KXTEST-1-YES',
        seriesTicker: 'KXTEST',
        periodMinutes: 1440,
        endPeriodTs: time,
        time,
        price: { open: null, high: null, low: null, close: null, mean: null },
        yesBid: { open: bidClose, high: bidClose, low: bidClose, close: bidClose },
        yesAsk: { open: askClose, high: askClose, low: askClose, close: askClose },
        volume: 100,
        openInterest: 500,
        collectedAt: null,
    };
}

describe('probability helpers', () => {
    it('prefers a reported probability, then the midpoint, then the last trade', () => {
        expect(impliedProbability(market({ impliedProbability: 41 }))).toBe(41);
        expect(impliedProbability(market({ impliedProbability: null }))).toBe(42);
        expect(impliedProbability(market({ impliedProbability: null, yesBid: null, yesAsk: null, lastPrice: 0.37 }))).toBe(37);
        expect(impliedProbability(market({ impliedProbability: null, yesBid: null, yesAsk: null, lastPrice: null }))).toBeNull();
    });

    it('returns no midpoint when a side is missing or the book is crossed', () => {
        expect(yesMidpoint({ yesBid: null, yesAsk: 0.5 })).toBeNull();
        expect(yesMidpoint({ yesBid: 0.6, yesAsk: 0.5 })).toBeNull();
        expect(yesMidpoint({ yesBid: 0.2, yesAsk: 0.3 })).toBe(0.25);
    });

    it('never reports a negative spread', () => {
        expect(spreadOf({ yesBid: 0.6, yesAsk: 0.5 })).toBe(0);
        expect(spreadOf({ yesBid: null, yesAsk: 0.5 })).toBeNull();
    });

    it('takes the candle midpoint, then the trade close', () => {
        expect(probabilityOfCandle(candle(1, 0.2, 0.3))).toBe(25);
        const noBook = { ...candle(1, 0.2, 0.3), yesBid: { open: null, high: null, low: null, close: null }, yesAsk: { open: null, high: null, low: null, close: null }, price: { open: null, high: null, low: null, close: 0.5, mean: null } };
        expect(probabilityOfCandle(noBook)).toBe(50);
    });
});

describe('aggregates', () => {
    it('computes median and mean without letting missing values in', () => {
        expect(median([3, 1, 2])).toBe(2);
        expect(median([4, 1, 3, 2])).toBe(2.5);
        expect(median([])).toBeNull();
        expect(mean([2, 4])).toBe(3);
        expect(mean([])).toBeNull();
    });

    it('excludes closed markets from the active metrics', () => {
        const metrics = aggregateMetrics([
            market({ marketTicker: 'A', volume: 100, volume24h: 20, openInterest: 10 }),
            market({ marketTicker: 'B', status: 'closed', volume: 900, volume24h: 800, openInterest: 700 }),
        ]);
        expect(metrics.activeMarkets).toBe(1);
        expect(metrics.volume24h).toBe(20);
        expect(metrics.openInterest).toBe(10);
        expect(metrics.averageProbability).toBe(42);
        expect(metrics.avgProbabilityBasis).toBe('midpoint');
    });

    it('counts priced share against every market, not only active ones', () => {
        const metrics = aggregateMetrics([
            market({ marketTicker: 'A' }),
            market({ marketTicker: 'B', yesBid: null, yesAsk: null, lastPrice: null, impliedProbability: null }),
        ]);
        expect(metrics.pricedShare).toBe(50);
    });

    it('flags only markets with several times the median 24h volume', () => {
        const rows = [10, 12, 11, 9, 400].map((volume, index) => market({ marketTicker: `M${index}`, volume24h: volume }));
        const flagged = unusualActivity(rows);
        expect(flagged).toHaveLength(1);
        expect(flagged[0].volume24h).toBe(400);
    });

    it('finds markets closing inside the window and ignores already closed ones', () => {
        const now = Date.parse('2026-12-12T00:00:00Z');
        const rows = [
            market({ marketTicker: 'SOON', closeTime: '2026-12-14T00:00:00Z' }),
            market({ marketTicker: 'LATER', closeTime: '2027-02-14T00:00:00Z' }),
            market({ marketTicker: 'PAST', closeTime: '2026-12-01T00:00:00Z' }),
            market({ marketTicker: 'GONE', closeTime: '2026-12-14T00:00:00Z', status: 'settled' }),
        ];
        expect(approachingResolution(rows, 7, now).map((row) => row.marketTicker)).toEqual(['SOON']);
    });
});

describe('movers', () => {
    it('measures the first to last candle midpoint in points', () => {
        const candles = [candle(1000, 0.2, 0.4), candle(2000, 0.3, 0.3), candle(3000, 0.5, 0.5)];
        const movers = moversFromCandles(candles, [market()], 5);
        expect(movers).toHaveLength(1);
        expect(movers[0].from).toBe(30);
        expect(movers[0].to).toBe(50);
        expect(movers[0].change).toBe(20);
    });

    it('compares two imports of the same ticker', () => {
        const before = [market({ impliedProbability: 40 })];
        const after = [market({ impliedProbability: 47 })];
        const movers = moversFromPrevious(after, before, 5);
        expect(movers[0].change).toBe(7);
    });

    it('returns nothing when only one import exists', () => {
        expect(moversFromPrevious([market()], [], 5)).toHaveLength(0);
    });
});

describe('series', () => {
    it('buckets candle midpoints by day and skips unusable candles', () => {
        const day1 = Date.parse('2026-12-10T12:00:00Z') / 1000;
        const day2 = Date.parse('2026-12-11T12:00:00Z') / 1000;
        const series = probabilitySeriesFromCandles([candle(day1, 0.2, 0.4), candle(day2, 0.5, 0.5), candle(day2, 0.6, 0.6)]);
        expect(series).toHaveLength(2);
        expect(series[0]).toEqual({ t: '2026-12-10', probability: 30, count: 1 });
        expect(series[1]).toEqual({ t: '2026-12-11', probability: 55, count: 2 });
    });

    it('handles a zero baseline without inventing a percentage', () => {
        expect(percentChange(0, 10)).toBeNull();
        expect(percentChange(10, 15)).toBe(50);
        expect(percentChange(null, 15)).toBeNull();
    });
});
