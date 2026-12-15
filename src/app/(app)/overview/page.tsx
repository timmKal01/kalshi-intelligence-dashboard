'use client';

import Link from 'next/link';
import { Activity, Clock, Database, Layers, Percent, ShieldAlert, Star, TrendingUp, Users } from 'lucide-react';
import type { Overview } from '@/types';
import { useApi } from '@/lib/client/api';
import { fmtDateTime, fmtDuration, fmtMoney, fmtNumber, fmtProbability, fmtRelative } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Panel, PanelHeader, RefreshButton, Table, TD, TH, TR, TableSkeleton, Stat } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';
import { MarketPriceChart, ProbabilityChart, VolumeChart } from '@/components/charts/terminal-charts';
import { MarketLink, MethodNote, ProbabilityCell, StatusBadge, VolumeCell } from '@/components/common/market-bits';

export default function OverviewPage() {
    const { data, error, loading, refresh } = useApi<Overview>('/api/overview', { refreshMs: 120_000 });

    if (error && !data) {
        return (
            <Panel>
                <ErrorPanel message={error} onRetry={refresh} />
            </Panel>
        );
    }
    if (!data) {
        return (
            <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, index) => (
                        <div key={index} className="panel h-[74px] p-3">
                            <div className="skeleton h-2 w-16" />
                            <div className="skeleton mt-3 h-4 w-24" />
                        </div>
                    ))}
                </div>
                <Panel>
                    <TableSkeleton rows={10} columns={6} />
                </Panel>
            </div>
        );
    }

    const metrics = data.metrics;
    const demo = data.provenance.mode === 'demo';
    const hasHistory = data.probabilitySeries.length > 0;

    return (
        <div>
            <PageHeader
                title="Market overview"
                description="What the latest imported Actor run says about the prediction markets it covers: depth of activity, where probability sits, and what changed."
                actions={<RefreshButton onClick={refresh} loading={loading} />}
            />
            <DataModeNotice provenance={data.provenance} />
            <Warnings items={data.warnings} />

            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Active markets" value={fmtNumber(metrics.activeMarkets)} sub={`${data.counts.events} event groups`} icon={<Layers size={13} />} />
                <Stat label="24h volume" value={fmtNumber(metrics.volume24h, { compact: true })} sub="contracts traded in 24h" icon={<Activity size={13} />} />
                <Stat label="Open interest" value={fmtNumber(metrics.openInterest, { compact: true })} sub="contracts still open" icon={<Database size={13} />} />
                <Stat
                    label="Average probability"
                    value={<span title={metrics.avgProbabilityBasis === 'midpoint' ? 'Every average uses the bid/ask midpoint' : 'A mix of midpoint, last trade and one-sided quotes'}>{fmtProbability(metrics.averageProbability)}</span>}
                    sub={metrics.avgProbabilityBasis === 'midpoint' ? 'mean bid/ask midpoint' : 'mixed basis, see tooltip'}
                    icon={<Percent size={13} />}
                />
                <Stat label="Median spread" value={metrics.medianSpread === null ? '—' : `${(metrics.medianSpread * 100).toFixed(1)}¢`} sub="YES bid to YES ask" icon={<TrendingUp size={13} />} />
                <Stat label="Priced market share" value={metrics.pricedShare === null ? '—' : `${metrics.pricedShare}%`} sub="markets with a usable quote" icon={<Users size={13} />} />
                <Stat label="Watched" value={fmtNumber(metrics.watchlistMarkets)} sub={`${metrics.monitored} enabled monitor(s)`} icon={<Star size={13} />} />
                <Stat
                    label="Attention flags"
                    value={fmtNumber(metrics.unusualActivity)}
                    sub={`${metrics.approachingResolution} close within 7 days · ${metrics.recentlyListed} listed this week`}
                    icon={<ShieldAlert size={13} />}
                />
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1.6fr_1fr]">
                <Panel>
                    <PanelHeader
                        title="Implied probability"
                        subtitle={hasHistory ? 'Daily mean across markets that have candles' : 'No candle history imported yet'}
                        action={data.provenance.mode === 'live' ? <Badge tone="outline">from candles</Badge> : <Badge tone="amber">demo</Badge>}
                    />
                    <ProbabilityChart data={data.probabilitySeries} />
                </Panel>
                <Panel>
                    <PanelHeader title="Volume by day" subtitle="Contracts traded per candle day" />
                    <VolumeChart data={data.volumeSeries} />
                </Panel>
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1.6fr_1fr]">
                <Panel>
                    <PanelHeader
                        title="Most traded markets"
                        subtitle="Ranked by 24h volume in this snapshot"
                        action={
                            <Link href="/explorer" className="text-[11px] text-accent hover:underline">
                                Open explorer
                            </Link>
                        }
                    />
                    {data.topByVolume.length ? (
                        <Table>
                            <thead>
                                <tr>
                                    <TH>Market</TH>
                                    <TH>Category</TH>
                                    <TH align="right">Probability</TH>
                                    <TH align="right">24h volume</TH>
                                    <TH align="right">Spread</TH>
                                    <TH>Status</TH>
                                </tr>
                            </thead>
                            <tbody>
                                {data.topByVolume.map((market) => (
                                    <TR key={market.marketTicker}>
                                        <TD>
                                            <MarketLink ticker={market.marketTicker} title={market.title} />
                                        </TD>
                                        <TD className="text-[11px] text-muted">{market.category ?? '—'}</TD>
                                        <TD align="right">
                                            <ProbabilityCell value={market.impliedProbability} />
                                        </TD>
                                        <TD align="right">
                                            <VolumeCell value={market.volume} />
                                        </TD>
                                        <TD align="right" className="text-[11px] text-muted">
                                            {market.spread === null ? <span className="text-dim">—</span> : `${(market.spread * 100).toFixed(1)}¢`}
                                        </TD>
                                        <TD>
                                            <StatusBadge status={market.status} />
                                        </TD>
                                    </TR>
                                ))}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState
                            title="No markets in this snapshot"
                            message="Import a successful run from the Runs page, or start a discovery run."
                            action={
                                <Link href="/runs">
                                    <Button variant="primary" size="sm">
                                        Open runs
                                    </Button>
                                </Link>
                            }
                        />
                    )}
                </Panel>

                <div className="space-y-3">
                    <Panel>
                        <PanelHeader
                            title="Largest moves"
                            subtitle={data.topMovers.length ? 'Change in probability points, first to last candle' : 'Needs candle history'}
                        />
                        {data.topMovers.length ? (
                            <div className="divide-y divide-line-soft">
                                {data.topMovers.map((mover) => (
                                    <div key={mover.ticker} className="flex items-center justify-between gap-3 px-3 py-2">
                                        <MarketLink ticker={mover.ticker} title={mover.title} className="flex-1" />
                                        <div className="shrink-0 text-right">
                                            <div className={`tnum text-[12px] ${mover.change > 0 ? 'text-up' : mover.change < 0 ? 'text-down' : 'text-muted'}`}>
                                                {mover.change > 0 ? '+' : ''}
                                                {mover.change.toFixed(2)} pts
                                            </div>
                                            <div className="tnum text-[10px] text-dim">
                                                {fmtProbability(mover.from, 1)} → {fmtProbability(mover.to, 1)}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <EmptyState
                                title="No historical candles"
                                message="Moves need at least two candles per market. Run the Actor with includeHistoricalCandles on, then import that run."
                            />
                        )}
                    </Panel>

                    <Panel>
                        <PanelHeader title="Largest open interest" subtitle="Contracts still held" />
                        {data.topByOpenInterest.length ? (
                            <div className="divide-y divide-line-soft">
                                {data.topByOpenInterest.map((market) => (
                                    <div key={market.marketTicker} className="flex items-center justify-between gap-3 px-3 py-2">
                                        <MarketLink ticker={market.marketTicker} title={market.title} className="flex-1" />
                                        <span className="tnum shrink-0 text-[12px] text-ink">{fmtNumber(market.openInterest, { compact: true })}</span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <EmptyState title="No open interest reported" />
                        )}
                    </Panel>
                </div>
            </div>

            <div className="grid gap-3 xl:grid-cols-[1fr_1fr_1.1fr]">
                <Panel>
                    <PanelHeader title="Recently updated at source" subtitle="Kalshi's own update timestamp, not our import time" />
                    {data.recentlyUpdated.length ? (
                        <div className="divide-y divide-line-soft">
                            {data.recentlyUpdated.map((market) => (
                                <div key={market.marketTicker} className="flex items-center justify-between gap-2 px-3 py-2">
                                    <MarketLink ticker={market.marketTicker} title={market.title} className="flex-1" />
                                    <span className="shrink-0 text-[10px] text-dim">{fmtRelative(market.rawSourceUpdatedAt ?? market.collectedAt)}</span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <EmptyState title="Nothing to show" />
                    )}
                </Panel>

                <Panel>
                    <PanelHeader title="Notes from the run" subtitle="Uncharged rows the Actor returned" />
                    {data.notes.length ? (
                        <div className="divide-y divide-line-soft">
                            {data.notes.map((note) => (
                                <p key={note} className="px-3 py-2 text-[11px] leading-relaxed text-muted">
                                    {note}
                                </p>
                            ))}
                        </div>
                    ) : (
                        <EmptyState title="No notes" message="A run with rows normally has none." />
                    )}
                </Panel>

                <Panel>
                    <PanelHeader
                        title="Recent actor runs"
                        subtitle={demo ? 'Unavailable in demo mode' : 'Newest first'}
                        action={
                            <Link href="/runs" className="text-[11px] text-accent hover:underline">
                                All runs
                            </Link>
                        }
                    />
                    {data.runs.length ? (
                        <Table>
                            <thead>
                                <tr>
                                    <TH>Run</TH>
                                    <TH>Status</TH>
                                    <TH align="right">Rows</TH>
                                    <TH align="right">Duration</TH>
                                    <TH align="right">Started</TH>
                                </tr>
                            </thead>
                            <tbody>
                                {data.runs.slice(0, 6).map((run) => (
                                    <TR key={run.id}>
                                        <TD className="font-mono text-[10px] text-muted">{run.id.slice(0, 10)}</TD>
                                        <TD>
                                            <span className={run.status === 'SUCCEEDED' ? 'text-[10px] uppercase text-up' : run.status === 'FAILED' ? 'text-[10px] uppercase text-down' : 'text-[10px] uppercase text-amber'}>
                                                {run.status}
                                            </span>
                                        </TD>
                                        <TD align="right" className="text-[11px] text-muted">
                                            {fmtNumber(run.stats?.itemCount ?? null)}
                                        </TD>
                                        <TD align="right" className="text-[11px] text-muted">
                                            {fmtDuration(run.stats?.durationMillis)}
                                        </TD>
                                        <TD align="right" className="text-[10px] text-dim">
                                            {run.startedAt ? fmtRelative(run.startedAt) : '—'}
                                        </TD>
                                    </TR>
                                ))}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState
                            title="No runs visible"
                            message={demo ? 'The dashboard is serving demo rows, so it does not call Apify.' : 'The Actor has no runs this token can see.'}
                            icon={<Clock size={18} />}
                        />
                    )}
                    {data.lastRun ? (
                        <div className="border-t border-line-soft px-3 py-2 text-[10.5px] text-dim">
                            Last run finished {data.lastRun.finishedAt ? fmtDateTime(data.lastRun.finishedAt) : 'not finished'} · usage{' '}
                            {data.lastRun.usageTotalUsd === null || data.lastRun.usageTotalUsd === undefined ? 'not reported' : fmtMoney(data.lastRun.usageTotalUsd)}
                        </div>
                    ) : null}
                </Panel>
            </div>

            <div className="mt-3 grid gap-3 xl:grid-cols-[1.6fr_1fr]">
                <Panel>
                    <PanelHeader title="Probability curve, most traded market" subtitle="Bid/ask midpoint close of each candle" />
                    <TopMarketChart tickers={data.topByVolume.slice(0, 1).map((market) => market.marketTicker)} />
                </Panel>
                <Panel>
                    <PanelHeader title="Reading this page" />
                    <ul className="space-y-2 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                        <li>
                            <span className="text-ink">Probability</span> is the YES bid/ask midpoint when both sides exist, then the last trade, then a
                            one-sided quote. <MethodNote method="yes_bid_ask_midpoint" />
                        </li>
                        <li>
                            <span className="text-ink">A dash</span> means the field was not in the dataset. It never means zero.
                        </li>
                        <li>
                            <span className="text-ink">Volume</span> is a contract count. One contract pays $1 if it resolves in your favour.
                        </li>
                        <li>
                            <span className="text-ink">Event groups</span> are derived from market tickers, because the Actor returns market rows, not event
                            rows.
                        </li>
                    </ul>
                </Panel>
            </div>
        </div>
    );
}

/** Loads one market so the overview can show a real curve without duplicating the detail page. */
function TopMarketChart({ tickers }: { tickers: string[] }) {
    const ticker = tickers[0];
    const { data } = useApi<{ candleProbability: Array<{ t: string; probability: number | null }> }>(
        ticker ? `/api/markets/${encodeURIComponent(ticker)}` : null,
    );
    if (!ticker) return <div className="px-3 py-6 text-[11px] text-dim">No market available.</div>;
    return <MarketPriceChart data={data?.candleProbability ?? []} />;
}
