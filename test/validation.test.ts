import { describe, expect, it } from 'vitest';
import { formatZodError, marketInputSchema, marketQuerySchema, monitorBodySchema, tradesQuerySchema, watchlistBodySchema } from '@/lib/validation';

describe('marketInputSchema', () => {
    it('fills the documented defaults for an empty input', () => {
        const parsed = marketInputSchema.parse({});
        expect(parsed.mode).toBe('discovery');
        expect(parsed.marketStatus).toBe('open');
        expect(parsed.sortBy).toBe('volume_24h');
        expect(parsed.maxMarkets).toBe(200);
        expect(parsed.includeTrades).toBe(false);
        expect(parsed.snapshotEnabled).toBe(true);
        expect(parsed.outputFormat).toBe('json');
    });

    it('requires tickers for ticker and history modes', () => {
        expect(marketInputSchema.safeParse({ mode: 'ticker' }).success).toBe(false);
        expect(marketInputSchema.safeParse({ mode: 'history' }).success).toBe(false);
        expect(marketInputSchema.safeParse({ mode: 'ticker', tickers: ['KXFED-27JAN-CUT25'] }).success).toBe(true);
    });

    it('requires an event ticker for event mode and a series ticker for series mode', () => {
        expect(marketInputSchema.safeParse({ mode: 'event' }).success).toBe(false);
        expect(marketInputSchema.safeParse({ mode: 'series' }).success).toBe(false);
        expect(marketInputSchema.safeParse({ mode: 'event', eventTickers: ['KXFED-27JAN'] }).success).toBe(true);
        expect(marketInputSchema.safeParse({ mode: 'series', seriesTickers: ['KXFED'] }).success).toBe(true);
    });

    it('rejects an invalid history date', () => {
        const result = marketInputSchema.safeParse({ mode: 'history', tickers: ['A-1'], historyStart: 'not a date' });
        expect(result.success).toBe(false);
        if (!result.success) expect(formatZodError(result.error)).toContain('ISO');
    });

    it('caps the number of monitor cycles in one run', () => {
        const result = marketInputSchema.safeParse({ mode: 'monitor', monitorIntervalSeconds: 60, monitorDurationMinutes: 1440 });
        expect(result.success).toBe(false);
    });

    it('rejects an unknown mode', () => {
        expect(marketInputSchema.safeParse({ mode: 'guess' }).success).toBe(false);
    });
});

describe('marketQuerySchema', () => {
    it('coerces numeric query strings and ignores empty ones', () => {
        const parsed = marketQuerySchema.parse({ page: '3', pageSize: '50', minProbability: '10' });
        expect(parsed.page).toBe(3);
        expect(parsed.pageSize).toBe(50);
        expect(parsed.minProbability).toBe(10);
        expect(marketQuerySchema.parse({}).page).toBeUndefined();
        expect(marketQuerySchema.parse({ minProbability: '' }).minProbability).toBeUndefined();
    });

    it('rejects a non numeric page', () => {
        expect(marketQuerySchema.safeParse({ page: 'abc' }).success).toBe(false);
    });

    it('rejects a page size above the cap', () => {
        expect(marketQuerySchema.safeParse({ pageSize: '500' }).success).toBe(false);
    });

    it('rejects an unknown sort key', () => {
        expect(marketQuerySchema.safeParse({ sort: 'random' }).success).toBe(false);
    });
});

describe('tradesQuerySchema', () => {
    it('accepts an empty query and validates the block flag', () => {
        expect(tradesQuerySchema.parse({}).ticker).toBeUndefined();
        expect(tradesQuerySchema.safeParse({ blockOnly: 'yes' }).success).toBe(false);
        expect(tradesQuerySchema.safeParse({ blockOnly: 'true' }).success).toBe(true);
    });
});

describe('watchlistBodySchema', () => {
    it('defaults the ticker list and rejects an empty name', () => {
        expect(watchlistBodySchema.parse({ name: 'Fed' }).tickers).toEqual([]);
        expect(watchlistBodySchema.safeParse({ name: '   ' }).success).toBe(false);
    });
});

describe('monitorBodySchema', () => {
    it('defaults direction and enabled, and rejects an unknown type', () => {
        const parsed = monitorBodySchema.parse({ name: 'Rule', type: 'probability_move', threshold: 3 });
        expect(parsed.direction).toBe('both');
        expect(parsed.enabled).toBe(true);
        expect(monitorBodySchema.safeParse({ name: 'Rule', type: 'vibes', threshold: 3 }).success).toBe(false);
    });
});
