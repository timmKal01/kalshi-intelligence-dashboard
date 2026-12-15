import type { Market, Overview } from '@/types';
import {
    aggregateMetrics,
    approachingResolution,
    impliedProbability,
    moversFromCandles,
    moversFromPrevious,
    probabilitySeriesFromCandles,
    probabilitySeriesFromSnapshots,
    recentlyListed,
    unusualActivity,
    volumeSeriesFromCandles,
} from '@/lib/kalshi/metrics';
import { loadRuns, loadSnapshot, readPreviousMarkets } from '@/lib/data/snapshot-service';
import { listMonitors } from '@/lib/data/monitors';
import { watchlistTickers } from '@/lib/data/watchlists';

function top<T>(rows: T[], compare: (a: T, b: T) => number, count: number): T[] {
    return [...rows].sort(compare).slice(0, count);
}

export async function buildOverview(userId: string): Promise<Overview> {
    const [snapshot, watch, monitors, runResult, previous] = await Promise.all([
        loadSnapshot(),
        watchlistTickers(userId),
        listMonitors(userId),
        loadRuns(6),
        readPreviousMarkets(),
    ]);

    const markets = snapshot.markets;
    const metrics = aggregateMetrics(markets);
    const unusual = unusualActivity(markets);
    const listed = recentlyListed(markets);
    const closing = approachingResolution(markets);
    const watchSet = new Set(watch.tickers);

    const candleSeries = probabilitySeriesFromCandles(snapshot.candles);
    const snapshotSeries = probabilitySeriesFromSnapshots(markets);
    const probabilitySeries = candleSeries.length ? candleSeries : snapshotSeries.length > 1 ? snapshotSeries : [];

    const candleMovers = moversFromCandles(snapshot.candles, markets, 8);
    const previousMovers = previous?.length ? moversFromPrevious(markets, previous, 8) : [];

    const pick = (market: Market) => ({
        marketTicker: market.marketTicker,
        title: market.title,
        category: market.category,
        volume: market.volume,
        impliedProbability: impliedProbability(market),
        spread: market.spread,
        status: market.status,
    });

    return {
        provenance: snapshot.provenance,
        counts: snapshot.counts,
        metrics: {
            ...metrics,
            monitored: monitors.filter((monitor) => monitor.enabled).length,
            watchlistMarkets: markets.filter((market) => watchSet.has(market.marketTicker)).length,
            unusualActivity: unusual.length,
            recentlyListed: listed.length,
            approachingResolution: closing.length,
        },
        probabilitySeries,
        volumeSeries: volumeSeriesFromCandles(snapshot.candles),
        topByVolume: top(markets, (a, b) => (b.volume24h ?? b.volume) - (a.volume24h ?? a.volume), 8).map(pick),
        topMovers: candleMovers.length ? candleMovers : previousMovers,
        topByOpenInterest: top(markets, (a, b) => b.openInterest - a.openInterest, 8).map((market) => ({
            marketTicker: market.marketTicker,
            title: market.title,
            openInterest: market.openInterest,
            category: market.category,
        })),
        recentlyUpdated: top(
            markets,
            (a, b) => String(b.rawSourceUpdatedAt ?? b.collectedAt).localeCompare(String(a.rawSourceUpdatedAt ?? a.collectedAt)),
            8,
        ).map((market) => ({
            marketTicker: market.marketTicker,
            title: market.title,
            collectedAt: market.collectedAt,
            rawSourceUpdatedAt: market.rawSourceUpdatedAt,
            status: market.status,
        })),
        runs: runResult.runs,
        lastRun: runResult.runs[0] ?? null,
        notes: snapshot.notes.map((note) => note.note ?? '').filter(Boolean),
        warnings: [
            ...snapshot.warnings,
            ...(runResult.error ? [`Actor runs unavailable: ${runResult.error}`] : []),
            ...(snapshot.markets.length === 0
                ? ['No market rows in the current snapshot. Import a run from the Runs page, or start one.']
                : []),
        ],
    };
}
