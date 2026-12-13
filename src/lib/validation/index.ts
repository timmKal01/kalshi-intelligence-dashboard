import { z } from 'zod';

/** Request validation for every privileged or user supplied value. */

export const MODES = ['discovery', 'event', 'series', 'ticker', 'trades', 'history', 'monitor'] as const;
export const STATUSES = ['all', 'unopened', 'open', 'closed', 'settled'] as const;
export const SORTS = ['volume_24h', 'volume', 'open_interest', 'close_time', 'none'] as const;

export const marketInputSchema = z
    .object({
        mode: z.enum(MODES).default('discovery'),
        marketStatus: z.enum(STATUSES).default('open'),
        sortBy: z.enum(SORTS).default('volume_24h'),
        categories: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
        keywords: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
        tickers: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
        eventTickers: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
        seriesTickers: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
        minVolume: z.number().min(0).max(1e12).default(0),
        minOpenInterest: z.number().min(0).max(1e12).default(0),
        maxSpread: z.number().min(0).max(1).default(1),
        onlyPriced: z.boolean().default(false),
        includeOrderbook: z.boolean().default(false),
        orderbookDepth: z.number().int().min(1).max(100).default(10),
        includeFees: z.boolean().default(false),
        includeFeeCurve: z.boolean().default(false),
        includeSettlementSources: z.boolean().default(false),
        includeTrades: z.boolean().default(false),
        tradesPerMarket: z.number().int().min(1).max(1000).default(100),
        includeHistoricalCandles: z.boolean().default(false),
        candlePeriodMinutes: z.number().int().min(1).max(1440).default(60),
        historyStart: z.string().max(40).optional(),
        historyEnd: z.string().max(40).optional(),
        snapshotEnabled: z.boolean().default(true),
        monitorIntervalSeconds: z.number().int().min(60).max(86400).default(900),
        monitorDurationMinutes: z.number().int().min(1).max(1440).default(60),
        maxMarkets: z.number().int().min(1).max(10000).default(200),
        maxPages: z.number().int().min(1).max(1000).default(20),
        pageSize: z.number().int().min(1).max(1000).default(200),
        requestDelayMs: z.number().int().min(0).max(10000).default(250),
        maxRetries: z.number().int().min(0).max(8).default(4),
        outputFormat: z.enum(['json', 'csv', 'both']).default('json'),
    })
    .superRefine((value, ctx) => {
        if (value.mode === 'ticker' && !value.tickers?.length) {
            ctx.addIssue({ code: 'custom', path: ['tickers'], message: 'Ticker mode needs at least one market ticker.' });
        }
        if (value.mode === 'history' && !value.tickers?.length) {
            ctx.addIssue({ code: 'custom', path: ['tickers'], message: 'History mode needs at least one market ticker.' });
        }
        if (value.mode === 'event' && !value.eventTickers?.length) {
            ctx.addIssue({ code: 'custom', path: ['eventTickers'], message: 'Event mode needs at least one event ticker.' });
        }
        if (value.mode === 'series' && !value.seriesTickers?.length) {
            ctx.addIssue({ code: 'custom', path: ['seriesTickers'], message: 'Series mode needs at least one series ticker.' });
        }
        if (value.historyStart && Number.isNaN(Date.parse(value.historyStart))) {
            ctx.addIssue({ code: 'custom', path: ['historyStart'], message: 'Use an ISO date/time.' });
        }
        if (value.historyEnd && Number.isNaN(Date.parse(value.historyEnd))) {
            ctx.addIssue({ code: 'custom', path: ['historyEnd'], message: 'Use an ISO date/time.' });
        }
        // A monitor run holds the run open, so it is capped to keep a single click cheap.
        if (value.mode === 'monitor' && value.monitorDurationMinutes * 60 / value.monitorIntervalSeconds > 500) {
            ctx.addIssue({ code: 'custom', path: ['monitorDurationMinutes'], message: 'Too many monitor cycles for one run.' });
        }
    });

export type MarketInputParsed = z.infer<typeof marketInputSchema>;

const numberParam = (schema: z.ZodType<number, unknown>) =>
    z.preprocess((value) => {
        if (value === undefined || value === null || value === '') return undefined;
        const parsed = typeof value === 'number' ? value : Number(value);
        return Number.isFinite(parsed) ? parsed : value;
    }, schema.optional());

export const marketQuerySchema = z.object({
    q: z.string().trim().max(120).optional(),
    category: z.string().trim().max(60).optional(),
    status: z.string().trim().max(40).optional(),
    minProbability: numberParam(z.number().min(0).max(100)),
    maxProbability: numberParam(z.number().min(0).max(100)),
    minVolume: numberParam(z.number().min(0)),
    minOpenInterest: numberParam(z.number().min(0)),
    maxSpread: numberParam(z.number().min(0).max(1)),
    sort: z.enum(['volume24h', 'volume', 'openInterest', 'probability', 'closeTime', 'spread', 'title']).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
    page: numberParam(z.number().int().min(1).max(10_000)),
    pageSize: numberParam(z.number().int().min(1).max(200)),
    format: z.enum(['json', 'csv']).optional(),
});

export const tradesQuerySchema = z.object({
    ticker: z.string().trim().max(120).optional(),
    q: z.string().trim().max(120).optional(),
    minContracts: numberParam(z.number().min(0)),
    blockOnly: z.enum(['true', 'false']).optional(),
    from: z.string().max(40).optional(),
    to: z.string().max(40).optional(),
    page: numberParam(z.number().int().min(1).max(10_000)),
    pageSize: numberParam(z.number().int().min(1).max(200)),
    format: z.enum(['json', 'csv']).optional(),
});

export const watchlistBodySchema = z.object({
    name: z.string().trim().min(1).max(80),
    tickers: z.array(z.string().trim().min(1).max(120)).max(500).default([]),
});

export const watchlistPatchSchema = z
    .object({
        name: z.string().trim().min(1).max(80).optional(),
        tickers: z.array(z.string().trim().min(1).max(120)).max(500).optional(),
        add: z.string().trim().min(1).max(120).optional(),
        remove: z.string().trim().min(1).max(120).optional(),
    })
    .refine((value) => value.name !== undefined || value.tickers !== undefined || value.add || value.remove, {
        message: 'Nothing to update.',
    });

export const monitorBodySchema = z.object({
    name: z.string().trim().min(1).max(80),
    type: z.enum(['probability_move', 'volume_change', 'spread_change', 'large_trade', 'approaching_expiry']),
    tickers: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
    threshold: z.number().min(0).max(1_000_000),
    direction: z.enum(['up', 'down', 'both']).default('both'),
    enabled: z.boolean().default(true),
});

export const monitorPatchSchema = monitorBodySchema.partial().refine((value) => Object.keys(value).length > 0, {
    message: 'Nothing to update.',
});

/** Turns a URLSearchParams into the shape zod expects, without inventing values. */
export function searchParamsToObject(params: URLSearchParams): Record<string, string> {
    const object: Record<string, string> = {};
    for (const [key, value] of params.entries()) {
        if (value !== '') object[key] = value;
    }
    return object;
}

export function formatZodError(error: z.ZodError): string {
    return error.issues
        .map((issue) => (issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
        .join('; ');
}
