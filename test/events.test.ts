import { describe, expect, it } from 'vitest';
import { summariseEvents } from '@/lib/data/events';
import type { Market } from '@/types';

function build(ticker: string, event: string, overrides: Partial<Market> = {}): Market {
    return {
        rowType: 'market',
        source: 'test',
        marketTicker: ticker,
        eventTicker: event,
        seriesTicker: event.split('-')[0],
        title: `Market ${ticker}`,
        subtitle: null,
        category: 'Economics',
        seriesTags: [],
        status: 'active',
        result: null,
        yesBid: 0.4,
        yesAsk: 0.42,
        noBid: 0.58,
        noAsk: 0.6,
        lastPrice: 0.41,
        impliedProbability: 41,
        probabilityMethod: 'yes_bid_ask_midpoint',
        spread: 0.02,
        volume: 100,
        volume24h: 10,
        openInterest: 50,
        liquidity: { available: false },
        openTime: null,
        closeTime: '2027-01-30T00:00:00.000Z',
        expirationTime: null,
        latestExpirationTime: null,
        rulesPrimary: null,
        rulesSecondary: null,
        collectedAt: '2026-12-12T10:00:00.000Z',
        rawSourceUpdatedAt: null,
        ...overrides,
    };
}

describe('summariseEvents', () => {
    it('groups markets by event ticker and sums volume and open interest', () => {
        const events = summariseEvents([
            build('KXFED-27JAN-CUT25', 'KXFED-27JAN', { volume24h: 100, openInterest: 10, impliedProbability: 30 }),
            build('KXFED-27JAN-HOLD', 'KXFED-27JAN', { volume24h: 300, openInterest: 40, impliedProbability: 60 }),
            build('KXBTC-27JUN-150K', 'KXBTC-27JUN', { volume24h: 50, openInterest: 5, category: 'Crypto' }),
        ]);
        expect(events).toHaveLength(2);
        const fed = events[0];
        expect(fed.eventTicker).toBe('KXFED-27JAN');
        expect(fed.marketCount).toBe(2);
        expect(fed.volume24h).toBe(400);
        expect(fed.openInterest).toBe(50);
        expect(fed.medianProbability).toBe(45);
        expect(fed.topMarket?.ticker).toBe('KXFED-27JAN-HOLD');
        expect(fed.seriesTicker).toBe('KXFED');
    });

    it('skips rows with no event ticker instead of inventing one', () => {
        const events = summariseEvents([build('KXSOLO-1-YES', '', { eventTicker: null })]);
        expect(events).toHaveLength(0);
    });

    it('leaves the median null when no market in the event is priced', () => {
        const events = summariseEvents([
            build('KXA-1-YES', 'KXA-1', { impliedProbability: null, yesBid: null, yesAsk: null, lastPrice: null }),
            build('KXA-2-YES', 'KXA-1', { impliedProbability: null, yesBid: null, yesAsk: null, lastPrice: null }),
        ]);
        expect(events[0].medianProbability).toBeNull();
    });
});
