'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Search } from 'lucide-react';
import type { SnapshotProvenance, Trade } from '@/types';
import { download, useApi, useDebounced } from '@/lib/client/api';
import { fmtCents, fmtDateTime, fmtNumber } from '@/lib/format';
import { Badge, Button, Checkbox, EmptyState, ErrorPanel, Pager, Panel, PanelHeader, Select, Stat, Table, TD, TH, TR, TableSkeleton } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';
import { MarketLink } from '@/components/common/market-bits';

interface TradesResponse {
    rows: Trade[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    stats: { trades: number; contracts: number; biggest: number; blocks: number };
    tickers: Array<{ ticker: string; title: string | null }>;
    provenance: SnapshotProvenance;
    warnings: string[];
}

export default function TradingActivityPage() {
    const [ticker, setTicker] = useState('');
    const [term, setTerm] = useState('');
    const [minContracts, setMinContracts] = useState('');
    const [blockOnly, setBlockOnly] = useState(false);
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [page, setPage] = useState(1);
    const debounced = useDebounced(term, 300);

    const params = useMemo(() => {
        const search = new URLSearchParams({ page: String(page), pageSize: '50' });
        if (ticker) search.set('ticker', ticker);
        if (debounced) search.set('q', debounced);
        if (minContracts) search.set('minContracts', minContracts);
        if (blockOnly) search.set('blockOnly', 'true');
        if (from) search.set('from', from);
        if (to) search.set('to', to);
        return search.toString();
    }, [ticker, debounced, minContracts, blockOnly, from, to, page]);

    const { data, error, loading, refresh } = useApi<TradesResponse>(`/api/trades?${params}`);

    const reset = () => {
        setTicker('');
        setTerm('');
        setMinContracts('');
        setBlockOnly(false);
        setFrom('');
        setTo('');
        setPage(1);
    };

    return (
        <div>
            <PageHeader
                title="Trading activity"
                description="Public trade prints from the dataset: price, contracts, time and which side took. Public trades never identify who traded, so this page never ranks or names a trader."
                actions={
                    <Button variant="secondary" size="sm" onClick={() => download(`/api/trades?${params}&format=csv`)} disabled={!data?.total}>
                        <Download size={12} /> Export CSV
                    </Button>
                }
            />
            {data ? <DataModeNotice provenance={data.provenance} /> : null}
            <Warnings items={data?.warnings ?? []} />

            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Trades in view" value={fmtNumber(data?.stats.trades ?? null)} sub="after filters" />
                <Stat label="Contracts" value={fmtNumber(data?.stats.contracts ?? null, { compact: true })} sub="sum of printed size" />
                <Stat label="Largest print" value={fmtNumber(data?.stats.biggest ?? null)} sub="contracts in one trade" />
                <Stat label="Block trades" value={fmtNumber(data?.stats.blocks ?? null)} sub="flagged by Kalshi's block field" />
            </div>

            <Panel className="mb-3">
                <div className="grid gap-2 p-3 md:grid-cols-2 xl:grid-cols-4">
                    <Select
                        value={ticker}
                        onChange={(value) => {
                            setTicker(value);
                            setPage(1);
                        }}
                        ariaLabel="Market"
                        options={[
                            { value: '', label: 'All markets with trades' },
                            ...(data?.tickers ?? []).map((row) => ({ value: row.ticker, label: row.title ? `${row.title.slice(0, 52)}` : row.ticker })),
                        ]}
                    />
                    <label className="relative block">
                        <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
                        <input
                            value={term}
                            onChange={(event) => {
                                setTerm(event.target.value);
                                setPage(1);
                            }}
                            placeholder="Filter by ticker or title"
                            className="w-full rounded-md border border-line bg-[#070d16] py-1.5 pl-7 pr-2.5 text-[12px] text-ink placeholder:text-dim focus:border-accent/50 focus:outline-none"
                        />
                    </label>
                    <input
                        value={minContracts}
                        onChange={(event) => {
                            setMinContracts(event.target.value);
                            setPage(1);
                        }}
                        type="number"
                        min={0}
                        placeholder="Min contracts"
                        className="w-full rounded-md border border-line bg-[#070d16] px-2.5 py-1.5 text-[12px] text-ink placeholder:text-dim focus:border-accent/50 focus:outline-none"
                    />
                    <div className="flex items-center gap-3">
                        <Checkbox checked={blockOnly} onChange={setBlockOnly} label="Block trades only" />
                        <Button variant="ghost" size="sm" onClick={reset}>
                            Clear
                        </Button>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-dim">
                        From
                        <input
                            value={from}
                            onChange={(event) => {
                                setFrom(event.target.value);
                                setPage(1);
                            }}
                            type="date"
                            className="w-full rounded-md border border-line bg-[#070d16] px-2 py-1.5 text-[12px] text-ink focus:border-accent/50 focus:outline-none"
                        />
                    </label>
                    <label className="flex items-center gap-2 text-[11px] text-dim">
                        To
                        <input
                            value={to}
                            onChange={(event) => {
                                setTo(event.target.value);
                                setPage(1);
                            }}
                            type="date"
                            className="w-full rounded-md border border-line bg-[#070d16] px-2 py-1.5 text-[12px] text-ink focus:border-accent/50 focus:outline-none"
                        />
                    </label>
                </div>
            </Panel>

            <Panel>
                <PanelHeader
                    title="Trade prints"
                    subtitle={data ? `${fmtNumber(data.total)} trade(s) · newest first` : 'Loading'}
                    action={<Badge tone="outline">public data</Badge>}
                />
                {error && !data ? <ErrorPanel message={error} onRetry={refresh} /> : null}
                {!data && !error ? <TableSkeleton rows={14} columns={7} /> : null}
                {data ? (
                    data.rows.length ? (
                        <>
                            <Table>
                                <thead>
                                    <tr>
                                        <TH>Time</TH>
                                        <TH>Market</TH>
                                        <TH align="right">YES price</TH>
                                        <TH align="right">NO price</TH>
                                        <TH align="right">Contracts</TH>
                                        <TH>Taker side</TH>
                                        <TH>Flags</TH>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.rows.map((trade) => (
                                        <TR key={trade.tradeId}>
                                            <TD className="whitespace-nowrap text-[10.5px] text-muted">{trade.createdAt ? fmtDateTime(trade.createdAt) : '—'}</TD>
                                            <TD className="max-w-[280px]">
                                                <Link href={`/markets/${encodeURIComponent(trade.marketTicker)}`} className="font-mono text-[10.5px] text-muted hover:text-accent">
                                                    {trade.marketTicker}
                                                </Link>
                                            </TD>
                                            <TD align="right">{fmtCents(trade.yesPrice)}</TD>
                                            <TD align="right" className="text-muted">{fmtCents(trade.noPrice)}</TD>
                                            <TD align="right" className={(trade.count ?? 0) >= 1000 ? 'font-medium text-ink' : undefined}>{fmtNumber(trade.count)}</TD>
                                            <TD>
                                                <span className={trade.takerSide === 'yes' ? 'text-[10px] uppercase text-up' : trade.takerSide === 'no' ? 'text-[10px] uppercase text-down' : 'text-[10px] uppercase text-dim'}>
                                                    {trade.takerSide ?? '—'}
                                                </span>
                                            </TD>
                                            <TD>{trade.isBlockTrade ? <Badge tone="amber">block</Badge> : <span className="text-[10px] text-dim">—</span>}</TD>
                                        </TR>
                                    ))}
                                </tbody>
                            </Table>
                            <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
                        </>
                    ) : (
                        <EmptyState
                            title="No trades in this dataset"
                            message="Turn on includeTrades in the Actor run and set tradesPerMarket above zero, then import that run. A market with no trades is not a market with no interest."
                            action={
                                <Link href="/runs" className="text-[11px] text-accent hover:underline">
                                    Open runs
                                </Link>
                            }
                        />
                    )
                ) : null}
            </Panel>

            <div className="mt-3 panel p-3">
                <div className="mb-1 text-[11px] font-medium text-ink">What this page can and cannot tell you</div>
                <ul className="space-y-1 text-[11px] leading-relaxed text-muted">
                    <li>The taker side shows which side crossed the spread. It does not show the resting side's identity or intent.</li>
                    <li>A large print is a large print. It is not evidence of a position size, because a trader can hold both sides.</li>
                    <li>Prices are in dollars per contract, so 0.07 means seven cents, which is a 7% implied probability for YES.</li>
                    <li>Timestamps are Kalshi's creation time for the print, not our collection time.</li>
                </ul>
            </div>
        </div>
    );
}
