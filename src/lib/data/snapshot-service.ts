import type { ActorRun, Market, Snapshot, SnapshotProvenance } from '@/types';
import { buildSnapshot, countSnapshot, emptySnapshot } from '@/lib/kalshi/normalize';
import { clientFromEnv, isConfigured, ApifyError } from '@/lib/apify/client';
import { getStore, STORE_KEYS } from '@/lib/store';
import { demoSnapshot } from '@/lib/demo/fixture';

/**
 * The single place the app talks to Apify. Route handlers call these functions,
 * so no page or component holds an Apify token or builds an API URL.
 */

const MAX_MARKETS = 1500;
const MAX_TRADES = 5000;
const MAX_CANDLES = 4000;
const FRESH_MS = 5 * 60_000;

interface SnapshotBundle {
    provenance: SnapshotProvenance;
    markets: Market[];
    trades: Snapshot['trades'];
    candles: Snapshot['candles'];
    notes: Snapshot['notes'];
    errors: Snapshot['errors'];
    warnings: string[];
    counts: Snapshot['counts'];
    /** Counts before the cache caps were applied. */
    totals?: { markets: number; trades: number; candles: number };
}

let memo: { at: number; snapshot: Snapshot } | null = null;

function demoProvenance(reason: string): SnapshotProvenance {
    return {
        mode: 'demo',
        demoReason: reason,
        actorId: null,
        actorName: 'kalshi-market-intelligence (demo)',
        runId: null,
        datasetId: null,
        runStartedAt: null,
        runFinishedAt: null,
        runStatus: null,
        collectedAt: new Date().toISOString(),
        importedAt: new Date().toISOString(),
        itemCount: 0,
        fromActor: false,
    };
}

/** Long rule text is trimmed only in the cache copy, to keep serverless storage small. */
function compactRules(market: Market): Market {
    return {
        ...market,
        rulesPrimary: market.rulesPrimary ? market.rulesPrimary.slice(0, 4000) : null,
        rulesSecondary: null,
        seriesTags: market.seriesTags.slice(0, 12),
    };
}

export function compactSnapshot(snapshot: Snapshot): SnapshotBundle {
    const markets = [...snapshot.markets]
        .sort((a, b) => (b.volume24h ?? b.volume) - (a.volume24h ?? a.volume))
        .slice(0, MAX_MARKETS)
        .map(compactRules);
    const trades = snapshot.trades.slice(0, MAX_TRADES);
    const candles = snapshot.candles.slice(-MAX_CANDLES);
    const warnings = [...snapshot.warnings];
    if (snapshot.markets.length > MAX_MARKETS) {
        warnings.push(`Only the ${MAX_MARKETS} most traded markets are cached from this run.`);
    }
    const trimmed: Snapshot = {
        ...snapshot,
        markets,
        trades,
        candles,
        warnings,
        counts: countSnapshot({ markets, trades, candles, notes: snapshot.notes, errors: snapshot.errors }),
    };
    return {
        provenance: trimmed.provenance,
        markets,
        trades,
        candles,
        notes: trimmed.notes,
        errors: trimmed.errors,
        warnings,
        counts: trimmed.counts,
        totals: {
            markets: snapshot.markets.length,
            trades: snapshot.trades.length,
            candles: snapshot.candles.length,
        },
    };
}

async function writeSnapshot(snapshot: Snapshot) {
    const store = getStore();
    const bundle = compactSnapshot(snapshot);
    // Four smaller values instead of one, because a single Redis value is capped at 1 MB.
    await store.write(`${STORE_KEYS.snapshot}:meta`, {
        provenance: bundle.provenance,
        counts: bundle.counts,
        warnings: bundle.warnings,
        notes: bundle.notes,
        errors: bundle.errors,
        totals: bundle.totals,
    });
    await store.write(`${STORE_KEYS.snapshot}:markets`, bundle.markets);
    await store.write(`${STORE_KEYS.snapshot}:trades`, bundle.trades);
    await store.write(`${STORE_KEYS.snapshot}:candles`, bundle.candles);
    memo = { at: Date.now(), snapshot: { ...bundle, counts: bundle.counts } };
}

export async function readSnapshot(): Promise<Snapshot | null> {
    const store = getStore();
    const meta = await store.read<{
        provenance: SnapshotProvenance;
        warnings: string[];
        notes: Snapshot['notes'];
        errors: Snapshot['errors'];
        totals?: { markets: number; trades: number; candles: number };
    }>(`${STORE_KEYS.snapshot}:meta`);
    if (!meta?.provenance) return null;
    const [markets, trades, candles] = await Promise.all([
        store.read<Market[]>(`${STORE_KEYS.snapshot}:markets`),
        store.read<Snapshot['trades']>(`${STORE_KEYS.snapshot}:trades`),
        store.read<Snapshot['candles']>(`${STORE_KEYS.snapshot}:candles`),
    ]);
    const snapshot: Snapshot = {
        provenance: meta.provenance,
        counts: countSnapshot({ markets: markets ?? [], trades: trades ?? [], candles: candles ?? [], notes: meta.notes ?? [], errors: meta.errors ?? [] }),
        markets: markets ?? [],
        trades: trades ?? [],
        candles: candles ?? [],
        notes: meta.notes ?? [],
        errors: meta.errors ?? [],
        warnings: meta.warnings ?? [],
    };
    return snapshot;
}

/** Markets from the previous import, used to show real change between two runs. */
export async function readPreviousMarkets(): Promise<Market[] | null> {
    return getStore().read<Market[]>(`${STORE_KEYS.previousSnapshot}:markets`);
}

async function rememberPrevious(snapshot: Snapshot) {
    const previous = snapshot.markets.map((market) => ({
        ...market,
        rulesPrimary: null,
        rulesSecondary: null,
        settlementSources: null,
    }));
    await getStore().write(`${STORE_KEYS.previousSnapshot}:markets`, previous);
}

function provenanceFromRun(run: ActorRun, actorName: string | null): SnapshotProvenance {
    return {
        mode: 'live',
        demoReason: null,
        actorId: run.actId || process.env.APIFY_ACTOR_ID || null,
        actorName,
        runId: run.id,
        datasetId: run.defaultDatasetId,
        runStartedAt: run.startedAt,
        runFinishedAt: run.finishedAt,
        runStatus: run.status,
        collectedAt: run.finishedAt ?? run.startedAt ?? new Date().toISOString(),
        importedAt: new Date().toISOString(),
        itemCount: 0,
        fromActor: true,
    };
}

export interface ImportResult {
    snapshot: Snapshot;
    warnings: string[];
}

/** Imports one run's dataset into the app's cache. Throws ApifyError on failure. */
export async function importRun(runId?: string): Promise<ImportResult> {
    const client = clientFromEnv();
    if (!client) throw new ApifyError('Apify is not configured. Set APIFY_TOKEN and APIFY_ACTOR_ID.', 412);
    const warnings: string[] = [];
    let run: ActorRun;
    if (runId) {
        run = await client.getRun(runId);
    } else {
        const runs = await client.listRuns({ limit: 10, status: 'SUCCEEDED' });
        if (!runs.length) {
            throw new ApifyError('This Actor has no SUCCEEDED runs yet. Start one from the Runs page.', 404);
        }
        run = runs[0];
    }
    if (!run.defaultDatasetId) throw new ApifyError('That run has no default dataset.', 422);
    if (run.status !== 'SUCCEEDED' && run.status !== 'RUNNING') {
        warnings.push(`Run ${run.id} ended with status ${run.status}. Rows it produced are still shown.`);
    }

    const { items, truncated } = await client.getAllDatasetItems(run.defaultDatasetId, 5000);
    if (truncated) warnings.push('The run dataset is larger than 5,000 rows; only the first 5,000 were imported.');

    let actorName: string | null = null;
    try {
        actorName = (await client.getActor())?.name as string | null;
    } catch {
        actorName = null;
    }

    const previous = await readSnapshot();
    const snapshot = buildSnapshot(items, provenanceFromRun(run, actorName), warnings);
    snapshot.provenance.itemCount = items.length;
    if (!snapshot.markets.length) {
        warnings.push(
            snapshot.errors.length
                ? `This run returned no markets. ${snapshot.errors[0]?.error ?? ''}`.trim()
                : 'This run returned no market rows. Check the mode and filters in the run input.',
        );
        snapshot.warnings = [...snapshot.warnings, ...warnings];
    }
    if (previous?.markets.length) await rememberPrevious(previous);
    await writeSnapshot(snapshot);
    return { snapshot, warnings };
}

export interface LoadOptions {
    /** Use the cached snapshot without re-reading Apify. */
    cachedOnly?: boolean;
    refreshIfStaleMs?: number;
}

/**
 * Live data when credentials exist, demo data otherwise. Never silently mixes
 * the two: the provenance block travels with the rows everywhere.
 */
export async function loadSnapshot(options: LoadOptions = {}): Promise<Snapshot> {
    if (!isConfigured()) {
        const reason = 'APIFY_TOKEN or APIFY_ACTOR_ID is missing.';
        const demo = demoSnapshot();
        demo.provenance = demoProvenance(reason);
        return demo;
    }

    if (memo && options.cachedOnly) return memo.snapshot;
    if (memo && Date.now() - memo.at < 30_000) return memo.snapshot;

    const stored = await readSnapshot().catch(() => null);
    if (stored && options.cachedOnly) {
        memo = { at: Date.now(), snapshot: stored };
        return stored;
    }

    if (stored) {
        const age = Date.now() - Date.parse(stored.provenance.importedAt ?? stored.provenance.collectedAt);
        const freshFor = options.refreshIfStaleMs ?? FRESH_MS;
        if (Number.isFinite(age) && age < freshFor) {
            memo = { at: Date.now(), snapshot: stored };
            return stored;
        }
        memo = { at: Date.now(), snapshot: stored };
        return stored;
    }

    try {
        const { snapshot } = await importRun();
        return snapshot;
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not read the Actor run.';
        const empty = emptySnapshot(
            provenanceFromRun(
                {
                    id: 'unknown',
                    actId: process.env.APIFY_ACTOR_ID ?? '',
                    status: 'NO_RUN',
                    startedAt: null,
                    finishedAt: null,
                    defaultDatasetId: null,
                    defaultKeyValueStoreId: null,
                    buildNumber: null,
                },
                null,
            ),
            [message],
        );
        empty.warnings = [message];
        return empty;
    }
}

export async function loadRuns(limit = 15): Promise<{ runs: ActorRun[]; error: string | null }> {
    const client = clientFromEnv();
    if (!client) return { runs: [], error: 'Apify is not configured.' };
    try {
        return { runs: await client.listRuns({ limit }), error: null };
    } catch (error) {
        return { runs: [], error: error instanceof Error ? error.message : 'Could not list runs.' };
    }
}

export async function marketHistoryFromActor(ticker: string): Promise<{ rows: unknown[] | null; error: string | null }> {
    const client = clientFromEnv();
    if (!client) return { rows: null, error: 'Apify is not configured.' };
    try {
        const rows = await client.getMarketHistory(ticker);
        return { rows, error: null };
    } catch (error) {
        return { rows: null, error: error instanceof Error ? error.message : 'Could not read snapshot history.' };
    }
}

export function invalidateSnapshotMemo() {
    memo = null;
}
