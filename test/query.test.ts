import { describe, expect, it } from 'vitest';
import { filterMarkets, marketsToCsv, paginate, queryMarkets, sortMarkets, uniqueValues, type MarketQuery } from '@/lib/kalshi/query';
import type { Market } from '@/types';

function build(overrides: Partial<Market> = {}): Market {
    return {
        rowType: 'market',
        source: 'test',
        marketTicker: 'KXTEST-1-YES',
        eventTicker: 'KXTEST-1',
        seriesTicker: 'KXTEST',
        title: 'Test market',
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

const rows: Market[] = [
    build({ marketTicker: 'KXA-1-YES', title: 'Fed cuts in January', volume24h: 500, impliedProbability: 62, category: 'Economics' }),
    build({ marketTicker: 'KXB-1-YES', title: 'Bitcoin above 150k', volume24h: 50, impliedProbability: 12, category: 'Crypto' }),
    build({ marketTicker: 'KXC-1-YES', title: 'No quote market', volume24h: 0, impliedProbability: null, yesBid: null, yesAsk: null, lastPrice: null, spread: null, status: 'closed' }),
];

describe('filterMarkets', () => {
    it('matches the search term against ticker, title and event', () => {
        expect(filterMarkets(rows, { q: 'bitcoin' }).map((row) => row.marketTicker)).toEqual(['KXB-1-YES']);
        expect(filterMarkets(rows, { q: 'kxc' }).map((row) => row.marketTicker)).toEqual(['KXC-1-YES']);
    });

    it('excludes a market with no probability when filtering on probability', () => {
        const result = filterMarkets(rows, { minProbability: 0 });
        expect(result.map((row) => row.marketTicker)).not.toContain('KXC-1-YES');
    });

    it('excludes a market with no spread when filtering on spread', () => {
        expect(filterMarkets(rows, { maxSpread: 0.5 }).map((row) => row.marketTicker)).not.toContain('KXC-1-YES');
    });

    it('combines filters conjunctively', () => {
        const query: MarketQuery = { category: 'Economics', minVolume: 100, maxProbability: 70 };
        expect(filterMarkets(rows, query)).toHaveLength(1);
    });
});

describe('sortMarkets', () => {
    it('sorts by 24h volume descending by default', () => {
        expect(sortMarkets(rows, 'volume24h', 'desc').map((row) => row.marketTicker)).toEqual(['KXA-1-YES', 'KXB-1-YES', 'KXC-1-YES']);
    });

    it('keeps missing values last in both directions', () => {
        expect(sortMarkets(rows, 'probability', 'asc').at(-1)?.marketTicker).toBe('KXC-1-YES');
        expect(sortMarkets(rows, 'probability', 'desc').at(-1)?.marketTicker).toBe('KXC-1-YES');
    });
});

describe('paginate', () => {
    it('clamps the page size and page number', () => {
        const page = paginate(Array.from({ length: 60 }, (_, index) => index), 1, 500);
        expect(page.pageSize).toBe(200);
        expect(page.rows).toHaveLength(60);

        const outOfRange = paginate(Array.from({ length: 30 }, (_, index) => index), 99, 10);
        expect(outOfRange.page).toBe(3);
        expect(outOfRange.rows).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
    });
});

describe('queryMarkets', () => {
    it('filters, sorts and paginates in one pass', () => {
        const result = queryMarkets(rows, { category: 'Economics', sort: 'volume24h', pageSize: 1 });
        expect(result.total).toBe(2);
        expect(result.rows).toHaveLength(1);
        expect(result.rows[0].marketTicker).toBe('KXA-1-YES');
    });
});

describe('marketsToCsv', () => {
    it('escapes commas and quotes and keeps empty cells empty', () => {
        const csv = marketsToCsv([build({ title: 'A title, with "quotes"' }), build({ marketTicker: 'KXNONE-1-YES', title: null })]);
        const lines = csv.split('\n');
        expect(lines[0]).toContain('marketTicker');
        expect(lines[1]).toContain('"A title, with ""quotes"""');
        expect(lines[2].split(',')[3]).toBe('');
    });
});

describe('uniqueValues', () => {
    it('lists distinct non empty values, sorted', () => {
        expect(uniqueValues(rows, 'category')).toEqual(['Crypto', 'Economics']);
        expect(uniqueValues(rows, 'status')).toEqual(['active', 'closed']);
    });
});
