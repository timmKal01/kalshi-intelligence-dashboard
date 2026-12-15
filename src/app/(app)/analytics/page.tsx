'use client';

import Link from 'next/link';
import type { SnapshotCounts, SnapshotProvenance } from '@/types';
import { useApi } from '@/lib/client/api';
import { fmtCents, fmtMoney, fmtNumber, fmtProbability } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Panel, PanelHeader, RefreshButton, Stat, Table, TD, TH, TR, TableSkeleton } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';
import { CategoryBars, EmptyChart, ProbabilityChart, ProbabilityHistogram } from '@/components/charts/terminal-charts';
import { MarketLink } from '@/components/common/market-bits';

interface PickedMarket {
    ticker: string;
    title: string | null;
    category: string | null;
    probability: number | null;
    spread: number | null;
    volume24h: number | null;
}

interface AnalyticsResponse {
    provenance: SnapshotProvenance;
    counts: SnapshotCounts;
    warnings: string[];
    distribution: Array<{ bucket: string; mid: number; count: number }>;
    priced: number;
    unpriced: number;
    categories: Array<{
        category: string;
        markets: number;
        priced: number;
        volume24h: number;
        openInterest: number;
        medianProbability: number | null;
        medianSpread: number | null;
    }>;
    spread: {
        median: number | null;
        average: number | null;
        quoted: number;
        tightest: PickedMarket[];
        widest: PickedMarket[];
    };
    extremes: { highest: PickedMarket[]; lowest: PickedMarket[] };
    liquidity: {
        marketsWithDepth: number;
        marketsWithoutDepth: number;
        yesContracts: number | null;
        noContracts: number | null;
        yesNotional: number | null;
        noNotional: number | null;
    };
    coverage: { markets: number; withTrades: number; withCandles: number; withFees: number; withSettlementSources: number; priced: number };
    movers: Array<{ ticker: string; title: string; change: number; from: number | null; to: number | null }>;
    series: Array<{ t: string; probability: number | null; count: number }>;
}

export default function AnalyticsPage() {
    const { data, error, loading, refresh } = useApi<AnalyticsResponse>('/api/analytics');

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
                <TableSkeleton rows={10} columns={5} />
            </Panel>
        );
    }

    return (
        <div>
            <PageHeader
                title="Market analytics"
                description="Derived measures over the imported dataset: where probability is concentrated, which categories carry the activity, how wide spreads are, and what the data does not cover."
                actions={<RefreshButton onClick={refresh} loading={loading} />}
            />
            <DataModeNotice provenance={data.provenance} />
            <Warnings items={data.warnings} />

            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Priced markets" value={fmtNumber(data.priced)} sub={`${fmtNumber(data.unpriced)} unpriced, shown as a dash`} />
                <Stat label="Median spread" value={data.spread.median === null ? '—' : `${(data.spread.median * 100).toFixed(1)}¢`} sub={`${data.spread.quoted} markets quote both sides`} />
                <Stat label="Markets with depth" value={fmtNumber(data.liquidity.marketsWithDepth)} sub={`${fmtNumber(data.liquidity.marketsWithoutDepth)} without order-book depth`} />
                <Stat label="Coverage" value={`${data.coverage.withCandles} / ${data.coverage.markets}`} sub="markets with candle history" />
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1.4fr_1fr]">
                <Panel>
                    <PanelHeader title="Probability distribution" subtitle="Every priced market, bucketed by implied probability" action={<Badge tone="outline">midpoint basis</Badge>} />
                    <ProbabilityHistogram data={data.distribution} />
                    <p className="border-t border-line-soft px-3 py-2 text-[10.5px] leading-relaxed text-dim">
                        Green bars sit above a 50% midpoint and red bars below it. The colours show which side of even odds the market sits on, not a
                        recommendation.
                    </p>
                </Panel>
                <Panel>
                    <PanelHeader title="Volume by category" subtitle="24h contracts traded" />
                    <CategoryBars data={data.categories.map((row) => ({ category: row.category, markets: row.markets, volume24h: row.volume24h }))} />
                </Panel>
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1.4fr_1fr]">
                <Panel>
                    <PanelHeader title="Mean probability over time" subtitle="Average of the per-market candle midpoints" />
                    <ProbabilityChart data={data.series} />
                </Panel>
                <Panel>
                    <PanelHeader title="Data coverage" subtitle="What this run actually collected" />
                    <div className="space-y-2 p-3 text-[11px]">
                        <CoverageRow label="Markets in dataset" value={fmtNumber(data.coverage.markets)} total={data.coverage.markets} />
                        <CoverageRow label="With a usable quote" value={fmtNumber(data.coverage.priced)} total={data.coverage.markets} />
                        <CoverageRow label="With candle history" value={fmtNumber(data.coverage.withCandles)} total={data.coverage.markets} />
                        <CoverageRow label="With public trades" value={fmtNumber(data.coverage.withTrades)} total={data.coverage.markets} />
                        <CoverageRow label="With fee detail" value={fmtNumber(data.coverage.withFees)} total={data.coverage.markets} />
                        <CoverageRow label="With settlement sources" value={fmtNumber(data.coverage.withSettlementSources)} total={data.coverage.markets} />
                        <p className="pt-1 text-[10px] leading-relaxed text-dim">
                            A market without a quote is not a market at 0%. It has no bid and no recent trade, so no probability is derived from it.
                        </p>
                    </div>
                </Panel>
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-2">
                <Panel>
                    <PanelHeader title="Highest probability" subtitle="Markets the data prices closest to certain" />
                    {data.extremes.highest.length ? (
                        <ExtremeTable rows={data.extremes.highest} />
                    ) : (
                        <EmptyState title="No priced markets" message="Import a run with market rows that carry quotes." />
                    )}
                </Panel>
                <Panel>
                    <PanelHeader title="Lowest probability" subtitle="Markets the data prices closest to impossible" />
                    {data.extremes.lowest.length ? (
                        <ExtremeTable rows={data.extremes.lowest} />
                    ) : (
                        <EmptyState title="No priced markets" />
                    )}
                </Panel>
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-2">
                <Panel>
                    <PanelHeader title="Tightest spreads" subtitle="Cheapest round trip in the current book" />
                    {data.spread.tightest.length ? <ExtremeTable rows={data.spread.tightest} showSpread /> : <EmptyChart label="No market quotes both sides." />}
                </Panel>
                <Panel>
                    <PanelHeader title="Widest spreads" subtitle="Thinnest two-sided books" />
                    {data.spread.widest.length ? <ExtremeTable rows={data.spread.widest} showSpread /> : <EmptyChart label="No market quotes both sides." />}
                </Panel>
            </div>

            <Panel className="mb-3">
                <PanelHeader title="Category detail" subtitle="Median figures are taken only from markets that report the value" />
                <Table>
                    <thead>
                        <tr>
                            <TH>Category</TH>
                            <TH align="right">Markets</TH>
                            <TH align="right">Priced</TH>
                            <TH align="right">24h volume</TH>
                            <TH align="right">Open interest</TH>
                            <TH align="right">Median probability</TH>
                            <TH align="right">Median spread</TH>
                        </tr>
                    </thead>
                    <tbody>
                        {data.categories.map((row) => (
                            <TR key={row.category}>
                                <TD className="text-[12px] text-ink">{row.category}</TD>
                                <TD align="right">{fmtNumber(row.markets)}</TD>
                                <TD align="right">{fmtNumber(row.priced)}</TD>
                                <TD align="right">{fmtNumber(row.volume24h, { compact: true })}</TD>
                                <TD align="right">{fmtNumber(row.openInterest, { compact: true })}</TD>
                                <TD align="right">{fmtProbability(row.medianProbability)}</TD>
                                <TD align="right">{row.medianSpread === null ? '—' : `${(row.medianSpread * 100).toFixed(1)}¢`}</TD>
                            </TR>
                        ))}
                    </tbody>
                </Table>
            </Panel>

            <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr]">
                <Panel>
                    <PanelHeader title="Largest probability moves" subtitle="First to last candle per market, in points" />
                    {data.movers.length ? (
                        <Table>
                            <thead>
                                <tr>
                                    <TH>Market</TH>
                                    <TH align="right">From</TH>
                                    <TH align="right">To</TH>
                                    <TH align="right">Change</TH>
                                </tr>
                            </thead>
                            <tbody>
                                {data.movers.map((mover) => (
                                    <TR key={mover.ticker}>
                                        <TD className="max-w-[320px]">
                                            <MarketLink ticker={mover.ticker} title={mover.title} />
                                        </TD>
                                        <TD align="right" className="text-[11px] text-muted">{fmtProbability(mover.from)}</TD>
                                        <TD align="right" className="text-[11px] text-muted">{fmtProbability(mover.to)}</TD>
                                        <TD align="right" className={mover.change >= 0 ? 'text-up' : 'text-down'}>
                                            {mover.change > 0 ? '+' : ''}
                                            {mover.change.toFixed(2)} pts
                                        </TD>
                                    </TR>
                                ))}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState
                            title="No move data"
                            message="Moves need candle history. Turn on includeHistoricalCandles in the Actor run."
                            action={
                                <Link href="/runs">
                                    <Button size="sm" variant="primary">
                                        Open runs
                                    </Button>
                                </Link>
                            }
                        />
                    )}
                </Panel>

                <Panel>
                    <PanelHeader title="Stored order-book depth" subtitle="Only markets collected with order books" />
                    <div className="space-y-2 p-3 text-[11px]">
                        {data.liquidity.marketsWithDepth ? (
                            <>
                                <Row label="YES bid contracts" value={fmtNumber(data.liquidity.yesContracts)} />
                                <Row label="NO bid contracts" value={fmtNumber(data.liquidity.noContracts)} />
                                <Row label="YES notional at bid" value={fmtMoney(data.liquidity.yesNotional)} />
                                <Row label="NO notional at bid" value={fmtMoney(data.liquidity.noNotional)} />
                                <Row label="Markets measured" value={fmtNumber(data.liquidity.marketsWithDepth)} />
                            </>
                        ) : (
                            <p className="leading-relaxed text-dim">
                                No market in this dataset carries depth. Turn on includeOrderbook in the Actor run, or open a single market and read
                                Kalshi's live book from the Order Book page.
                            </p>
                        )}
                    </div>
                </Panel>
            </div>
        </div>
    );
}

function CoverageRow({ label, value, total }: { label: string; value: string; total: number }) {
    const numeric = Number(value.replaceAll(',', ''));
    const share = total > 0 && Number.isFinite(numeric) ? Math.min(100, (numeric / total) * 100) : 0;
    return (
        <div>
            <div className="flex items-center justify-between">
                <span className="text-dim">{label}</span>
                <span className="tnum text-ink">{value}</span>
            </div>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/[0.05]">
                <span className="block h-full rounded-full bg-accent/60" style={{ width: `${Math.max(1, share)}%` }} />
            </span>
        </div>
    );
}

function ExtremeTable({ rows, showSpread = false }: { rows: PickedMarket[]; showSpread?: boolean }) {
    return (
        <Table>
            <thead>
                <tr>
                    <TH>Market</TH>
                    <TH align="right">Probability</TH>
                    {showSpread ? <TH align="right">Spread</TH> : null}
                    <TH align="right">24h volume</TH>
                </tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <TR key={row.ticker}>
                        <TD className="max-w-[260px]">
                            <MarketLink ticker={row.ticker} title={row.title} />
                        </TD>
                        <TD align="right">{fmtProbability(row.probability)}</TD>
                        {showSpread ? <TD align="right">{row.spread === null ? '—' : fmtCents(row.spread)}</TD> : null}
                        <TD align="right" className="text-[11px] text-muted">{fmtNumber(row.volume24h, { compact: true })}</TD>
                    </TR>
                ))}
            </tbody>
        </Table>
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
