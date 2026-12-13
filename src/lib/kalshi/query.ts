import type { Market } from '@/types';
import { impliedProbability } from '@/lib/kalshi/metrics';

export type MarketSort = 'volume24h' | 'volume' | 'openInterest' | 'probability' | 'closeTime' | 'spread' | 'title';
export type SortDirection = 'asc' | 'desc';

export interface MarketQuery {
    q?: string;
    category?: string;
    status?: string;
    minProbability?: number;
    maxProbability?: number;
    minVolume?: number;
    minOpenInterest?: number;
    maxSpread?: number;
    sort?: MarketSort;
    dir?: SortDirection;
    page?: number;
    pageSize?: number;
}

export function searchText(market: Market): string {
    return [market.marketTicker, market.eventTicker, market.seriesTicker, market.title, market.subtitle, market.category, market.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
}

/**
 * Filters are conjunctive, and a market with a missing value never satisfies a
 * filter on that value: "at least 5% probability" excludes unquoted markets
 * instead of treating them as 0%.
 */
export function filterMarkets(markets: Market[], query: MarketQuery): Market[] {
    const term = query.q?.trim().toLowerCase();
    const category = query.category?.trim().toLowerCase();
    const status = query.status?.trim().toLowerCase();
    return markets.filter((market) => {
        if (term && !searchText(market).includes(term)) return false;
        if (category && (market.category ?? '').toLowerCase() !== category) return false;
        if (status && (market.status ?? '').toLowerCase() !== status) return false;
        const probability = impliedProbability(market);
        if (query.minProbability !== undefined && (probability === null || probability < query.minProbability)) return false;
        if (query.maxProbability !== undefined && (probability === null || probability > query.maxProbability)) return false;
        if (query.minVolume !== undefined && (market.volume ?? 0) < query.minVolume) return false;
        if (query.minOpenInterest !== undefined && (market.openInterest ?? 0) < query.minOpenInterest) return false;
        if (query.maxSpread !== undefined && (market.spread === null || market.spread > query.maxSpread)) return false;
        return true;
    });
}

export function sortMarkets(markets: Market[], sort: MarketSort = 'volume24h', dir: SortDirection = 'desc'): Market[] {
    const sign = dir === 'asc' ? 1 : -1;
    const value = (market: Market): number | string | null => {
        switch (sort) {
            case 'probability':
                return impliedProbability(market);
            case 'volume':
                return market.volume ?? null;
            case 'openInterest':
                return market.openInterest ?? null;
            case 'spread':
                return market.spread;
            case 'closeTime':
                return market.closeTime ? Date.parse(market.closeTime) : null;
            case 'title':
                return (market.title ?? market.marketTicker).toLowerCase();
            case 'volume24h':
            default:
                return market.volume24h ?? null;
        }
    };
    return [...markets].sort((a, b) => {
        const left = value(a);
        const right = value(b);
        // Missing values sort last in either direction.
        if (left === null && right === null) return 0;
        if (left === null) return 1;
        if (right === null) return -1;
        if (typeof left === 'string' || typeof right === 'string') return sign * String(left).localeCompare(String(right));
        return sign * (left - right);
    });
}

export interface Page<T> {
    rows: T[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}

export function paginate<T>(rows: T[], page = 1, pageSize = 25): Page<T> {
    const safeSize = Math.min(Math.max(1, Math.trunc(pageSize)), 200);
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / safeSize));
    const safePage = Math.min(Math.max(1, Math.trunc(page)), totalPages);
    const start = (safePage - 1) * safeSize;
    return { rows: rows.slice(start, start + safeSize), page: safePage, pageSize: safeSize, total, totalPages };
}

export function queryMarkets(markets: Market[], query: MarketQuery): Page<Market> {
    const filtered = sortMarkets(filterMarkets(markets, query), query.sort, query.dir);
    return paginate(filtered, query.page, query.pageSize);
}

const CSV_COLUMNS: Array<[string, (market: Market) => unknown]> = [
    ['marketTicker', (market) => market.marketTicker],
    ['eventTicker', (market) => market.eventTicker],
    ['seriesTicker', (market) => market.seriesTicker],
    ['title', (market) => market.title],
    ['category', (market) => market.category],
    ['status', (market) => market.status],
    ['yesBid', (market) => market.yesBid],
    ['yesAsk', (market) => market.yesAsk],
    ['noBid', (market) => market.noBid],
    ['noAsk', (market) => market.noAsk],
    ['lastPrice', (market) => market.lastPrice],
    ['impliedProbability', (market) => impliedProbability(market)],
    ['probabilityMethod', (market) => market.probabilityMethod],
    ['spread', (market) => market.spread],
    ['volume', (market) => market.volume],
    ['volume24h', (market) => market.volume24h],
    ['openInterest', (market) => market.openInterest],
    ['closeTime', (market) => market.closeTime],
    ['collectedAt', (market) => market.collectedAt],
];

const escapeCell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    const text = String(value).replaceAll('"', '""');
    return /[",\n]/.test(text) ? `"${text}"` : text;
};

export function marketsToCsv(markets: Market[]): string {
    const header = CSV_COLUMNS.map(([name]) => name).join(',');
    const lines = markets.map((market) => CSV_COLUMNS.map(([, read]) => escapeCell(read(market))).join(','));
    return [header, ...lines].join('\n');
}

export function uniqueValues(markets: Market[], field: 'category' | 'status'): string[] {
    return [...new Set(markets.map((market) => market[field]).filter((value): value is string => Boolean(value)))].sort();
}
