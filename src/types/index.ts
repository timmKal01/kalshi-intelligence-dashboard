/**
 * The data contract of this app is the Actor's dataset, not Kalshi directly.
 * These types describe the normalized rows the Actor already returns, plus the
 * fields the dashboard derives from them. Nothing here is guessed: every field
 * name below exists in the Actor's output or is computed in src/lib/kalshi.
 */

export type RowType = 'market' | 'trade' | 'candle' | 'snapshot' | 'note' | 'error';

export type DataMode = 'live' | 'demo';

export interface Liquidity {
    available: boolean;
    measurement?: string;
    reason?: string;
    message?: string;
    note?: string;
    yesBidLevels?: number;
    noBidLevels?: number;
    yesBidContracts?: number;
    noBidContracts?: number;
    yesBidNotional?: number;
    noBidNotional?: number;
}

export interface FeeDetail {
    available: boolean;
    reason?: string;
    feeType?: string;
    feeMultiplier?: number;
    price?: number;
    priceBasis?: string;
    takerFeePerContract?: number;
    makerFeePerContract?: number;
    takerFeePer100?: number;
    makerFeePer100?: number;
    formula?: string;
    effectiveDate?: string;
    curve?: Array<{ price: number; takerFeePerContract: number; makerFeePerContract: number }>;
}

export interface SettlementSource {
    name?: string;
    url?: string;
    [key: string]: unknown;
}

export interface Market {
    rowType: 'market' | 'snapshot';
    source: string;
    marketTicker: string;
    eventTicker: string | null;
    seriesTicker: string | null;
    title: string | null;
    subtitle: string | null;
    category: string | null;
    seriesTags: string[];
    status: string | null;
    result: string | null;
    yesBid: number | null;
    yesAsk: number | null;
    noBid: number | null;
    noAsk: number | null;
    lastPrice: number | null;
    impliedProbability: number | null;
    probabilityMethod: string | null;
    spread: number | null;
    volume: number;
    volume24h: number | null;
    openInterest: number;
    liquidity: Liquidity;
    openTime: string | null;
    closeTime: string | null;
    expirationTime: string | null;
    latestExpirationTime: string | null;
    rulesPrimary: string | null;
    rulesSecondary: string | null;
    collectedAt: string;
    rawSourceUpdatedAt: string | null;
    fees?: FeeDetail | null;
    settlementSources?: SettlementSource[] | null;
    /** Present on monitor-mode rows only. */
    snapshotCycle?: number;
}

export interface Trade {
    rowType: 'trade';
    source: string;
    tradeId: string;
    marketTicker: string;
    createdAt: string | null;
    yesPrice: number | null;
    noPrice: number | null;
    count: number | null;
    takerSide: string | null;
    takerBookSide: string | null;
    takerOutcomeSide: string | null;
    isBlockTrade: boolean;
    collectedAt: string | null;
}

export interface Candle {
    rowType: 'candle';
    source: string;
    marketTicker: string;
    seriesTicker: string | null;
    periodMinutes: number;
    endPeriodTs: number;
    /** Unix seconds. */
    time: number;
    price: { open: number | null; high: number | null; low: number | null; close: number | null; mean: number | null };
    yesBid: { open: number | null; high: number | null; low: number | null; close: number | null };
    yesAsk: { open: number | null; high: number | null; low: number | null; close: number | null };
    volume: number;
    openInterest: number;
    collectedAt: string | null;
}

export interface NoteRow {
    rowType: 'note' | 'error';
    note?: string;
    error?: string;
    hint?: string;
    marketTicker?: string | null;
    eventTicker?: string | null;
    seriesTicker?: string | null;
    mode?: string;
    collectedAt?: string;
    source?: string;
}

export interface SnapshotProvenance {
    mode: DataMode;
    /** Human readable reason the app is in demo mode, or null when live. */
    demoReason: string | null;
    actorId: string | null;
    actorName: string | null;
    runId: string | null;
    datasetId: string | null;
    runStartedAt: string | null;
    runFinishedAt: string | null;
    runStatus: string | null;
    collectedAt: string;
    importedAt: string;
    itemCount: number;
    /** True when the rows came from the Actor's dataset; false for the bundled sample. */
    fromActor: boolean;
}

export interface SnapshotCounts {
    markets: number;
    trades: number;
    candles: number;
    snapshots: number;
    notes: number;
    errors: number;
    events: number;
    categories: number;
}

export interface Snapshot {
    provenance: SnapshotProvenance;
    counts: SnapshotCounts;
    markets: Market[];
    trades: Trade[];
    candles: Candle[];
    notes: NoteRow[];
    errors: NoteRow[];
    warnings: string[];
}

export interface MarketInput {
    mode: 'discovery' | 'event' | 'series' | 'ticker' | 'trades' | 'history' | 'monitor';
    marketStatus?: 'all' | 'unopened' | 'open' | 'closed' | 'settled';
    sortBy?: 'volume_24h' | 'volume' | 'open_interest' | 'close_time' | 'none';
    categories?: string[];
    keywords?: string[];
    tickers?: string[];
    eventTickers?: string[];
    seriesTickers?: string[];
    minVolume?: number;
    minOpenInterest?: number;
    maxSpread?: number;
    onlyPriced?: boolean;
    includeOrderbook?: boolean;
    orderbookDepth?: number;
    includeFees?: boolean;
    includeFeeCurve?: boolean;
    includeSettlementSources?: boolean;
    includeTrades?: boolean;
    tradesPerMarket?: number;
    includeHistoricalCandles?: boolean;
    candlePeriodMinutes?: number;
    historyStart?: string;
    historyEnd?: string;
    snapshotEnabled?: boolean;
    monitorIntervalSeconds?: number;
    monitorDurationMinutes?: number;
    maxMarkets?: number;
    maxPages?: number;
    pageSize?: number;
    requestDelayMs?: number;
    maxRetries?: number;
    outputFormat?: 'json' | 'csv' | 'both';
}

export interface ActorRun {
    id: string;
    actId: string;
    status: 'READY' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMING-OUT' | 'TIMED-OUT' | 'ABORTING' | 'ABORTED' | string;
    startedAt: string | null;
    finishedAt: string | null;
    defaultDatasetId: string | null;
    defaultKeyValueStoreId: string | null;
    buildNumber: string | null;
    stats?: { durationMillis?: number; itemCount?: number };
    usageTotalUsd?: number | null;
    errorMessage?: string | null;
}

export interface Watchlist {
    id: string;
    name: string;
    tickers: string[];
    createdAt: string;
    updatedAt: string;
}

export type MonitorRuleType =
    | 'probability_move'
    | 'volume_change'
    | 'spread_change'
    | 'large_trade'
    | 'approaching_expiry';

export interface MonitorBaselineEntry {
    impliedProbability: number | null;
    volume: number;
    spread: number | null;
    checkedAt: string;
}

export interface MonitorRule {
    id: string;
    name: string;
    type: MonitorRuleType;
    tickers: string[];
    /** Absolute change, in percentage points for probability and spread, contracts for volume, contracts for trades. */
    threshold: number;
    direction: 'up' | 'down' | 'both';
    enabled: boolean;
    createdAt: string;
    updatedAt: string;
    lastCheckedAt?: string | null;
    baseline?: Record<string, MonitorBaselineEntry>;
}

export interface Alert {
    id: string;
    ruleId: string;
    ruleName: string;
    type: MonitorRuleType;
    ticker: string;
    message: string;
    observed: number | null;
    threshold: number;
    at: string;
    demo: boolean;
}

export interface OrderBookLevel {
    price: number;
    quantity: number;
}

export interface OrderBookView {
    ticker: string;
    source: 'actor_aggregate' | 'kalshi_public_orderbook' | 'unavailable';
    message: string;
    yesBids: OrderBookLevel[];
    noBids: OrderBookLevel[];
    bestYesBid: number | null;
    bestYesAsk: number | null;
    bestNoBid: number | null;
    bestNoAsk: number | null;
    spread: number | null;
    totals: { yesContracts: number | null; noContracts: number | null; yesNotional: number | null; noNotional: number | null };
}

export interface Overview {
    provenance: SnapshotProvenance;
    counts: SnapshotCounts;
    metrics: {
        activeMarkets: number;
        totalVolume: number;
        volume24h: number;
        openInterest: number;
        averageProbability: number | null;
        avgProbabilityBasis: 'midpoint' | 'mixed';
        monitored: number;
        watchlistMarkets: number;
        unusualActivity: number;
        recentlyListed: number;
        approachingResolution: number;
        medianSpread: number | null;
        pricedShare: number | null;
    };
    probabilitySeries: Array<{ t: string; probability: number | null; count: number }>;
    volumeSeries: Array<{ t: string; volume: number }>;
    topByVolume: Array<Pick<Market, 'marketTicker' | 'title' | 'category' | 'volume' | 'impliedProbability' | 'spread' | 'status'>>;
    topMovers: Array<{ ticker: string; title: string; change: number; from: number | null; to: number | null }>;
    topByOpenInterest: Array<Pick<Market, 'marketTicker' | 'title' | 'openInterest' | 'category'>>;
    recentlyUpdated: Array<Pick<Market, 'marketTicker' | 'title' | 'collectedAt' | 'rawSourceUpdatedAt' | 'status'>>;
    runs: ActorRun[];
    lastRun: ActorRun | null;
    notes: string[];
    warnings: string[];
}

export interface ApiEnvelope<T> {
    ok: boolean;
    data?: T;
    error?: { message: string; code?: string; details?: unknown };
}
