'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Layers, RefreshCw } from 'lucide-react';
import type { Market, OrderBookLevel, OrderBookView, SnapshotProvenance } from '@/types';
import { useApi } from '@/lib/client/api';
import { fmtCents, fmtDateTime, fmtNumber, fmtProbability } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Panel, PanelHeader, Select, Stat, Table, TD, TH, TR, TableSkeleton } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';
import { DepthChart } from '@/components/charts/terminal-charts';
import { MarketLink } from '@/components/common/market-bits';

interface MarketsResponse {
    rows: Market[];
    total: number;
    provenance: SnapshotProvenance;
}

interface OrderBookResponse {
    ticker: string;
    market: { marketTicker: string; title: string | null; status: string | null; collectedAt: string };
    aggregate: {
        liquidity: Market['liquidity'];
        view: { available: boolean; reason?: string; message?: string; yesContracts?: number | null; noContracts?: number | null; yesNotional?: number | null; noNotional?: number | null; levels?: { yes: number | null; no: number | null } };
        bestYesBid: number | null;
        bestYesAsk: number | null;
        bestNoBid: number | null;
        bestNoAsk: number | null;
        spread: number | null;
    };
    levels: OrderBookView | null;
    provenance: SnapshotProvenance;
    warnings: string[];
}

export default function OrderBookPage() {
    return (
        <Suspense
            fallback={
                <Panel>
                    <TableSkeleton rows={8} columns={5} />
                </Panel>
            }
        >
            <OrderBookInner />
        </Suspense>
    );
}

function OrderBookInner() {
    const search = useSearchParams();
    const initial = search.get('ticker') ?? '';
    const [ticker, setTicker] = useState(initial);
    const [depth, setDepth] = useState(20);
    const [wantLevels, setWantLevels] = useState(false);

    const { data: markets } = useApi<MarketsResponse>('/api/markets?pageSize=100&sort=volume24h&dir=desc');
    const { data, error, loading, refresh } = useApi<OrderBookResponse>(
        ticker ? `/api/orderbook?ticker=${encodeURIComponent(ticker)}${wantLevels ? `&levels=1&depth=${depth}` : ''}` : null,
    );

    useEffect(() => {
        if (!ticker && markets?.rows.length) setTicker(markets.rows[0].marketTicker);
    }, [markets, ticker]);

    useEffect(() => {
        setWantLevels(false);
    }, [ticker]);

    return (
        <div>
            <PageHeader
                title="Order book"
                description="Two sources, never merged: the aggregate depth the Actor stored during its run, and Kalshi's live price levels read on demand for this one market."
                actions={
                    <Button variant="ghost" size="sm" onClick={refresh} loading={loading}>
                        <RefreshCw size={12} /> Reload
                    </Button>
                }
            />

            <Panel className="mb-3">
                <div className="grid gap-2 p-3 md:grid-cols-[2fr_1fr_auto]">
                    <Select
                        value={ticker}
                        onChange={setTicker}
                        ariaLabel="Market"
                        options={[
                            { value: '', label: 'Pick a market' },
                            ...(markets?.rows ?? []).map((market) => ({ value: market.marketTicker, label: `${market.marketTicker} — ${(market.title ?? '').slice(0, 58)}` })),
                        ]}
                    />
                    <Select
                        value={String(depth)}
                        onChange={(value) => setDepth(Number(value))}
                        ariaLabel="Depth"
                        options={[5, 10, 20, 50, 100].map((value) => ({ value: String(value), label: `${value} levels` }))}
                    />
                    <Button variant={wantLevels ? 'secondary' : 'primary'} size="sm" onClick={() => setWantLevels(true)} disabled={!ticker || loading}>
                        <Layers size={12} /> {wantLevels ? 'Reload levels' : 'Read live levels'}
                    </Button>
                </div>
            </Panel>

            {data ? <DataModeNotice provenance={data.provenance} /> : null}
            {error ? (
                <Panel>
                    <ErrorPanel message={error} onRetry={refresh} />
                </Panel>
            ) : null}
            {data ? <Warnings items={data.warnings} /> : null}

            {!ticker ? (
                <Panel>
                    <EmptyState title="Choose a market" message="Pick any market from the imported run to see its stored depth and, on request, Kalshi's live levels." />
                </Panel>
            ) : null}

            {ticker && data ? (
                <>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                        <Link href={`/markets/${encodeURIComponent(data.market.marketTicker)}`} className="text-[13px] font-medium text-ink hover:text-accent">
                            {data.market.title ?? data.market.marketTicker}
                        </Link>
                        <span className="font-mono text-[10.5px] text-dim">{data.market.marketTicker}</span>
                        <Badge tone="outline">{data.market.status ?? 'status unknown'}</Badge>
                        <span className="text-[10.5px] text-dim">snapshot collected {fmtDateTime(data.market.collectedAt)}</span>
                    </div>

                    <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                        <Stat label="Best YES bid" value={fmtCents(data.aggregate.bestYesBid)} sub="from the stored market row" />
                        <Stat label="Best YES ask" value={fmtCents(data.aggregate.bestYesAsk)} sub="stored row" />
                        <Stat label="Spread" value={data.aggregate.spread === null ? '—' : `${(data.aggregate.spread * 100).toFixed(1)}¢`} sub="ask minus bid" />
                        <Stat label="Implied probability" value={fmtProbability(data.aggregate.bestYesBid === null || data.aggregate.bestYesAsk === null ? null : ((data.aggregate.bestYesBid + data.aggregate.bestYesAsk) / 2) * 100)} sub="midpoint of this page's quotes" />
                        <Stat label="Level source" value={wantLevels ? 'Kalshi live' : 'Not loaded'} sub={wantLevels ? 'read now, not cached' : 'stored aggregate only'} />
                    </div>

                    <div className="mb-3 grid gap-3 xl:grid-cols-[1fr_1fr]">
                        <Panel>
                            <PanelHeader title="Stored depth from the Actor run" subtitle="Aggregate by design: the run stores totals, not the level ladder" />
                            <div className="space-y-2 p-3 text-[11px]">
                                {data.aggregate.view.available ? (
                                    <>
                                        <Row label="YES bid contracts" value={fmtNumber(data.aggregate.view.yesContracts ?? null)} />
                                        <Row label="NO bid contracts" value={fmtNumber(data.aggregate.view.noContracts ?? null)} />
                                        <Row label="YES notional at bid" value={data.aggregate.view.yesNotional === null || data.aggregate.view.yesNotional === undefined ? '—' : `$${fmtNumber(data.aggregate.view.yesNotional)}`} />
                                        <Row label="NO notional at bid" value={data.aggregate.view.noNotional === null || data.aggregate.view.noNotional === undefined ? '—' : `$${fmtNumber(data.aggregate.view.noNotional)}`} />
                                        <Row label="YES bid levels" value={fmtNumber(data.aggregate.view.levels?.yes ?? null)} />
                                        <Row label="NO bid levels" value={fmtNumber(data.aggregate.view.levels?.no ?? null)} />
                                        <Row label="Measurement" value={data.aggregate.liquidity.measurement ?? 'reported'} />
                                    </>
                                ) : (
                                    <div className="space-y-2">
                                        <p className="leading-relaxed text-muted">{data.aggregate.view.message}</p>
                                        <p className="text-[10.5px] leading-relaxed text-dim">
                                            This is not zero liquidity. It means the run did not measure depth. Turn on includeOrderbook and set orderbookDepth, then
                                            import a new run.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </Panel>

                        <Panel>
                            <PanelHeader
                                title="Live price levels"
                                subtitle="Read from Kalshi's public order book for this ticker only"
                                action={data.levels?.source === 'kalshi_public_orderbook' ? <Badge tone="accent">live levels</Badge> : <Badge tone="outline">not loaded</Badge>}
                            />
                            {!wantLevels ? (
                                <EmptyState
                                    title="Levels not loaded"
                                    message="Press Read live levels. The dashboard does not read Kalshi on every page load, so nothing is spent unless you ask."
                                />
                            ) : data.levels?.source === 'kalshi_public_orderbook' ? (
                                <div className="p-3">
                                    <DepthChart yesBids={data.levels.yesBids} noBids={data.levels.noBids} />
                                    <div className="mt-2 grid grid-cols-2 gap-2 text-[10.5px] text-dim">
                                        <span>YES contracts: {fmtNumber(data.levels.totals.yesContracts)}</span>
                                        <span>NO contracts: {fmtNumber(data.levels.totals.noContracts)}</span>
                                        <span>YES notional: {data.levels.totals.yesNotional === null ? '—' : `$${fmtNumber(data.levels.totals.yesNotional)}`}</span>
                                        <span>NO notional: {data.levels.totals.noNotional === null ? '—' : `$${fmtNumber(data.levels.totals.noNotional)}`}</span>
                                    </div>
                                </div>
                            ) : (
                                <EmptyState title="No levels returned" message={data.levels?.message ?? 'Kalshi did not return a book for this ticker.'} />
                            )}
                        </Panel>
                    </div>

                    {data.levels?.source === 'kalshi_public_orderbook' ? (
                        <div className="grid gap-3 xl:grid-cols-2">
                            <LevelTable title="YES bids" levels={data.levels.yesBids} tone="up" />
                            <LevelTable title="NO bids" levels={data.levels.noBids} tone="down" />
                        </div>
                    ) : null}

                    <div className="mt-3 panel p-3">
                        <div className="mb-1 text-[11px] font-medium text-ink">How to read a two sided market</div>
                        <ul className="space-y-1 text-[11px] leading-relaxed text-muted">
                            <li>A YES bid at 30 cents and a NO bid at 68 cents means you can buy YES at 32 cents (1 minus the NO bid).</li>
                            <li>The two bids are not independent. Buying NO at 68 cents is the same cash flow as selling YES at 32 cents.</li>
                            <li>An empty book is reported as unavailable, never as a spread of zero.</li>
                        </ul>
                    </div>
                </>
            ) : ticker && !data ? (
                <Panel>
                    <TableSkeleton rows={8} columns={4} />
                </Panel>
            ) : null}
        </div>
    );
}

function LevelTable({ title, levels, tone }: { title: string; levels: OrderBookLevel[]; tone: 'up' | 'down' }) {
    let cumulative = 0;
    const rows = levels.map((level) => {
        cumulative += level.quantity;
        return { ...level, cumulative };
    });
    return (
        <Panel>
            <PanelHeader title={title} subtitle={`${levels.length} level(s)`} />
            {rows.length ? (
                <Table>
                    <thead>
                        <tr>
                            <TH align="right">Price</TH>
                            <TH align="right">Contracts</TH>
                            <TH align="right">Cumulative</TH>
                            <TH align="right">Notional</TH>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((level) => (
                            <TR key={`${tone}-${level.price}`}>
                                <TD align="right" className={tone === 'up' ? 'text-up' : 'text-down'}>{fmtCents(level.price)}</TD>
                                <TD align="right">{fmtNumber(level.quantity)}</TD>
                                <TD align="right" className="text-muted">{fmtNumber(level.cumulative)}</TD>
                                <TD align="right" className="text-muted">{`$${fmtNumber(level.price * level.quantity)}`}</TD>
                            </TR>
                        ))}
                    </tbody>
                </Table>
            ) : (
                <EmptyState title="No levels" message="Kalshi returned no levels on this side." />
            )}
        </Panel>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-dim">{label}</span>
            <span className="tnum text-ink">{value}</span>
        </div>
    );
}
