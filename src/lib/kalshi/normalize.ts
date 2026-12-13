import type {
    Candle,
    Liquidity,
    Market,
    NoteRow,
    Snapshot,
    SnapshotCounts,
    SnapshotProvenance,
    Trade,
} from '@/types';

const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** First value that parses as a finite number, or null. Never coerces a missing value to zero. */
export function num(...values: unknown[]): number | null {
    for (const value of values) {
        if (value === undefined || value === null || value === '') continue;
        const parsed = typeof value === 'number' ? value : Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

/** Kalshi's `*_dollars` fields are strings such as "0.0300". */
export function dollars(...values: unknown[]): number | null {
    return num(...values);
}

/** Older Kalshi payloads quote integer cents. */
export function centsToDollars(value: unknown): number | null {
    const parsed = num(value);
    return parsed === null ? null : parsed / 100;
}

export function round(value: number, places = 6): number {
    const factor = 10 ** places;
    return Math.round(value * factor) / factor;
}

function pickPrice(raw: Record<string, unknown>, key: string): number | null {
    const direct = raw[key];
    if (isNum(direct)) return direct;
    const dollarsValue = raw[`${key}_dollars`];
    if (dollarsValue !== undefined) return num(dollarsValue);
    const centsValue = raw[`${key}_cents`] ?? raw[key];
    if (isNum(centsValue)) return centsValue / 100;
    return null;
}

/** Reads a candle leg such as `yes_bid` which may be a number or an OHLC object. */
function candleLeg(value: unknown): Candle['yesBid'] {
    if (isNum(value)) return { open: value, high: value, low: value, close: value };
    if (value && typeof value === 'object') {
        const leg = value as Record<string, unknown>;
        const read = (field: string) => num(leg[`${field}_dollars`], leg[field]);
        return { open: read('open'), high: read('high'), low: read('low'), close: read('close') };
    }
    return { open: null, high: null, low: null, close: null };
}

function candlePrice(value: unknown): Candle['price'] {
    if (isNum(value)) return { open: value, high: value, low: value, close: value, mean: value };
    if (value && typeof value === 'object') {
        const leg = value as Record<string, unknown>;
        const read = (field: string) => num(leg[`${field}_dollars`], leg[field]);
        return { open: read('open'), high: read('high'), low: read('low'), close: read('close'), mean: read('mean') };
    }
    return { open: null, high: null, low: null, close: null, mean: null };
}

const NOT_COLLECTED: Liquidity = {
    available: false,
    measurement: 'not_collected',
    note: 'Order-book depth was not part of this run.',
};

function liquidityOf(raw: Record<string, unknown>): Liquidity {
    const value = raw.liquidity;
    if (value && typeof value === 'object') return value as Liquidity;
    return { ...NOT_COLLECTED };
}

export function seriesFromTicker(ticker: string | null | undefined): string | null {
    const text = String(ticker ?? '');
    const dash = text.indexOf('-');
    return dash > 0 ? text.slice(0, dash) : null;
}

/**
 * One Actor market row, or one raw Kalshi market object, into the app model.
 * The Actor already normalizes prices to dollars and probability to percent, so
 * those values are trusted; the fallbacks only run for raw rows.
 */
export function normalizeMarket(raw: unknown, collectedAt?: string): Market | null {
    if (!raw || typeof raw !== 'object') return null;
    const row = raw as Record<string, unknown>;
    const ticker = String(row.marketTicker ?? row.ticker ?? '').trim();
    if (!ticker) return null;

    const yesBid = isNum(row.yesBid) ? row.yesBid : pickPrice(row, 'yes_bid');
    const yesAsk = isNum(row.yesAsk) ? row.yesAsk : pickPrice(row, 'yes_ask');
    const noBid = isNum(row.noBid) ? row.noBid : pickPrice(row, 'no_bid');
    const noAsk = isNum(row.noAsk) ? row.noAsk : pickPrice(row, 'no_ask');
    const lastPrice = isNum(row.lastPrice) ? row.lastPrice : pickPrice(row, 'last_price');

    const given = num(row.impliedProbability);
    const midpoint = yesBid !== null && yesAsk !== null ? (yesBid + yesAsk) / 2 : null;
    const fallbackQuote = midpoint ?? lastPrice ?? yesBid ?? yesAsk;
    const probability = given !== null ? given : fallbackQuote === null ? null : round(fallbackQuote * 100, 4);
    const probabilityMethod = String(
        row.probabilityMethod ??
            (given !== null
                ? 'reported_by_actor'
                : midpoint !== null
                  ? 'yes_bid_ask_midpoint'
                  : lastPrice !== null
                    ? 'last_traded_price'
                    : 'best_available_yes_quote'),
    );
    const spread = num(row.spread) ?? (yesBid !== null && yesAsk !== null ? round(Math.max(0, yesAsk - yesBid)) : null);

    return {
        rowType: row.rowType === 'snapshot' ? 'snapshot' : 'market',
        source: String(row.source ?? 'Kalshi'),
        marketTicker: ticker,
        eventTicker: (row.eventTicker as string) ?? (row.event_ticker as string) ?? null,
        seriesTicker: (row.seriesTicker as string) ?? (row.series_ticker as string) ?? seriesFromTicker(ticker),
        title: (row.title as string) ?? null,
        subtitle: (row.subtitle as string) ?? null,
        category: (row.category as string) ?? (row._seriesCategory as string) ?? null,
        seriesTags: Array.isArray(row.seriesTags) ? (row.seriesTags as string[]) : Array.isArray(row.tags) ? (row.tags as string[]) : [],
        status: (row.status as string) ?? null,
        result: row.result ? String(row.result) : null,
        yesBid,
        yesAsk,
        noBid,
        noAsk,
        lastPrice,
        impliedProbability: probability,
        probabilityMethod,
        spread,
        volume: num(row.volume, row.volume_fp, row.volume_24h_fp) ?? 0,
        volume24h: num(row.volume24h, row.volume_24h_fp, row.volume_24h),
        openInterest: num(row.openInterest, row.open_interest_fp, row.open_interest) ?? 0,
        liquidity: liquidityOf(row),
        openTime: (row.openTime as string) ?? (row.open_time as string) ?? null,
        closeTime: (row.closeTime as string) ?? (row.close_time as string) ?? null,
        expirationTime: (row.expirationTime as string) ?? (row.expiration_time as string) ?? null,
        latestExpirationTime: (row.latestExpirationTime as string) ?? (row.latest_expiration_time as string) ?? null,
        rulesPrimary: (row.rulesPrimary as string) ?? (row.rules_primary as string) ?? null,
        rulesSecondary: (row.rulesSecondary as string) ?? (row.rules_secondary as string) ?? null,
        collectedAt: collectedAt ?? (row.collectedAt as string) ?? new Date().toISOString(),
        rawSourceUpdatedAt: (row.rawSourceUpdatedAt as string) ?? (row.updated_time as string) ?? null,
        fees: (row.fees as Market['fees']) ?? null,
        settlementSources: Array.isArray(row.settlementSources) ? (row.settlementSources as Market['settlementSources']) : null,
        ...(isNum(row.snapshotCycle) ? { snapshotCycle: row.snapshotCycle } : {}),
    };
}

export function normalizeTrade(raw: unknown): Trade | null {
    if (!raw || typeof raw !== 'object') return null;
    const row = raw as Record<string, unknown>;
    const ticker = String(row.marketTicker ?? row.ticker ?? '').trim();
    if (!ticker) return null;
    const id = String(row.tradeId ?? row.trade_id ?? `${ticker}-${row.created_time ?? row.createdAt ?? ''}-${row.count_fp ?? row.count ?? ''}`);
    return {
        rowType: 'trade',
        source: String(row.source ?? 'Kalshi'),
        tradeId: id,
        marketTicker: ticker,
        createdAt: (row.createdAt as string) ?? (row.created_time as string) ?? null,
        yesPrice: isNum(row.yesPrice) ? row.yesPrice : pickPrice(row, 'yes_price'),
        noPrice: isNum(row.noPrice) ? row.noPrice : pickPrice(row, 'no_price'),
        count: num(row.count, row.count_fp),
        takerSide: (row.takerSide as string) ?? (row.taker_side as string) ?? null,
        takerBookSide: (row.takerBookSide as string) ?? (row.taker_book_side as string) ?? null,
        takerOutcomeSide: (row.takerOutcomeSide as string) ?? (row.taker_outcome_side as string) ?? null,
        isBlockTrade: Boolean(row.isBlockTrade ?? row.is_block_trade ?? false),
        collectedAt: (row.collectedAt as string) ?? null,
    };
}

export function normalizeCandle(raw: unknown): Candle | null {
    if (!raw || typeof raw !== 'object') return null;
    const row = raw as Record<string, unknown>;
    const ticker = String(row.marketTicker ?? row.ticker ?? '').trim();
    const endPeriodTs = num(row.endPeriodTs, row.end_period_ts, row.ts, row.time);
    if (!ticker || endPeriodTs === null) return null;
    return {
        rowType: 'candle',
        source: String(row.source ?? 'Kalshi'),
        marketTicker: ticker,
        seriesTicker: (row.seriesTicker as string) ?? (row.series_ticker as string) ?? seriesFromTicker(ticker),
        periodMinutes: num(row.periodMinutes, row.period) ?? 60,
        endPeriodTs,
        time: endPeriodTs,
        price: candlePrice(row.price),
        yesBid: candleLeg(row.yesBid ?? row.yes_bid),
        yesAsk: candleLeg(row.yesAsk ?? row.yes_ask),
        volume: num(row.volume, row.volume_fp) ?? 0,
        openInterest: num(row.openInterest, row.open_interest, row.open_interest_fp) ?? 0,
        collectedAt: (row.collectedAt as string) ?? null,
    };
}

export function normalizeNote(raw: unknown): NoteRow | null {
    if (!raw || typeof raw !== 'object') return null;
    const row = raw as Record<string, unknown>;
    if (row.rowType !== 'note' && row.rowType !== 'error') return null;
    return {
        rowType: row.rowType,
        note: (row.note as string) ?? undefined,
        error: (row.error as string) ?? undefined,
        hint: (row.hint as string) ?? undefined,
        marketTicker: (row.marketTicker as string) ?? null,
        eventTicker: (row.eventTicker as string) ?? null,
        seriesTicker: (row.seriesTicker as string) ?? null,
        mode: (row.mode as string) ?? undefined,
        collectedAt: (row.collectedAt as string) ?? undefined,
        source: (row.source as string) ?? undefined,
    };
}

export function countSnapshot(snapshot: Pick<Snapshot, 'markets' | 'trades' | 'candles' | 'notes' | 'errors'>): SnapshotCounts {
    const events = new Set(snapshot.markets.map((market) => market.eventTicker).filter(Boolean));
    const categories = new Set(snapshot.markets.map((market) => market.category).filter(Boolean));
    return {
        markets: snapshot.markets.length,
        trades: snapshot.trades.length,
        candles: snapshot.candles.length,
        snapshots: snapshot.markets.filter((market) => market.rowType === 'snapshot').length,
        notes: snapshot.notes.length,
        errors: snapshot.errors.length,
        events: events.size,
        categories: categories.size,
    };
}

/**
 * Turns any mix of Actor dataset rows into one snapshot. Market rows are deduped
 * by ticker, keeping the freshest `collectedAt`, because discovery and monitor
 * runs can both land in the same dataset.
 */
export function buildSnapshot(
    items: unknown[],
    provenance: Omit<SnapshotProvenance, 'itemCount' | 'collectedAt' | 'importedAt'> & { collectedAt?: string },
    initialWarnings: string[] = [],
): Snapshot {
    const markets = new Map<string, Market>();
    const trades: Trade[] = [];
    const candles: Candle[] = [];
    const notes: NoteRow[] = [];
    const errors: NoteRow[] = [];
    const warnings: string[] = [...initialWarnings];

    let skipped = 0;
    for (const item of Array.isArray(items) ? items : []) {
        if (!item || typeof item !== 'object') {
            skipped += 1;
            continue;
        }
        const rowType = (item as Record<string, unknown>).rowType;
        if (rowType === 'trade') {
            const trade = normalizeTrade(item);
            if (trade) trades.push(trade);
            else skipped += 1;
            continue;
        }
        if (rowType === 'candle') {
            const candle = normalizeCandle(item);
            if (candle) candles.push(candle);
            else skipped += 1;
            continue;
        }
        if (rowType === 'note' || rowType === 'error') {
            const note = normalizeNote(item);
            if (note) (note.rowType === 'error' ? errors : notes).push(note);
            else skipped += 1;
            continue;
        }
        const market = normalizeMarket(item);
        if (!market) {
            skipped += 1;
            continue;
        }
        const existing = markets.get(market.marketTicker);
        if (!existing || String(market.collectedAt) >= String(existing.collectedAt)) markets.set(market.marketTicker, market);
    }

    if (skipped > 0) warnings.push(`${skipped} dataset rows were skipped because they did not carry a usable ticker or timestamp.`);

    const marketList = [...markets.values()].sort((a, b) => (b.volume24h ?? b.volume) - (a.volume24h ?? a.volume));
    trades.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
    candles.sort((a, b) => a.time - b.time);

    const snapshot: Snapshot = {
        provenance: {
            ...provenance,
            collectedAt: provenance.collectedAt ?? newestCollectedAt([...marketList, ...trades, ...candles]) ?? new Date().toISOString(),
            importedAt: new Date().toISOString(),
            itemCount: Array.isArray(items) ? items.length : 0,
        },
        counts: { markets: 0, trades: 0, candles: 0, snapshots: 0, notes: 0, errors: 0, events: 0, categories: 0 },
        markets: marketList,
        trades,
        candles,
        notes,
        errors,
        warnings,
    };
    snapshot.counts = countSnapshot(snapshot);
    return snapshot;
}

function newestCollectedAt(rows: Array<{ collectedAt?: string | null }>): string | null {
    let newest: string | null = null;
    for (const row of rows) {
        const value = row.collectedAt;
        if (typeof value === 'string' && (!newest || value > newest)) newest = value;
    }
    return newest;
}

export function emptySnapshot(provenance: SnapshotProvenance, warnings: string[] = []): Snapshot {
    return {
        provenance,
        counts: { markets: 0, trades: 0, candles: 0, snapshots: 0, notes: 0, errors: 0, events: 0, categories: 0 },
        markets: [],
        trades: [],
        candles: [],
        notes: [],
        errors: [],
        warnings,
    };
}
