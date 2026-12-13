'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type { Market, SnapshotProvenance } from '@/types';
import { useApi, useDebounced } from '@/lib/client/api';
import { fmtDateTime, fmtNumber, fmtProbability } from '@/lib/format';
import { Badge, EmptyState, ErrorPanel, Input, Pager, Panel, PanelHeader, Select, Table, TD, TH, TR, TableSkeleton } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';
import { MarketLink, ProbabilityCell, StatusBadge } from '@/components/common/market-bits';

interface EventSummary {
    eventTicker: string;
    seriesTicker: string | null;
    category: string | null;
    marketCount: number;
    volume24h: number;
    volume: number;
    openInterest: number;
    topMarket: { ticker: string; title: string | null; probability: number | null } | null;
    medianProbability: number | null;
    closesAt: string | null;
    statuses: string[];
}

interface EventsResponse {
    rows: EventSummary[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    categories: string[];
    provenance: SnapshotProvenance;
    warnings: string[];
}

export default function EventsPage() {
    const [term, setTerm] = useState('');
    const [category, setCategory] = useState('');
    const [page, setPage] = useState(1);
    const [openTicker, setOpenTicker] = useState<string | null>(null);
    const debounced = useDebounced(term, 300);

    const params = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (debounced) params.set('q', debounced);
    if (category) params.set('category', category);

    const { data, error, refresh } = useApi<EventsResponse>(`/api/events?${params.toString()}`);

    return (
        <div>
            <PageHeader
                title="Events"
                description="Markets grouped by their Kalshi event ticker. Grouping is derived from market rows, so the totals are exact even though the dataset has no event title field."
            />
            {data ? <DataModeNotice provenance={data.provenance} /> : null}
            <Warnings items={data?.warnings ?? []} />

            <Panel className="mb-3">
                <div className="grid gap-2 p-3 md:grid-cols-[1.6fr_1fr]">
                    <label className="relative block">
                        <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
                        <input
                            value={term}
                            onChange={(event) => {
                                setTerm(event.target.value);
                                setPage(1);
                            }}
                            placeholder="Event ticker, series or leading market title"
                            className="w-full rounded-md border border-line bg-[#070d16] py-1.5 pl-7 pr-2.5 text-[12px] text-ink placeholder:text-dim focus:border-accent/50 focus:outline-none"
                        />
                    </label>
                    <Select
                        value={category}
                        onChange={(value) => {
                            setCategory(value);
                            setPage(1);
                        }}
                        ariaLabel="Category"
                        options={[{ value: '', label: 'All categories' }, ...(data?.categories ?? []).map((value) => ({ value, label: value }))]}
                    />
                </div>
            </Panel>

            <Panel>
                <PanelHeader title="Event groups" subtitle={data ? `${fmtNumber(data.total)} group(s)` : 'Loading'} />
                {error && !data ? <ErrorPanel message={error} onRetry={refresh} /> : null}
                {!data && !error ? <TableSkeleton rows={12} columns={7} /> : null}
                {data ? (
                    data.rows.length ? (
                        <>
                            <Table>
                                <thead>
                                    <tr>
                                        <TH />
                                        <TH>Event</TH>
                                        <TH>Category</TH>
                                        <TH align="right">Markets</TH>
                                        <TH align="right">24h volume</TH>
                                        <TH align="right">Open interest</TH>
                                        <TH align="right">Median probability</TH>
                                        <TH>Closes</TH>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.rows.map((event) => {
                                        const open = openTicker === event.eventTicker;
                                        return (
                                            <Fragment key={event.eventTicker}>
                                                <TR onClick={() => setOpenTicker(open ? null : event.eventTicker)}>
                                                    <TD className="w-6 text-dim">{open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</TD>
                                                    <TD className="max-w-[340px]">
                                                        <div className="truncate text-[12px] text-ink">{event.topMarket?.title ?? event.eventTicker}</div>
                                                        <div className="font-mono text-[10px] text-dim">{event.eventTicker}</div>
                                                    </TD>
                                                    <TD className="text-[11px] text-muted">{event.category ?? '—'}</TD>
                                                    <TD align="right">{fmtNumber(event.marketCount)}</TD>
                                                    <TD align="right">{fmtNumber(event.volume24h, { compact: true })}</TD>
                                                    <TD align="right">{fmtNumber(event.openInterest, { compact: true })}</TD>
                                                    <TD align="right">{fmtProbability(event.medianProbability)}</TD>
                                                    <TD className="whitespace-nowrap text-[10.5px] text-dim">{event.closesAt ? fmtDateTime(event.closesAt) : '—'}</TD>
                                                </TR>
                                                {open ? (
                                                    <tr key={`${event.eventTicker}-detail`}>
                                                        <td colSpan={8} className="border-b border-line-soft bg-[#070c14] p-0">
                                                            <EventDetail eventTicker={event.eventTicker} />
                                                        </td>
                                                    </tr>
                                                ) : null}
                                            </Fragment>
                                        );
                                    })}
                                </tbody>
                            </Table>
                            <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
                        </>
                    ) : (
                        <EmptyState
                            title="No event groups"
                            message="The dataset has no market rows with an event ticker, or the filters exclude all of them."
                            action={
                                <Link href="/runs" className="text-[11px] text-accent hover:underline">
                                    Import a run
                                </Link>
                            }
                        />
                    )
                ) : null}
            </Panel>
        </div>
    );
}

function EventDetail({ eventTicker }: { eventTicker: string }) {
    const { data, error, loading } = useApi<{ summary: EventSummary | null; markets: Market[]; warnings: string[] }>(
        `/api/events/${encodeURIComponent(eventTicker)}`,
    );

    if (error) return <div className="px-3 py-2 text-[11px] text-down">{error}</div>;
    if (loading || !data) return <div className="px-3 py-3 text-[11px] text-dim">Loading markets…</div>;

    return (
        <div className="px-3 py-2">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-dim">
                <Badge tone="outline">{eventTicker}</Badge>
                <span>{data.markets.length} market(s) in this event</span>
                {data.markets[0]?.seriesTicker ? <span>series {data.markets[0].seriesTicker}</span> : null}
                {data.markets[0]?.status ? <StatusBadge status={data.markets[0].status} /> : null}
            </div>
            <Table>
                <thead>
                    <tr>
                        <TH>Market</TH>
                        <TH align="right">Probability</TH>
                        <TH align="right">24h volume</TH>
                        <TH align="right">Open interest</TH>
                        <TH>Status</TH>
                    </tr>
                </thead>
                <tbody>
                    {data.markets.map((market) => (
                        <TR key={market.marketTicker}>
                            <TD className="max-w-[360px]">
                                <MarketLink ticker={market.marketTicker} title={market.title} />
                            </TD>
                            <TD align="right">
                                <ProbabilityCell value={market.impliedProbability} method={market.probabilityMethod} />
                            </TD>
                            <TD align="right" className="text-[11px] text-muted">{fmtNumber(market.volume24h, { compact: true })}</TD>
                            <TD align="right" className="text-[11px] text-muted">{fmtNumber(market.openInterest, { compact: true })}</TD>
                            <TD>
                                <StatusBadge status={market.status} />
                            </TD>
                        </TR>
                    ))}
                </tbody>
            </Table>
        </div>
    );
}
