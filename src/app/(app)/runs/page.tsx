'use client';

import { Fragment, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Download, Import, Play } from 'lucide-react';
import type { ActorRun, MarketInput, SnapshotProvenance } from '@/types';
import { apiFetch, apiSend, download, useApi } from '@/lib/client/api';
import { fmtDateTime, fmtDuration, fmtNumber } from '@/lib/format';
import { Badge, Button, Checkbox, EmptyState, ErrorPanel, Field, Input, Panel, PanelHeader, RefreshButton, Select, Stat, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { PageHeader, Warnings } from '@/components/common/data-mode';

interface RunsResponse {
    runs: ActorRun[];
    configured: boolean;
    actorId: string | null;
    error: string | null;
}

interface SnapshotMeta {
    provenance: SnapshotProvenance;
    counts: { markets: number; trades: number; candles: number; notes: number; errors: number; events: number };
    warnings: string[];
    notes: Array<{ note?: string | null }>;
    errors: Array<{ error?: string | null }>;
}

const MODES = [
    { value: 'discovery', label: 'Discovery: browse open markets' },
    { value: 'ticker', label: 'Ticker: exact markets' },
    { value: 'event', label: 'Event: every market in an event' },
    { value: 'series', label: 'Series: every market in a series' },
    { value: 'trades', label: 'Trades: recent public prints' },
    { value: 'history', label: 'History: candlesticks' },
    { value: 'monitor', label: 'Monitor: repeat snapshots' },
];

const DEFAULTS: MarketInput = {
    mode: 'discovery',
    marketStatus: 'open',
    sortBy: 'volume_24h',
    minVolume: 0,
    minOpenInterest: 0,
    maxSpread: 1,
    onlyPriced: false,
    includeOrderbook: false,
    orderbookDepth: 10,
    includeFees: false,
    includeFeeCurve: false,
    includeSettlementSources: false,
    includeTrades: false,
    tradesPerMarket: 100,
    includeHistoricalCandles: false,
    candlePeriodMinutes: 60,
    snapshotEnabled: false,
    monitorIntervalSeconds: 900,
    monitorDurationMinutes: 30,
    maxMarkets: 50,
    maxPages: 5,
    pageSize: 200,
    requestDelayMs: 250,
    maxRetries: 4,
    outputFormat: 'json',
};

export default function RunsPage() {
    const toast = useToast();
    const { data, error, loading, refresh } = useApi<RunsResponse>('/api/runs');
    const { data: snapshot, refresh: refreshSnapshot } = useApi<SnapshotMeta>('/api/snapshot?cached=1');
    const [open, setOpen] = useState<string | null>(null);
    const [input, setInput] = useState<MarketInput>(DEFAULTS);
    const [secret, setSecret] = useState('');
    const [starting, setStarting] = useState(false);
    const [importing, setImporting] = useState<string | null>(null);
    const [startedRun, setStartedRun] = useState<ActorRun | null>(null);

    const set = <K extends keyof MarketInput>(key: K, value: MarketInput[K]) => setInput((current) => ({ ...current, [key]: value }));

    const list = (key: 'tickers' | 'eventTickers' | 'seriesTickers' | 'categories' | 'keywords', raw: string) => {
        const values = raw
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean);
        setInput((current) => ({ ...current, [key]: values.length ? values : undefined }));
    };

    const start = async () => {
        setStarting(true);
        try {
            const result = await apiFetch<{ run: ActorRun; input: MarketInput }>('/api/runs', {
                method: 'POST',
                headers: secret ? { 'x-run-secret': secret } : undefined,
                body: JSON.stringify(input),
            });
            setStartedRun(result.run);
            toast.push(`Run ${result.run.id.slice(0, 10)} started. It bills per row.`, 'ok');
            await refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not start the run', 'error');
        } finally {
            setStarting(false);
        }
    };

    const importRun = async (runId: string) => {
        setImporting(runId);
        try {
            const result = await apiSend<{ imported: { markets: number; trades: number; candles: number } }>(`/api/runs/${runId}`, 'POST');
            toast.push(`Imported ${result.imported.markets} markets, ${result.imported.trades} trades, ${result.imported.candles} candles`, 'ok');
            await Promise.all([refreshSnapshot(), refresh()]);
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Import failed', 'error');
        } finally {
            setImporting(null);
        }
    };

    const reimportLatest = async () => {
        setImporting('latest');
        try {
            await apiSend('/api/snapshot', 'POST', {});
            await Promise.all([refreshSnapshot(), refresh()]);
            toast.push('Latest successful run imported', 'ok');
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Import failed', 'error');
        } finally {
            setImporting(null);
        }
    };

    return (
        <div>
            <PageHeader
                title="Runs and datasets"
                description="Start a run, import its dataset, and see exactly which run every number on this dashboard came from. Starting a run spends real Apify credits and bills per returned row."
                actions={
                    <>
                        <RefreshButton onClick={refresh} loading={loading} />
                        <Button variant="secondary" size="sm" onClick={reimportLatest} loading={importing === 'latest'} disabled={!data?.configured}>
                            <Import size={12} /> Import latest
                        </Button>
                    </>
                }
            />

            {snapshot ? (
                <Panel className="mb-3">
                    <PanelHeader
                        title="Imported snapshot"
                        subtitle={
                            snapshot.provenance.mode === 'demo'
                                ? snapshot.provenance.demoReason ?? 'Demo rows'
                                : `Run ${snapshot.provenance.runId ?? 'unknown'} · collected ${fmtDateTime(snapshot.provenance.collectedAt)}`
                        }
                        action={<Badge tone={snapshot.provenance.mode === 'demo' ? 'amber' : 'up'}>{snapshot.provenance.mode}</Badge>}
                    />
                    <div className="grid gap-2 p-3 sm:grid-cols-3 xl:grid-cols-6">
                        <Stat label="Markets" value={fmtNumber(snapshot.counts.markets)} />
                        <Stat label="Trades" value={fmtNumber(snapshot.counts.trades)} />
                        <Stat label="Candles" value={fmtNumber(snapshot.counts.candles)} />
                        <Stat label="Events" value={fmtNumber(snapshot.counts.events)} />
                        <Stat label="Notes" value={fmtNumber(snapshot.counts.notes)} />
                        <Stat label="Errors" value={fmtNumber(snapshot.counts.errors)} />
                    </div>
                    <Warnings items={snapshot.warnings} />
                    {snapshot.errors.length ? (
                        <div className="border-t border-line-soft px-3 py-2">
                            <div className="mb-1 text-[10px] uppercase tracking-[0.08em] text-dim">Errors returned by the run</div>
                            {snapshot.errors.slice(0, 5).map((row, index) => (
                                <p key={index} className="text-[11px] text-down">
                                    {row.error}
                                </p>
                            ))}
                        </div>
                    ) : null}
                </Panel>
            ) : null}

            <div className="grid gap-3 xl:grid-cols-[1fr_1.35fr]">
                <Panel>
                    <PanelHeader title="Start a run" subtitle="These fields mirror the Actor's own input schema" />
                    <div className="grid gap-2.5 p-3">
                        <Field label="Mode">
                            <Select value={input.mode} onChange={(value) => set('mode', value as MarketInput['mode'])} options={MODES} />
                        </Field>

                        {input.mode === 'ticker' || input.mode === 'history' || input.mode === 'trades' ? (
                            <Field label="Market tickers" hint="Comma separated. Required for this mode.">
                                <Input value={(input.tickers ?? []).join(', ')} onChange={(value) => list('tickers', value)} placeholder="KXFED-27JAN-CUT25" />
                            </Field>
                        ) : null}
                        {input.mode === 'event' ? (
                            <Field label="Event tickers" hint="Comma separated.">
                                <Input value={(input.eventTickers ?? []).join(', ')} onChange={(value) => list('eventTickers', value)} placeholder="KXFED-27JAN" />
                            </Field>
                        ) : null}
                        {input.mode === 'series' ? (
                            <Field label="Series tickers" hint="Comma separated.">
                                <Input value={(input.seriesTickers ?? []).join(', ')} onChange={(value) => list('seriesTickers', value)} placeholder="KXFED" />
                            </Field>
                        ) : null}
                        {input.mode === 'discovery' ? (
                            <>
                                <Field label="Categories" hint="Optional. Leave empty for all categories.">
                                    <Input value={(input.categories ?? []).join(', ')} onChange={(value) => list('categories', value)} placeholder="Economics, Politics" />
                                </Field>
                                <Field label="Keywords" hint="Optional words matched against market titles.">
                                    <Input value={(input.keywords ?? []).join(', ')} onChange={(value) => list('keywords', value)} placeholder="fed, cpi" />
                                </Field>
                            </>
                        ) : null}

                        <div className="grid grid-cols-2 gap-2">
                            <Field label="Max markets">
                                <Input value={String(input.maxMarkets ?? 50)} onChange={(value) => set('maxMarkets', Number(value) || 1)} type="number" min={1} max={10000} />
                            </Field>
                            <Field label="Market status">
                                <Select
                                    value={input.marketStatus ?? 'open'}
                                    onChange={(value) => set('marketStatus', value as MarketInput['marketStatus'])}
                                    options={[
                                        { value: 'open', label: 'Open' },
                                        { value: 'closed', label: 'Closed' },
                                        { value: 'settled', label: 'Settled' },
                                        { value: 'all', label: 'All' },
                                    ]}
                                />
                            </Field>
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                            <Checkbox checked={Boolean(input.includeTrades)} onChange={(value) => set('includeTrades', value)} label="Include trades" />
                            <Checkbox checked={Boolean(input.includeHistoricalCandles)} onChange={(value) => set('includeHistoricalCandles', value)} label="Include candles" />
                            <Checkbox checked={Boolean(input.includeOrderbook)} onChange={(value) => set('includeOrderbook', value)} label="Include order book" />
                            <Checkbox checked={Boolean(input.includeFees)} onChange={(value) => set('includeFees', value)} label="Include fees" />
                            <Checkbox checked={Boolean(input.includeSettlementSources)} onChange={(value) => set('includeSettlementSources', value)} label="Settlement sources" />
                            <Checkbox checked={Boolean(input.snapshotEnabled)} onChange={(value) => set('snapshotEnabled', value)} label="Store snapshot history" />
                        </div>

                        {input.mode === 'monitor' ? (
                            <div className="grid grid-cols-2 gap-2">
                                <Field label="Interval (s)">
                                    <Input value={String(input.monitorIntervalSeconds ?? 900)} onChange={(value) => set('monitorIntervalSeconds', Number(value) || 60)} type="number" min={60} />
                                </Field>
                                <Field label="Duration (min)">
                                    <Input value={String(input.monitorDurationMinutes ?? 30)} onChange={(value) => set('monitorDurationMinutes', Number(value) || 1)} type="number" min={1} />
                                </Field>
                            </div>
                        ) : null}

                        <Field label="Run secret" hint="Only needed when RUN_API_SECRET is set on the server. It is sent per request and never stored.">
                            <Input value={secret} onChange={setSecret} type="password" placeholder="x-run-secret" />
                        </Field>

                        <div className="rounded border border-amber/25 bg-amber/[0.06] px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
                            <AlertTriangle size={11} className="mr-1 inline text-amber" />
                            A run costs money per returned row. Discovery with 50 markets at $0.001 per market row is about five cents, but trades and candles add
                            rows. The dashboard does not start runs on page load, only when you press this button.
                        </div>

                        <Button variant="primary" size="sm" onClick={start} loading={starting} disabled={starting || !data?.configured}>
                            <Play size={12} /> Start run
                        </Button>
                        {!data?.configured ? <p className="text-[10.5px] text-amber">Apify is not configured, so runs cannot start. Add APIFY_TOKEN and APIFY_ACTOR_ID.</p> : null}
                        {startedRun ? (
                            <p className="text-[10.5px] text-muted">
                                Started {startedRun.id}. It appears in the list once Apify reports it; import it when it SUCCEEDS.
                            </p>
                        ) : null}
                    </div>
                </Panel>

                <Panel>
                    <PanelHeader
                        title="Actor runs"
                        subtitle={data ? `${data.runs.length} visible${data.actorId ? ` · ${data.actorId}` : ''}` : 'Loading'}
                        action={data?.configured ? null : <Badge tone="amber">not configured</Badge>}
                    />
                    {error && !data ? <ErrorPanel message={error} onRetry={refresh} /> : null}
                    {!data && !error ? <TableSkeleton rows={10} columns={6} /> : null}
                    {data ? (
                        data.runs.length ? (
                            <Table>
                                <thead>
                                    <tr>
                                        <TH />
                                        <TH>Run</TH>
                                        <TH>Status</TH>
                                        <TH align="right">Rows</TH>
                                        <TH align="right">Duration</TH>
                                        <TH align="right">Started</TH>
                                        <TH align="right">Actions</TH>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.runs.map((run) => {
                                        const expanded = open === run.id;
                                        return (
                                            <Fragment key={run.id}>
                                                <TR>
                                                    <TD className="w-6 text-dim">
                                                        <button onClick={() => setOpen(expanded ? null : run.id)} aria-label="Toggle run detail">
                                                            {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                                        </button>
                                                    </TD>
                                                    <TD className="font-mono text-[10px] text-muted">{run.id}</TD>
                                                    <TD>
                                                        <span
                                                            className={
                                                                run.status === 'SUCCEEDED'
                                                                    ? 'text-[10px] uppercase text-up'
                                                                    : run.status === 'FAILED'
                                                                      ? 'text-[10px] uppercase text-down'
                                                                      : 'text-[10px] uppercase text-amber'
                                                            }
                                                        >
                                                            {run.status}
                                                        </span>
                                                    </TD>
                                                    <TD align="right" className="text-[11px] text-muted">{fmtNumber(run.stats?.itemCount ?? null)}</TD>
                                                    <TD align="right" className="text-[11px] text-muted">{fmtDuration(run.stats?.durationMillis)}</TD>
                                                    <TD align="right" className="whitespace-nowrap text-[10px] text-dim">{run.startedAt ? fmtDateTime(run.startedAt) : '—'}</TD>
                                                    <TD align="right">
                                                        <div className="flex items-center justify-end gap-1">
                                                            <Button
                                                                size="sm"
                                                                variant="secondary"
                                                                onClick={() => importRun(run.id)}
                                                                loading={importing === run.id}
                                                                disabled={!run.defaultDatasetId || run.status === 'FAILED'}
                                                            >
                                                                Import
                                                            </Button>
                                                            <button
                                                                onClick={() => download(`/api/runs/${run.id}/csv`)}
                                                                className="rounded p-1 text-dim hover:text-accent"
                                                                aria-label="Download dataset as CSV"
                                                                disabled={!run.defaultDatasetId}
                                                            >
                                                                <Download size={12} />
                                                            </button>
                                                        </div>
                                                    </TD>
                                                </TR>
                                                {expanded ? (
                                                    <tr key={`${run.id}-detail`}>
                                                        <td colSpan={7} className="border-b border-line-soft bg-[#070c14] p-0">
                                                            <RunDetail run={run} onImport={() => importRun(run.id)} />
                                                        </td>
                                                    </tr>
                                                ) : null}
                                            </Fragment>
                                        );
                                    })}
                                </tbody>
                            </Table>
                        ) : (
                            <EmptyState
                                title={data.configured ? 'No runs yet' : 'Apify not configured'}
                                message={
                                    data.configured
                                        ? 'Start a run on the left. The first run also gives the dashboard something to import.'
                                        : 'Set APIFY_TOKEN and APIFY_ACTOR_ID, then reload this page.'
                                }
                            />
                        )
                    ) : null}
                    {data?.error ? <p className="border-t border-line-soft px-3 py-2 text-[10.5px] text-amber">{data.error}</p> : null}
                </Panel>
            </div>
        </div>
    );
}

function RunDetail({ run, onImport }: { run: ActorRun; onImport: () => void }) {
    const { data, error, loading } = useApi<{ run: ActorRun; preview: { items: unknown[]; itemCount: number | null } | null }>(`/api/runs/${run.id}`);
    return (
        <div className="p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-[10.5px] text-dim">
                <Badge tone="outline">{run.status}</Badge>
                <span>dataset {run.defaultDatasetId ?? 'none'}</span>
                <span>build {run.buildNumber ?? '—'}</span>
                <span>usage {run.usageTotalUsd === null || run.usageTotalUsd === undefined ? 'not reported' : `$${run.usageTotalUsd.toFixed(4)}`}</span>
                <Button size="sm" variant="primary" onClick={onImport} disabled={!run.defaultDatasetId}>
                    Import this run
                </Button>
            </div>
            {run.errorMessage ? <p className="mb-2 text-[11px] text-down">{run.errorMessage}</p> : null}
            {error ? <p className="text-[11px] text-down">{error}</p> : null}
            {loading || !data ? (
                <p className="text-[11px] text-dim">Reading the dataset preview…</p>
            ) : data.preview && data.preview.items.length ? (
                <>
                    <p className="mb-1 text-[10.5px] text-dim">
                        Preview of the first {data.preview.items.length} row(s) of {fmtNumber(data.preview.itemCount)}. Every field is whatever the Actor wrote.
                    </p>
                    <pre className="max-h-64 overflow-auto rounded border border-line bg-[#050a12] p-2 font-mono text-[10px] leading-relaxed text-muted">
                        {JSON.stringify(data.preview.items.slice(0, 2), null, 2)}
                    </pre>
                </>
            ) : (
                <p className="text-[11px] text-dim">No rows in this dataset.</p>
            )}
        </div>
    );
}
