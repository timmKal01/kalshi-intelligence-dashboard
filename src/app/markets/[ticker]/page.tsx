'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ExternalLink, Star } from 'lucide-react';
import type { Candle, Market, OrderBookView, SnapshotProvenance, Trade } from '@/types';
import { apiSend, useApi } from '@/lib/client/api';
import { fmtCents, fmtDateTime, fmtNumber, fmtProbability } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Panel, PanelHeader, Stat, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { DataModeNotice, Warnings } from '@/components/common/data-mode';
import { MarketLink, ProbabilityCell, SpreadCell, StatusBadge } from '@/components/common/market-bits';
import { MarketPriceChart } from '@/components/charts/terminal-charts';

interface DetailResponse {
    market: Market;
    candles: Candle[];
    trades: Trade[];
    related: Market[];
    liquidity: { available: boolean; reason?: string; message?: string; yesContracts?: number | null; noContracts?: number | null; yesNotional?: number | null; noNotional?: number | null };
    candleProbability: Array<{ t: string; probability: number | null }>;
    history: { rows: Array<{ t: string; probability: number | null }>; error: string | null; source: string | null } | null;
    provenance: SnapshotProvenance;
    warnings: string[];
}

export default function MarketDetailPage() {
    const params = useParams<{ ticker: string }>();
    const ticker = decodeURIComponent(String(params?.ticker ?? ''));
    const { data, error, loading, refresh } = useApi<DetailResponse>(ticker ? `/api/markets/${encodeURIComponent(ticker)}` : null);
    const toast = useToast();

    if (error) {
        return (
            <div>
                <BackLink />
                <Panel>
                    <ErrorPanel message={error} onRetry={refresh} />
                </Panel>
            </div>
        );
    }
    if (!data) {
        return (
            <div>
                <BackLink />
                <Panel>
                    <TableSkeleton rows={8} columns={5} />
                </Panel>
            </div>
        );
    }

    const market = data.market;
    const fee = market.fees;
    const humanClose = market.closeTime ? fmtDateTime(market.closeTime) : 'not reported';

    return (
        <div>
            <BackLink />
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-ink">{market.title ?? market.marketTicker}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-dim">
                        <span className="font-mono text-muted">{market.marketTicker}</span>
                        {market.eventTicker ? <Link href={`/events?q=${encodeURIComponent(market.eventTicker)}`} className="hover:text-accent">{market.eventTicker}</Link> : null}
                        {market.seriesTicker ? <span>{market.seriesTicker}</span> : null}
                        {market.category ? <Badge tone="outline">{market.category}</Badge> : null}
                        <StatusBadge status={market.status} />
                        <span>Closes {humanClose}</span>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                            try {
                                const lists = await apiSend<{ id: string }>('/api/watchlists', 'POST', {
                                    name: `Watch: ${market.marketTicker}`,
                                    tickers: [market.marketTicker],
                                });
                                toast.push(`Watchlist created (${lists.id.slice(0, 8)})`, 'ok');
                            } catch (caught) {
                                toast.push(caught instanceof Error ? caught.message : 'Could not create the watchlist', 'error');
                            }
                        }}
                    >
                        <Star size={12} /> Save to a new watchlist
                    </Button>
                    <Link href={`/orderbook?ticker=${encodeURIComponent(market.marketTicker)}`}>
                        <Button size="sm" variant="primary">
                            View order book
                        </Button>
                    </Link>
                </div>
            </div>

            <DataModeNotice provenance={data.provenance} />
            <Warnings items={data.warnings} />

            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                <Stat label="Implied probability" value={fmtProbability(market.impliedProbability)} sub={market.probabilityMethod?.replaceAll('_', ' ') ?? 'basis unknown'} />
                <Stat label="YES bid / ask" value={`${fmtCents(market.yesBid)} / ${fmtCents(market.yesAsk)}`} sub="cents per contract" />
                <Stat label="Spread" value={market.spread === null ? '—' : `${(market.spread * 100).toFixed(1)}¢`} sub="YES ask minus YES bid" />
                <Stat label="24h volume" value={fmtNumber(market.volume24h, { compact: true })} sub={`${fmtNumber(market.volume, { compact: true })} all time`} />
                <Stat label="Open interest" value={fmtNumber(market.openInterest, { compact: true })} sub="contracts still open" />
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1.7fr_1fr]">
                <Panel>
                    <PanelHeader
                        title="Probability history"
                        subtitle={
                            data.history?.rows.length
                                ? 'From the Actor snapshot history store'
                                : data.candleProbability.length
                                  ? 'Bid/ask midpoint close per candle in this dataset'
                                  : 'No usable history in this dataset'
                        }
                        action={data.history?.error ? <Badge tone="amber">history error</Badge> : null}
                    />
                    <MarketPriceChart data={data.history?.rows.length ? data.history.rows : data.candleProbability} />
                    {data.history?.error ? <p className="px-3 pb-2 text-[10.5px] text-amber">{data.history.error}</p> : null}
                    {!data.history?.rows.length && !data.candleProbability.length ? (
                        <p className="px-3 pb-2 text-[10.5px] text-dim">
                            Run the Actor in history mode with this ticker, or with historical candles on, then import that run. The line is never filled in
                            from an assumed price path.
                        </p>
                    ) : null}
                </Panel>

                <div className="space-y-3">
                    <Panel>
                        <PanelHeader title="Order book depth" subtitle="Aggregate depth stored by the Actor" />
                        <div className="space-y-2 p-3 text-[11px]">
                            {data.liquidity.available ? (
                                <>
                                    <Row label="YES bid levels" value={String(data.liquidity.yesContracts ?? '—')} />
                                    <Row label="NO bid levels" value={String(data.liquidity.noContracts ?? '—')} />
                                    <Row label="YES bid notional" value={data.liquidity.yesNotional === null || data.liquidity.yesNotional === undefined ? '—' : `$${data.liquidity.yesNotional.toLocaleString()}`} />
                                    <Row label="NO bid notional" value={data.liquidity.noNotional === null || data.liquidity.noNotional === undefined ? '—' : `$${data.liquidity.noNotional.toLocaleString()}`} />
                                </>
                            ) : (
                                <p className="leading-relaxed text-dim">{data.liquidity.message}</p>
                            )}
                            <Link href={`/orderbook?ticker=${encodeURIComponent(market.marketTicker)}`} className="mt-1 inline-block text-[11px] text-accent hover:underline">
                                Open the level view
                            </Link>
                        </div>
                    </Panel>

                    <Panel>
                        <PanelHeader title="Fees" subtitle={fee?.available ? `Taker, as of ${fee.effectiveDate ?? 'the run'}` : 'Not included in this run'} />
                        <div className="space-y-2 p-3 text-[11px]">
                            {fee?.available ? (
                                <>
                                    <Row label="Taker fee / contract" value={fee.takerFeePerContract === undefined ? '—' : `$${fee.takerFeePerContract.toFixed(4)}`} />
                                    <Row label="Maker fee / contract" value={fee.makerFeePerContract === undefined ? '—' : `$${fee.makerFeePerContract.toFixed(4)}`} />
                                    <Row label="Taker fee / 100" value={fee.takerFeePer100 === undefined ? '—' : `$${fee.takerFeePer100.toFixed(2)}`} />
                                    <p className="pt-1 font-mono text-[10px] leading-relaxed text-dim">{fee.formula}</p>
                                </>
                            ) : (
                                <p className="leading-relaxed text-dim">{fee?.reason ?? 'Turn on includeFees in the Actor run to see the taker and maker fee at this price.'}</p>
                            )}
                        </div>
                    </Panel>
                </div>
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1.4fr_1fr]">
                <Panel>
                    <PanelHeader title="Rules" subtitle="As published by Kalshi for this market" />
                    <div className="space-y-2 p-3 text-[11.5px] leading-relaxed text-muted">
                        {market.rulesPrimary ? <p>{market.rulesPrimary}</p> : <p className="text-dim">The run did not include rule text.</p>}
                        {market.rulesSecondary ? <p className="border-t border-line-soft pt-2">{market.rulesSecondary}</p> : null}
                        {market.settlementSources?.length ? (
                            <div className="border-t border-line-soft pt-2">
                                <div className="mb-1 text-[10px] uppercase tracking-[0.08em] text-dim">Settlement sources</div>
                                <ul className="space-y-1">
                                    {market.settlementSources.map((source, index) => (
                                        <li key={`${source.name ?? 'source'}-${index}`} className="flex items-center gap-1.5">
                                            <span className="text-muted">{source.name ?? 'source'}</span>
                                            {source.url ? (
                                                <a href={String(source.url)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 text-accent hover:underline">
                                                    link <ExternalLink size={9} />
                                                </a>
                                            ) : null}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ) : null}
                    </div>
                </Panel>

                <Panel>
                    <PanelHeader title="Market facts" />
                    <div className="space-y-2 p-3 text-[11px]">
                        <Row label="Series" value={market.seriesTicker ?? '—'} />
                        <Row label="Event" value={market.eventTicker ?? '—'} />
                        <Row label="Opened" value={market.openTime ? fmtDateTime(market.openTime) : '—'} />
                        <Row label="Closes" value={humanClose} />
                        <Row label="Expires" value={market.expirationTime ? fmtDateTime(market.expirationTime) : '—'} />
                        <Row label="Source updated" value={market.rawSourceUpdatedAt ? fmtDateTime(market.rawSourceUpdatedAt) : '—'} />
                        <Row label="Collected" value={fmtDateTime(market.collectedAt)} />
                        <Row label="Result" value={market.result ?? 'not settled'} />
                    </div>
                </Panel>
            </div>

            <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr]">
                <Panel>
                    <PanelHeader title="Recent public trades" subtitle={data.trades.length ? 'Price, size, time and taker side only' : 'No trades in this dataset'} />
                    {data.trades.length ? (
                        <Table>
                            <thead>
                                <tr>
                                    <TH>Time</TH>
                                    <TH align="right">YES price</TH>
                                    <TH align="right">Contracts</TH>
                                    <TH>Taker</TH>
                                    <TH>Block</TH>
                                </tr>
                            </thead>
                            <tbody>
                                {data.trades.slice(0, 40).map((trade) => (
                                    <TR key={trade.tradeId}>
                                        <TD className="text-[10.5px] text-muted">{trade.createdAt ? fmtDateTime(trade.createdAt) : '—'}</TD>
                                        <TD align="right">{fmtCents(trade.yesPrice)}</TD>
                                        <TD align="right">{fmtNumber(trade.count)}</TD>
                                        <TD className="text-[10.5px] uppercase text-dim">{trade.takerSide ?? '—'}</TD>
                                        <TD>{trade.isBlockTrade ? <Badge tone="amber">block</Badge> : <span className="text-dim">—</span>}</TD>
                                    </TR>
                                ))}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState title="No public trades" message="Enable includeTrades in the Actor run to collect recent public trades for this market." />
                    )}
                </Panel>

                <Panel>
                    <PanelHeader title="Other markets in this event" subtitle={market.eventTicker ?? 'No event ticker on this row'} />
                    {data.related.length ? (
                        <div className="divide-y divide-line-soft">
                            {data.related.map((row) => (
                                <div key={row.marketTicker} className="flex items-center justify-between gap-2 px-3 py-2">
                                    <MarketLink ticker={row.marketTicker} title={row.title} className="flex-1" />
                                    <ProbabilityCell value={row.impliedProbability} method={row.probabilityMethod} />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <EmptyState title="No sibling markets" message="This run covered a single market, or the event ticker was not present." />
                    )}
                </Panel>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <MiniStat label="NO bid / ask" value={`${fmtCents(market.noBid)} / ${fmtCents(market.noAsk)}`} />
                <MiniStat label="Last trade" value={fmtCents(market.lastPrice)} />
                <MiniStat label="Days of candles" value={String(new Set(data.candles.map((candle) => new Date(candle.time * 1000).toISOString().slice(0, 10))).size)} />
                <MiniStat label="Trades in dataset" value={String(data.trades.length)} />
            </div>
        </div>
    );
}

function BackLink() {
    return (
        <Link href="/explorer" className="mb-2 inline-flex items-center gap-1 text-[11px] text-dim hover:text-accent">
            <ArrowLeft size={12} /> Back to explorer
        </Link>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-start justify-between gap-3">
            <span className="text-dim">{label}</span>
            <span className="tnum max-w-[60%] break-words text-right text-ink">{value}</span>
        </div>
    );
}

function MiniStat({ label, value }: { label: string; value: string }) {
    return (
        <div className="panel px-3 py-2">
            <div className="text-[10px] uppercase tracking-[0.08em] text-dim">{label}</div>
            <div className="tnum mt-0.5 text-[13px] text-ink">{value}</div>
        </div>
    );
}
