'use client';

import Link from 'next/link';
import {
    Activity,
    BarChart3,
    Bell,
    BookOpenCheck,
    CalendarDays,
    Check,
    Database,
    LineChart,
    Lock,
    Star,
    Table2,
} from 'lucide-react';
import { useApi } from '@/lib/client/api';
import { fmtNumber, fmtProbability } from '@/lib/format';
import { Badge, Button, Panel, PanelHeader } from '@/components/ui/primitives';

interface Teaser {
    snapshot: {
        provenance: {
            mode: 'live' | 'demo';
            demoReason: string | null;
            runId: string | null;
            collectedAt: string;
            importedAt: string;
        };
        counts: { markets: number; events: number; categories: number; trades: number; candles: number };
    } | null;
    provenance: { mode: 'live' | 'demo'; demoReason?: string | null };
    metrics: {
        activeMarkets: number;
        volume24h: number;
        openInterest: number;
        averageProbability: number | null;
        medianSpread: number | null;
        pricedShare: number | null;
    } | null;
    markets: Array<{
        ticker: string;
        title: string | null;
        category: string | null;
        status: string | null;
        impliedProbability: number | null;
        volume24h: number | null;
        spread: number | null;
        closeTime: string | null;
    }>;
    plans: {
        free: { label: string; markets: number; watchlists: number; monitors: number; csv: boolean; liveLevels: boolean; runStart: boolean };
        pro: { label: string; markets: number; watchlists: number; monitors: number; csv: boolean; liveLevels: boolean; runStart: boolean };
    };
    billing: { configured: boolean };
}

const FEATURES = [
    { icon: Table2, title: 'Market Explorer', note: 'Filter by text, category, status, probability, spread, volume and open interest.' },
    { icon: LineChart, title: 'Market Analytics', note: 'Probability distribution, category breakdown, spread quality and priced coverage.' },
    { icon: CalendarDays, title: 'Events', note: 'Markets grouped by event ticker, with the group label clearly marked as derived.' },
    { icon: Activity, title: 'Trading Activity', note: 'Public trade prints with block trade filter and size. Trades never identify a trader.' },
    { icon: BookOpenCheck, title: 'Order Book', note: 'Stored aggregate depth, plus a separately labelled live level ladder on Pro.' },
    { icon: Bell, title: 'Market Monitoring', note: 'Threshold rules on probability moves, volume, spread, large trades and expiry.' },
    { icon: Star, title: 'Watchlists', note: 'Saved per account. A ticker the latest run did not return is kept and flagged.' },
    { icon: Database, title: 'Runs & Datasets', note: 'Import an Actor run by id, preview its dataset, and download the rows as CSV on Pro.' },
];

function planRows(plan: Teaser['plans']['free']): string[] {
    return [
        `${fmtNumber(plan.markets)} markets per explorer query`,
        `${plan.watchlists} watchlists`,
        `${plan.monitors} monitor rules`,
        plan.csv ? 'CSV export' : 'No CSV export',
        plan.liveLevels ? 'Live order book levels' : 'No live order book levels',
        plan.runStart ? 'Start Actor runs from the dashboard' : 'Actor runs cannot be started from the dashboard',
    ];
}

export default function LandingPage() {
    const { data, error, loading } = useApi<Teaser>('/api/public/teaser');
    const { data: me } = useApi<{ user: { email: string; plan: { label: string } } }>('/api/auth/me');

    return (
        <div className="min-h-screen">
            <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
                    <Link href="/" className="flex items-center gap-2">
                        <span className="grid h-7 w-7 place-items-center rounded-md border border-accent/30 bg-accent/10 text-accent">
                            <BarChart3 size={15} />
                        </span>
                        <span className="text-[13px] font-semibold tracking-tight text-ink">Kalshi Market Intelligence</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        {me?.user ? (
                            <Link href="/overview">
                                <Button variant="primary" size="sm">
                                    Open terminal
                                </Button>
                            </Link>
                        ) : (
                            <>
                                <Link href="/sign-in">
                                    <Button variant="secondary" size="sm">
                                        Sign in
                                    </Button>
                                </Link>
                                <Link href="/sign-up">
                                    <Button variant="primary" size="sm">
                                        Create free account
                                    </Button>
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </header>

            <main>
                <section className="mx-auto max-w-6xl px-4 pb-10 pt-14">
                    <div className="max-w-3xl">
                        <Badge tone="outline">Prediction market terminal</Badge>
                        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                            Read Kalshi prediction markets in one place
                        </h1>
                        <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-muted">
                            Kalshi Market Intelligence reads the public dataset of the{' '}
                            <a
                                className="text-accent hover:underline"
                                href="https://apify.com/m_ctim/kalshi-market-intelligence"
                                target="_blank"
                                rel="noreferrer"
                            >
                                kalshi-market-intelligence
                            </a>{' '}
                            Apify Actor: market discovery, probability analytics, public trade activity, order book depth, watchlists and
                            monitoring. Every number carries the run it came from, and a missing value is shown as a dash, never as zero.
                        </p>
                        <div className="mt-6 flex flex-wrap items-center gap-3">
                            {me?.user ? (
                                <Link href="/overview">
                                    <Button variant="primary" size="md">
                                        Open the terminal
                                    </Button>
                                </Link>
                            ) : (
                                <>
                                    <Link href="/sign-up">
                                        <Button variant="primary" size="md">
                                            Create a free account
                                        </Button>
                                    </Link>
                                    <Link href="/sign-in">
                                        <Button variant="secondary" size="md">
                                            Sign in
                                        </Button>
                                    </Link>
                                </>
                            )}
                        </div>
                        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-dim">
                            <Lock size={11} /> The terminal is private. The public page shows aggregate counts and three markets only.
                        </p>
                    </div>
                </section>

                <section className="mx-auto max-w-6xl px-4 pb-12">
                    <Panel>
                        <PanelHeader
                            title="Live teaser"
                            subtitle={
                                data?.snapshot
                                    ? data.snapshot.provenance.mode === 'live'
                                        ? `Aggregate counts from the latest imported Actor run${data.snapshot.provenance.runId ? ` (${data.snapshot.provenance.runId})` : ''}`
                                        : 'Sample rows, clearly labelled demo'
                                    : 'Reading the latest snapshot'
                            }
                            action={
                                data?.snapshot ? (
                                    <Badge tone={data.snapshot.provenance.mode === 'live' ? 'up' : 'amber'}>
                                        {data.snapshot.provenance.mode === 'live' ? 'Live actor data' : 'Demo data'}
                                    </Badge>
                                ) : null
                            }
                        />
                        {loading && !data ? (
                            <div className="grid gap-3 p-4 sm:grid-cols-3">
                                {Array.from({ length: 3 }).map((_, index) => (
                                    <div key={index} className="rounded-md border border-line-soft p-3">
                                        <div className="skeleton h-2 w-20" />
                                        <div className="skeleton mt-3 h-4 w-28" />
                                    </div>
                                ))}
                            </div>
                        ) : error && !data ? (
                            <p className="p-4 text-[12px] text-amber">{error}</p>
                        ) : data?.snapshot && data.metrics ? (
                            <>
                                {data.snapshot.provenance.mode === 'demo' ? (
                                    <p className="mx-4 mt-3 rounded border border-amber/30 bg-amber/[0.07] px-3 py-2 text-[11px] leading-relaxed text-amber">
                                        These are generated sample rows, not live prices.{' '}
                                        {data.snapshot.provenance.demoReason ? `Reason: ${data.snapshot.provenance.demoReason}` : ''}
                                    </p>
                                ) : null}
                                <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
                                    <TeaserStat label="Markets in snapshot" value={fmtNumber(data.snapshot.counts.markets)} sub={`${data.snapshot.counts.events} derived event groups`} />
                                    <TeaserStat label="24h volume" value={fmtNumber(data.metrics.volume24h, { compact: true })} sub="contracts traded" />
                                    <TeaserStat label="Open interest" value={fmtNumber(data.metrics.openInterest, { compact: true })} sub="contracts still open" />
                                    <TeaserStat
                                        label="Average probability"
                                        value={fmtProbability(data.metrics.averageProbability)}
                                        sub={data.metrics.medianSpread === null ? 'median spread not reported' : `median spread ${(data.metrics.medianSpread * 100).toFixed(1)}¢`}
                                    />
                                </div>
                                {data.markets.length ? (
                                    <div className="border-t border-line-soft p-4">
                                        <div className="mb-2 text-[10px] uppercase tracking-[0.09em] text-dim">Three most traded markets</div>
                                        <div className="divide-y divide-line-soft rounded-md border border-line-soft">
                                            {data.markets.map((market) => (
                                                <div key={market.ticker} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                                                    <div className="min-w-0 flex-1">
                                                        <div className="truncate text-[12px] text-ink">{market.title ?? market.ticker}</div>
                                                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-dim">
                                                            <span className="font-mono">{market.ticker}</span>
                                                            {market.category ? <span>· {market.category}</span> : null}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-4 text-right">
                                                        <div>
                                                            <div className="tnum text-[12px] text-ink">{fmtProbability(market.impliedProbability)}</div>
                                                            <div className="text-[10px] text-dim">probability</div>
                                                        </div>
                                                        <div>
                                                            <div className="tnum text-[12px] text-ink">{fmtNumber(market.volume24h, { compact: true })}</div>
                                                            <div className="text-[10px] text-dim">24h volume</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <p className="mt-2 text-[10.5px] text-dim">
                                            Collected {new Date(data.snapshot.provenance.collectedAt).toLocaleString('en-US')}. Sign in for the full terminal.
                                        </p>
                                    </div>
                                ) : null}
                            </>
                        ) : (
                            <p className="p-4 text-[12px] text-muted">No snapshot has been imported yet.</p>
                        )}
                    </Panel>
                </section>

                <section className="mx-auto max-w-6xl px-4 pb-12">
                    <h2 className="text-xl font-semibold tracking-tight text-ink">What is inside the terminal</h2>
                    <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
                        Every screen reads the same imported snapshot, and every response states whether the rows are live or demo.
                    </p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {FEATURES.map((feature) => {
                            const Icon = feature.icon;
                            return (
                                <div key={feature.title} className="panel p-3.5">
                                    <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
                                        <Icon size={14} className="text-accent" />
                                        {feature.title}
                                    </div>
                                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{feature.note}</p>
                                </div>
                            );
                        })}
                    </div>
                </section>

                <section id="pricing" className="mx-auto max-w-6xl px-4 pb-16">
                    <h2 className="text-xl font-semibold tracking-tight text-ink">Plans</h2>
                    <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
                        Create an account and use the Free plan for as long as you like. Pro unlocks larger limits and exports.{' '}
                        {data?.billing.configured
                            ? 'Payments are handled by Polar as merchant of record, and the current price is shown on the checkout page.'
                            : 'Online billing is not connected on this deployment yet: the owner grants Pro by hand for now, and the checkout link turns on once Polar is configured.'}
                    </p>
                    <div className="mt-5 grid gap-3 md:grid-cols-2">
                        <Panel>
                            <PanelHeader title="Free" subtitle="Every new account starts here" action={<Badge tone="outline">Free</Badge>} />
                            <ul className="space-y-2 p-4 text-[12px] text-muted">
                                {planRows(data?.plans.free ?? { label: 'Free', markets: 100, watchlists: 3, monitors: 2, csv: false, liveLevels: false, runStart: false }).map((row) => (
                                    <li key={row} className="flex items-start gap-2">
                                        <Check size={13} className="mt-0.5 shrink-0 text-up" />
                                        {row}
                                    </li>
                                ))}
                            </ul>
                            {!me?.user ? (
                                <div className="px-4 pb-4">
                                    <Link href="/sign-up">
                                        <Button variant="secondary" size="sm">
                                            Create a free account
                                        </Button>
                                    </Link>
                                </div>
                            ) : null}
                        </Panel>
                        <Panel>
                            <PanelHeader
                                title="Pro"
                                subtitle={data?.billing.configured === false ? 'Online checkout is not connected on this deployment yet' : 'Billed through Polar, cancel any time'}
                                action={<Badge tone="up">Pro</Badge>}
                            />
                            <ul className="space-y-2 p-4 text-[12px] text-muted">
                                {planRows(data?.plans.pro ?? { label: 'Pro', markets: 5000, watchlists: 50, monitors: 40, csv: true, liveLevels: true, runStart: true }).map((row) => (
                                    <li key={row} className="flex items-start gap-2">
                                        <Check size={13} className="mt-0.5 shrink-0 text-up" />
                                        {row}
                                    </li>
                                ))}
                            </ul>
                            <div className="px-4 pb-4">
                                {me?.user ? (
                                    <Link href="/settings#plan">
                                        <Button variant="primary" size="sm">
                                            View your plan
                                        </Button>
                                    </Link>
                                ) : (
                                    <Link href="/sign-up">
                                        <Button variant="primary" size="sm">
                                            {data?.billing.configured === false ? 'Create a free account' : 'Create an account, then upgrade'}
                                        </Button>
                                    </Link>
                                )}
                            </div>
                        </Panel>
                    </div>
                </section>
            </main>

            <footer className="border-t border-line">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-[10.5px] leading-relaxed text-dim">
                    <span>
                        Data from the kalshi-market-intelligence Apify Actor. Public Kalshi data only. Trades never identify a trader, and a
                        missing value is shown as a dash, never as zero.
                    </span>
                    <span className="flex items-center gap-3">
                        <Link href="/sign-in" className="text-muted hover:text-ink">
                            Sign in
                        </Link>
                        <Link href="/sign-up" className="text-muted hover:text-ink">
                            Create account
                        </Link>
                    </span>
                </div>
            </footer>
        </div>
    );
}

function TeaserStat({ label, value, sub }: { label: string; value: string; sub: string }) {
    return (
        <div className="rounded-md border border-line-soft bg-panel-2/60 p-3">
            <div className="text-[10px] uppercase tracking-[0.08em] text-dim">{label}</div>
            <div className="tnum mt-1 text-[18px] font-semibold text-ink">{value}</div>
            <div className="mt-0.5 text-[10.5px] text-dim">{sub}</div>
        </div>
    );
}
