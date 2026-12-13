import type { Market } from '@/types';
import { impliedProbability, median } from '@/lib/kalshi/metrics';

export interface EventSummary {
    eventTicker: string;
    seriesTicker: string | null;
    category: string | null;
    marketCount: number;
    volume24h: number;
    volume: number;
    openInterest: number;
    topMarket: { ticker: string; title: string | null; probability: number | null } | null;
    medianProbability: number | null;
    closesAt: string | null;
    statuses: string[];
}

/** Events are derived from market rows, because the Actor's dataset never emits event rows. */
export function summariseEvents(markets: Market[]): EventSummary[] {
    const groups = new Map<string, Market[]>();
    for (const market of markets) {
        if (!market.eventTicker) continue;
        const list = groups.get(market.eventTicker) ?? [];
        list.push(market);
        groups.set(market.eventTicker, list);
    }
    const events: EventSummary[] = [];
    for (const [eventTicker, rows] of groups) {
        const sorted = [...rows].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
        const probabilities = rows.map(impliedProbability).filter((value): value is number => value !== null);
        const closes = rows
            .map((row) => row.closeTime)
            .filter((value): value is string => Boolean(value))
            .sort();
        events.push({
            eventTicker,
            seriesTicker: rows[0]?.seriesTicker ?? null,
            category: rows[0]?.category ?? null,
            marketCount: rows.length,
            volume24h: rows.reduce((sum, row) => sum + (row.volume24h ?? 0), 0),
            volume: rows.reduce((sum, row) => sum + (row.volume ?? 0), 0),
            openInterest: rows.reduce((sum, row) => sum + row.openInterest, 0),
            topMarket: sorted[0]
                ? { ticker: sorted[0].marketTicker, title: sorted[0].title, probability: impliedProbability(sorted[0]) }
                : null,
            medianProbability: median(probabilities),
            closesAt: closes[0] ?? null,
            statuses: [...new Set(rows.map((row) => row.status).filter((value): value is string => Boolean(value)))],
        });
    }
    return events.sort((a, b) => b.volume24h - a.volume24h);
}
