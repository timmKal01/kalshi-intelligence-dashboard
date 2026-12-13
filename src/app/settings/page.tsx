'use client';

import Link from 'next/link';
import { CheckCircle2, Circle, Database, KeyRound, Server, ShieldCheck } from 'lucide-react';
import { useApi } from '@/lib/client/api';
import { fmtDateTime } from '@/lib/format';
import { Badge, Button, ErrorPanel, Panel, PanelHeader, Table, TD, TH, TR, TableSkeleton } from '@/components/ui/primitives';
import { PageHeader } from '@/components/common/data-mode';

interface StatusResponse {
    apify: { configured: boolean; actorId: string | null; hasToken: boolean; historyStore: string };
    storage: { kind: string; description: string; durable: boolean };
    runProtection: { requiresSecret: boolean };
    alerts: { webhookConfigured: boolean };
    counts: { watchlists: number; monitors: number };
    snapshot: {
        mode: 'live' | 'demo';
        demoReason: string | null;
        collectedAt: string;
        importedAt: string;
        runId: string | null;
        markets: number;
        trades: number;
        candles: number;
    } | null;
    runtime: { nodeEnv: string; onVercel: boolean };
}

const ENV = [
    {
        key: 'APIFY_TOKEN',
        required: true,
        note: 'Server only. Every Apify call is made from a route handler, so this value never reaches the browser.',
    },
    {
        key: 'APIFY_ACTOR_ID',
        required: true,
        note: 'The kalshi-market-intelligence actor id, lbzCz48GnHv30hs7W when you run the published actor.',
    },
    {
        key: 'UPSTASH_REDIS_REST_URL / TOKEN',
        required: false,
        note: 'Required on Vercel, where the filesystem is read only. The Upstash integration on the Vercel Marketplace injects the same endpoint as KV_REST_API_URL / KV_REST_API_TOKEN, and either pair is read. Without them the app falls back to an in-memory store and says so.',
    },
    { key: 'DATA_DIR', required: false, note: 'Local only. Where the JSON store lives. Defaults to .data in the project root.' },
    { key: 'RUN_API_SECRET', required: false, note: 'If set, starting a run requires the x-run-secret header. Imports and reads stay open.' },
    { key: 'CRON_SECRET', required: false, note: 'If set, the scheduled GET /api/monitors/check requires it as a Bearer token. The Monitoring page uses POST and is rate limited.' },
    { key: 'ALERT_WEBHOOK_URL', required: false, note: 'Optional POST target for fired alerts. A failed webhook never fails the check.' },
    { key: 'APIFY_HISTORY_STORE', required: false, note: 'Name of the Actor key-value store that holds per market snapshot history. Defaults to the actor default.' },
    { key: 'KALSHI_API_BASE', required: false, note: 'Override the public Kalshi base URL used by the on demand order book reader.' },
];

const FEATURES: Array<{ name: string; done: boolean; note: string }> = [
    { name: 'Import an Actor run by id, or the newest successful run', done: true, note: 'Runs and Datasets page. Rows are normalized, deduped and cached with their provenance.' },
    { name: 'Overview, explorer, analytics, events, trades, order book, monitoring, watchlists, runs, settings', done: true, note: 'Ten sections, all reading the same imported snapshot.' },
    { name: 'Server side filtering, sorting, pagination and CSV export', done: true, note: 'Zod validated query parameters; filters exclude missing values rather than zeroing them.' },
    { name: 'Durable watchlists and monitors', done: true, note: 'File store locally, Upstash on Vercel, with an explicit in-memory fallback.' },
    { name: 'Threshold monitoring with baselines and optional webhook', done: true, note: 'Evaluation runs over the cached snapshot, on demand or from cron.' },
    { name: 'Live order book levels for one market', done: true, note: 'Read on demand from Kalshi, clearly labelled as a separate source from the Actor aggregate.' },
    { name: 'Demo mode when credentials are missing', done: true, note: 'Every row and every screen is labelled demo; demo rows never mix with live rows.' },
    { name: 'Unit tests for normalization, metrics, filtering and validation', done: true, note: 'Vitest, no network. Run npm test.' },
    { name: 'Background worker for alerts', done: false, note: 'The app has no queue or scheduler process. vercel.json schedules GET /api/monitors/check once a day.' },
    { name: 'Multi user accounts and per user watchlists', done: false, note: 'The store is single tenant by design. Add auth and a tenant prefix before opening it to a team.' },
    { name: 'Event titles as Kalshi shows them', done: false, note: 'The Actor dataset has no event title field. Groups are derived from the event ticker.' },
    { name: 'Price levels from the Actor itself', done: false, note: 'The Actor stores aggregate depth only. Level ladders come from Kalshi on demand.' },
];

export default function SettingsPage() {
    const { data, error, refresh } = useApi<StatusResponse>('/api/status');

    if (error && !data) {
        return (
            <Panel>
                <ErrorPanel message={error} onRetry={refresh} />
            </Panel>
        );
    }
    if (!data) {
        return (
            <Panel>
                <TableSkeleton rows={8} columns={3} />
            </Panel>
        );
    }

    return (
        <div>
            <PageHeader
                title="Settings and status"
                description="Every value on this page is a boolean or a name, never a secret. Configuration lives in environment variables and is read on the server only."
                actions={
                    <Link href="/runs">
                        <Button size="sm" variant="secondary">
                            Open runs
                        </Button>
                    </Link>
                }
            />

            <div className="mb-3 grid gap-3 xl:grid-cols-2">
                <Panel>
                    <PanelHeader title="Data source" action={<Badge tone={data.snapshot?.mode === 'demo' ? 'amber' : 'up'}>{data.snapshot?.mode ?? 'none'}</Badge>} />
                    <div className="space-y-2 p-3 text-[11.5px]">
                        <Line label="Actor configured" value={data.apify.configured ? 'yes' : 'no'} ok={data.apify.configured} />
                        <Line label="Actor id" value={data.apify.actorId ?? 'not set'} mono />
                        <Line label="Token present" value={data.apify.hasToken ? 'yes, server side only' : 'no'} ok={data.apify.hasToken} />
                        <Line label="History store" value={data.apify.historyStore} mono />
                        {data.snapshot ? (
                            <>
                                <Line label="Imported run" value={data.snapshot.runId ?? 'none'} mono />
                                <Line label="Collected" value={fmtDateTime(data.snapshot.collectedAt)} />
                                <Line label="Imported" value={fmtDateTime(data.snapshot.importedAt)} />
                                <Line label="Rows" value={`${data.snapshot.markets} markets, ${data.snapshot.trades} trades, ${data.snapshot.candles} candles`} />
                            </>
                        ) : (
                            <p className="text-amber">No snapshot has been imported yet.</p>
                        )}
                        {data.snapshot?.mode === 'demo' ? <p className="text-[11px] leading-relaxed text-amber">{data.snapshot.demoReason}</p> : null}
                    </div>
                </Panel>

                <Panel>
                    <PanelHeader title="Runtime" />
                    <div className="space-y-2 p-3 text-[11.5px]">
                        <Line label="Environment" value={data.runtime.nodeEnv} />
                        <Line label="On Vercel" value={data.runtime.onVercel ? 'yes' : 'no'} />
                        <Line label="Store" value={data.storage.description} ok={data.storage.durable} />
                        <Line label="Store durable" value={data.storage.durable ? 'yes' : 'no, state is lost on restart'} ok={data.storage.durable} />
                        <Line label="Run secret required" value={data.runProtection.requiresSecret ? 'yes' : 'no'} />
                        <Line label="Alert webhook" value={data.alerts.webhookConfigured ? 'configured' : 'not configured'} ok={data.alerts.webhookConfigured} />
                        <Line label="Watchlists" value={String(data.counts.watchlists)} />
                        <Line label="Monitors" value={String(data.counts.monitors)} />
                    </div>
                </Panel>
            </div>

            <Panel className="mb-3">
                <PanelHeader title="Environment variables" subtitle="Copy these into .env.local for development, or the Vercel project settings for production" />
                <Table>
                    <thead>
                        <tr>
                            <TH>Variable</TH>
                            <TH>Required</TH>
                            <TH>What it does</TH>
                        </tr>
                    </thead>
                    <tbody>
                        {ENV.map((row) => (
                            <TR key={row.key}>
                                <TD className="whitespace-nowrap font-mono text-[10.5px] text-accent">{row.key}</TD>
                                <TD>{row.required ? <Badge tone="down">required</Badge> : <Badge tone="outline">optional</Badge>}</TD>
                                <TD className="text-[11px] leading-relaxed text-muted">{row.note}</TD>
                            </TR>
                        ))}
                    </tbody>
                </Table>
            </Panel>

            <div className="mb-3 grid gap-3 xl:grid-cols-3">
                <Panel>
                    <PanelHeader title="Deploy on Vercel" />
                    <ol className="list-decimal space-y-1.5 p-3 pl-7 text-[11px] leading-relaxed text-muted">
                        <li>Set APIFY_TOKEN and APIFY_ACTOR_ID in the project environment.</li>
                        <li>Create an Upstash Redis database and set the REST URL and token, so watchlists survive.</li>
                        <li>Deploy. Open the Runs page and press Import latest.</li>
                        <li>Optional: vercel.json already schedules GET /api/monitors/check daily. Set CRON_SECRET so only the cron can run it.</li>
                    </ol>
                </Panel>
                <Panel>
                    <PanelHeader title="Run locally" />
                    <pre className="overflow-x-auto p-3 font-mono text-[10.5px] leading-relaxed text-muted">{`cp .env.example .env.local
npm install
npm run dev
# then import a run at /runs

npm test        # unit tests
npm run build   # production build`}</pre>
                </Panel>
                <Panel>
                    <PanelHeader title="Safety boundaries" />
                    <ul className="space-y-1.5 p-3 text-[11px] leading-relaxed text-muted">
                        <li className="flex gap-1.5">
                            <KeyRound size={12} className="mt-0.5 shrink-0 text-dim" /> The Apify token is read only inside route handlers and is never returned
                            by an endpoint.
                        </li>
                        <li className="flex gap-1.5">
                            <Server size={12} className="mt-0.5 shrink-0 text-dim" /> Starting a run is rate limited, and can require a shared secret.
                        </li>
                        <li className="flex gap-1.5">
                            <Database size={12} className="mt-0.5 shrink-0 text-dim" /> Writes are validated with Zod and storage keys are whitelisted.
                        </li>
                        <li className="flex gap-1.5">
                            <ShieldCheck size={12} className="mt-0.5 shrink-0 text-dim" /> Public Kalshi data only. No accounts, no cookies, no scraping behind a
                            login.
                        </li>
                    </ul>
                </Panel>
            </div>

            <Panel>
                <PanelHeader title="Feature status" subtitle="What is implemented in this build, and what is deliberately not" />
                <div className="grid gap-2 p-3 md:grid-cols-2">
                    {FEATURES.map((feature) => (
                        <div key={feature.name} className="flex gap-2 rounded border border-line-soft px-2.5 py-2">
                            {feature.done ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-up" /> : <Circle size={13} className="mt-0.5 shrink-0 text-dim" />}
                            <div className="min-w-0">
                                <div className="text-[11.5px] text-ink">{feature.name}</div>
                                <p className="mt-0.5 text-[10.5px] leading-relaxed text-dim">{feature.note}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </Panel>
        </div>
    );
}

function Line({ label, value, ok, mono }: { label: string; value: string; ok?: boolean; mono?: boolean }) {
    return (
        <div className="flex items-start justify-between gap-3">
            <span className="text-dim">{label}</span>
            <span className={`${mono ? 'font-mono text-[10.5px]' : ''} ${ok === undefined ? 'text-ink' : ok ? 'text-up' : 'text-amber'} max-w-[60%] break-words text-right`}>
                {value}
            </span>
        </div>
    );
}
