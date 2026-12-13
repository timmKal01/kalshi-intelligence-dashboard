import { describe, expect, it } from 'vitest';
import { demoSnapshot } from '@/lib/demo/fixture';

const NOW = Date.parse('2026-12-12T12:00:00.000Z');

describe('demoSnapshot', () => {
    it('is deterministic for a fixed clock', () => {
        const first = demoSnapshot(NOW);
        const second = demoSnapshot(NOW);
        expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    });

    it('labels every row as demo and reports demo provenance', () => {
        const snapshot = demoSnapshot(NOW);
        expect(snapshot.provenance.mode).toBe('demo');
        expect(snapshot.provenance.fromActor).toBe(false);
        expect(snapshot.provenance.demoReason).toMatch(/APIFY_TOKEN/);
        expect(snapshot.markets.every((market) => market.source === 'demo')).toBe(true);
        expect(snapshot.trades.every((trade) => trade.source === 'demo')).toBe(true);
        expect(snapshot.notes[0].note).toMatch(/Demo mode/);
        expect(snapshot.warnings.join(' ')).toMatch(/Sample data/);
    });

    it('keeps counts consistent with the rows it returns', () => {
        const snapshot = demoSnapshot(NOW);
        expect(snapshot.counts.markets).toBe(snapshot.markets.length);
        expect(snapshot.counts.trades).toBe(snapshot.trades.length);
        expect(snapshot.counts.candles).toBe(snapshot.candles.length);
        expect(snapshot.counts.events).toBeGreaterThan(10);
        expect(snapshot.counts.categories).toBeGreaterThan(3);
        expect(snapshot.counts.snapshots).toBe(0);
    });

    it('produces prices inside the 0 to 100 percent range and two sided quotes', () => {
        const snapshot = demoSnapshot(NOW);
        for (const market of snapshot.markets) {
            expect(market.impliedProbability).not.toBeNull();
            expect(market.impliedProbability!).toBeGreaterThanOrEqual(0);
            expect(market.impliedProbability!).toBeLessThanOrEqual(100);
            expect(market.yesBid!).toBeLessThanOrEqual(market.yesAsk!);
            expect(market.spread!).toBeGreaterThanOrEqual(0);
        }
    });

    it('gives candles in ascending time order per market', () => {
        const snapshot = demoSnapshot(NOW);
        const byMarket = new Map<string, number[]>();
        for (const candle of snapshot.candles) {
            const list = byMarket.get(candle.marketTicker) ?? [];
            list.push(candle.time);
            byMarket.set(candle.marketTicker, list);
        }
        expect(byMarket.size).toBeGreaterThan(0);
        for (const times of byMarket.values()) {
            const sorted = [...times].sort((a, b) => a - b);
            expect(times).toEqual(sorted);
        }
    });
});
