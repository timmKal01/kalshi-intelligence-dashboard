import { describe, expect, it } from 'vitest';
import { buildSnapshot, normalizeMarket, normalizeTrade, normalizeCandle, seriesFromTicker } from '@/lib/kalshi/normalize';
import type { SnapshotProvenance } from '@/types';

const provenance: Omit<SnapshotProvenance, 'itemCount' | 'collectedAt' | 'importedAt'> = {
    mode: 'live',
    demoReason: null,
    actorId: 'lbzCz48GnHv30hs7W',
    actorName: 'kalshi-market-intelligence',
    runId: 'run-1',
    datasetId: 'ds-1',
    runStartedAt: '2026-12-12T10:00:00.000Z',
    runFinishedAt: '2026-12-12T10:01:00.000Z',
    runStatus: 'SUCCEEDED',
    fromActor: true,
};

describe('normalizeMarket', () => {
    it('reads the Actor row shape without changing the numbers', () => {
        const market = normalizeMarket({
            rowType: 'market',
            source: 'Kalshi',
            marketTicker: 'KXFED-27JAN-CUT25',
            eventTicker: 'KXFED-27JAN',
            seriesTicker: 'KXFED',
            title: 'Will the Fed cut 25bp in January 2027?',
            category: 'Economics',
            status: 'active',
            yesBid: 0.31,
            yesAsk: 0.33,
            noBid: 0.67,
            noAsk: 0.69,
            lastPrice: 0.32,
            impliedProbability: 32,
            probabilityMethod: 'yes_bid_ask_midpoint',
            spread: 0.02,
            volume: 120000,
            volume24h: 4200,
            openInterest: 98000,
            liquidity: { available: true, measurement: 'visible_orderbook_depth', yesBidContracts: 900 },
            collectedAt: '2026-12-12T10:00:30.000Z',
        });

        expect(market).not.toBeNull();
        expect(market!.impliedProbability).toBe(32);
        expect(market!.yesBid).toBe(0.31);
        expect(market!.spread).toBe(0.02);
        expect(market!.liquidity.available).toBe(true);
        expect(market!.seriesTicker).toBe('KXFED');
    });

    it('derives probability from the midpoint only when the Actor did not report one', () => {
        const market = normalizeMarket({ ticker: 'KXTEST-1-YES', yes_bid_dollars: '0.4000', yes_ask_dollars: '0.4400' });
        expect(market!.impliedProbability).toBe(42);
        expect(market!.probabilityMethod).toBe('yes_bid_ask_midpoint');
    });

    it('leaves probability null for a market with no quote and no trade', () => {
        const market = normalizeMarket({ ticker: 'KXQUIET-1-YES', volume: 0, open_interest: 0 });
        expect(market!.impliedProbability).toBeNull();
        expect(market!.yesBid).toBeNull();
        expect(market!.spread).toBeNull();
    });

    it('does not treat a missing liquidity block as available', () => {
        const market = normalizeMarket({ ticker: 'KXNOLIQ-1-YES' });
        expect(market!.liquidity.available).toBe(false);
        expect(market!.liquidity.measurement).toBe('not_collected');
    });

    it('rejects rows with no ticker', () => {
        expect(normalizeMarket({ title: 'no ticker' })).toBeNull();
        expect(normalizeMarket(null)).toBeNull();
    });
});

describe('normalizeTrade', () => {
    it('reads the raw Kalshi trade shape', () => {
        const trade = normalizeTrade({
            trade_id: 'abc',
            ticker: 'KXFED-27JAN-CUT25',
            created_time: '2026-12-12T09:00:00Z',
            yes_price_dollars: '0.3200',
            no_price_dollars: '0.6800',
            count_fp: '150.00',
            taker_side: 'yes',
            is_block_trade: false,
        });
        expect(trade!.marketTicker).toBe('KXFED-27JAN-CUT25');
        expect(trade!.yesPrice).toBe(0.32);
        expect(trade!.count).toBe(150);
        expect(trade!.isBlockTrade).toBe(false);
    });
});

describe('normalizeCandle', () => {
    it('reads OHLC legs and keeps the period timestamp', () => {
        const candle = normalizeCandle({
            end_period_ts: 1765540800,
            price: { open_dollars: '0.30', high_dollars: '0.34', low_dollars: '0.29', close_dollars: '0.33', mean_dollars: '0.31' },
            yes_bid: { close_dollars: '0.32' },
            yes_ask: { close_dollars: '0.34' },
            volume_fp: '1200.00',
            open_interest_fp: '9000.00',
            marketTicker: 'KXFED-27JAN-CUT25',
        });
        expect(candle!.time).toBe(1765540800);
        expect(candle!.price.close).toBe(0.33);
        expect(candle!.yesBid.close).toBe(0.32);
        expect(candle!.volume).toBe(1200);
        expect(candle!.openInterest).toBe(9000);
    });
});

describe('buildSnapshot', () => {
    it('routes rows by type and dedupes markets by freshest collection time', () => {
        const snapshot = buildSnapshot(
            [
                { rowType: 'market', marketTicker: 'A-1', volume: 10, collectedAt: '2026-12-12T08:00:00Z', impliedProbability: 10 },
                { rowType: 'market', marketTicker: 'A-1', volume: 20, collectedAt: '2026-12-12T09:00:00Z', impliedProbability: 20 },
                { rowType: 'trade', marketTicker: 'A-1', trade_id: 't1', count_fp: '5', created_time: '2026-12-12T09:30:00Z' },
                { rowType: 'candle', marketTicker: 'A-1', end_period_ts: 1765540800, volume_fp: '7' },
                { rowType: 'note', note: 'nothing matched' },
                { rowType: 'error', error: 'bad ticker', marketTicker: 'ZZZ' },
                { nonsense: true },
            ],
            provenance,
        );

        expect(snapshot.markets).toHaveLength(1);
        expect(snapshot.markets[0].volume).toBe(20);
        expect(snapshot.trades).toHaveLength(1);
        expect(snapshot.candles).toHaveLength(1);
        expect(snapshot.notes).toHaveLength(1);
        expect(snapshot.errors).toHaveLength(1);
        expect(snapshot.warnings.join(' ')).toMatch(/1 dataset rows were skipped/);
        expect(snapshot.counts.markets).toBe(1);
        expect(snapshot.counts.events).toBe(0);
    });
});

describe('seriesFromTicker', () => {
    it('takes the prefix before the first dash', () => {
        expect(seriesFromTicker('KXFED-27JAN-CUT25')).toBe('KXFED');
        expect(seriesFromTicker('NODASH')).toBeNull();
        expect(seriesFromTicker(null)).toBeNull();
    });
});
