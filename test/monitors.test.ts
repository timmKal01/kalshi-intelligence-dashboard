import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore, setStoreForTests } from '@/lib/store';
import { createMonitor, deleteMonitor, evaluateMonitors, listAlerts, listMonitors, updateMonitor } from '@/lib/data/monitors';
import type { Market, Snapshot } from '@/types';

function market(probability: number, overrides: Partial<Market> = {}): Market {
    return {
        rowType: 'market',
        source: 'test',
        marketTicker: 'KXA-1-YES',
        eventTicker: 'KXA-1',
        seriesTicker: 'KXA',
        title: 'Test market A',
        subtitle: null,
        category: 'Economics',
        seriesTags: [],
        status: 'active',
        result: null,
        yesBid: probability / 100 - 0.01,
        yesAsk: probability / 100 + 0.01,
        noBid: 0.6,
        noAsk: 0.62,
        lastPrice: null,
        impliedProbability: probability,
        probabilityMethod: 'reported_by_actor',
        spread: 0.02,
        volume: 1000,
        volume24h: 100,
        openInterest: 500,
        liquidity: { available: false },
        openTime: null,
        closeTime: '2027-06-01T00:00:00.000Z',
        expirationTime: null,
        latestExpirationTime: null,
        rulesPrimary: null,
        rulesSecondary: null,
        collectedAt: '2026-12-12T10:00:00.000Z',
        rawSourceUpdatedAt: null,
        ...overrides,
    };
}

function snapshot(probability: number, mode: 'live' | 'demo' = 'live'): Snapshot {
    const rows = [market(probability)];
    return {
        provenance: {
            mode,
            demoReason: mode === 'demo' ? 'test' : null,
            actorId: null,
            actorName: 'test',
            runId: 'run-1',
            datasetId: 'ds-1',
            runStartedAt: null,
            runFinishedAt: null,
            runStatus: 'SUCCEEDED',
            collectedAt: '2026-12-12T10:00:00.000Z',
            importedAt: '2026-12-12T10:00:00.000Z',
            itemCount: rows.length,
            fromActor: mode === 'live',
        },
        counts: { markets: 1, trades: 0, candles: 0, snapshots: 0, notes: 0, errors: 0, events: 1, categories: 1 },
        markets: rows,
        trades: [],
        candles: [],
        notes: [],
        errors: [],
        warnings: [],
    };
}

beforeEach(() => {
    setStoreForTests(new MemoryStore());
});

afterEach(() => {
    setStoreForTests(null);
});

describe('monitor store', () => {
    it('creates, updates and deletes a rule', async () => {
        const monitor = await createMonitor({
            name: 'Fed watch',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 5,
            direction: 'both',
            enabled: true,
        });
        expect((await listMonitors())).toHaveLength(1);

        const updated = await updateMonitor(monitor.id, { enabled: false });
        expect(updated?.enabled).toBe(false);

        expect(await deleteMonitor(monitor.id)).toBe(true);
        expect(await listMonitors()).toHaveLength(0);
    });
});

describe('evaluateMonitors', () => {
    it('stores a baseline on the first check and reports nothing', async () => {
        const monitor = await createMonitor({
            name: 'Move',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 1,
            direction: 'both',
            enabled: true,
        });
        const result = await evaluateMonitors(snapshot(40));
        expect(result.alerts).toHaveLength(0);
        expect(result.checked).toBe(1);
        const [stored] = await listMonitors();
        expect(stored.baseline?.['KXA-1-YES'].impliedProbability).toBe(40);
        expect(monitor.id).toBe(stored.id);
    });

    it('fires on a probability move after the baseline exists', async () => {
        await createMonitor({
            name: 'Move',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 5,
            direction: 'both',
            enabled: true,
        });
        await evaluateMonitors(snapshot(40));
        const result = await evaluateMonitors(snapshot(55));
        expect(result.alerts).toHaveLength(1);
        expect(result.alerts[0].observed).toBe(55);
        expect(result.alerts[0].message).toMatch(/up 15.00 points/);

        const stored = await listAlerts();
        expect(stored).toHaveLength(1);
        expect(stored[0].demo).toBe(false);
    });

    it('does not fire when the move is smaller than the threshold', async () => {
        await createMonitor({
            name: 'Move',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 5,
            direction: 'both',
            enabled: true,
        });
        await evaluateMonitors(snapshot(40));
        const result = await evaluateMonitors(snapshot(43));
        expect(result.alerts).toHaveLength(0);
    });

    it('respects the up only direction', async () => {
        await createMonitor({
            name: 'Up only',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 5,
            direction: 'up',
            enabled: true,
        });
        await evaluateMonitors(snapshot(60));
        const result = await evaluateMonitors(snapshot(40));
        expect(result.alerts).toHaveLength(0);
    });

    it('skips a disabled rule', async () => {
        await createMonitor({
            name: 'Off',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 1,
            direction: 'both',
            enabled: false,
        });
        const result = await evaluateMonitors(snapshot(40));
        expect(result.checked).toBe(0);
        expect(result.skipped).toBe(1);
    });

    it('marks alerts from a demo snapshot as demo', async () => {
        await createMonitor({
            name: 'Move',
            type: 'probability_move',
            tickers: ['KXA-1-YES'],
            threshold: 5,
            direction: 'both',
            enabled: true,
        });
        await evaluateMonitors(snapshot(40, 'demo'));
        const result = await evaluateMonitors(snapshot(60, 'demo'));
        expect(result.demo).toBe(true);
        expect(result.alerts[0].demo).toBe(true);
    });

    it('flags a large trade above the threshold', async () => {
        await createMonitor({
            name: 'Whale',
            type: 'large_trade',
            tickers: ['KXA-1-YES'],
            threshold: 1000,
            direction: 'both',
            enabled: true,
        });
        const withTrade = snapshot(40);
        withTrade.trades = [
            {
                rowType: 'trade',
                source: 'test',
                tradeId: 't1',
                marketTicker: 'KXA-1-YES',
                createdAt: '2026-12-12T09:59:00.000Z',
                yesPrice: 0.4,
                noPrice: 0.6,
                count: 2500,
                takerSide: 'yes',
                takerBookSide: 'ask',
                takerOutcomeSide: 'yes',
                isBlockTrade: true,
                collectedAt: '2026-12-12T10:00:00.000Z',
            },
        ];
        const result = await evaluateMonitors(withTrade);
        expect(result.alerts).toHaveLength(1);
        expect(result.alerts[0].observed).toBe(2500);
    });
});
