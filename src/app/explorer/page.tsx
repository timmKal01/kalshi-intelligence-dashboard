'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Filter, Search, Star, X } from 'lucide-react';
import type { Market, SnapshotProvenance } from '@/types';
import { apiSend, download, useApi, useDebounced } from '@/lib/client/api';
import { fmtNumber } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Input, Pager, Panel, PanelHeader, Select, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';
import { MarketLink, ProbabilityCell, SpreadCell, StatusBadge, TwoWayCell, VolumeCell } from '@/components/common/market-bits';

interface MarketsResponse {
    rows: Market[];
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    provenance: SnapshotProvenance;
    categories: string[];
    statuses: string[];
    warnings: string[];
}

interface WatchlistsResponse {
    watchlists: Array<{ id: string; name: string }>;
}

const SORTS = [
    { value: 'volume24h', label: '24h volume' },
    { value: 'volume', label: 'Total volume' },
    { value: 'openInterest', label: 'Open interest' },
    { value: 'probability', label: 'Probability' },
    { value: 'spread', label: 'Spread' },
    { value: 'closeTime', label: 'Close time' },
    { value: 'title', label: 'Title' },
];

const WATCHLIST_NAME = 'Explorer picks';

export default function ExplorerPage() {
    const toast = useToast();
    const [term, setTerm] = useState('');
    const [category, setCategory] = useState('');
    const [status, setStatus] = useState('');
    const [minProbability, setMinProbability] = useState('');
    const [maxSpread, setMaxSpread] = useState('');
    const [minVolume, setMinVolume] = useState('');
    const [sort, setSort] = useState('volume24h');
    const [dir, setDir] = useState('desc');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [busy, setBusy] = useState<string | null>(null);

    const debounced = useDebounced(term, 300);
    const params = useMemo(() => {
        const search = new URLSearchParams({ sort, dir, page: String(page), pageSize: String(pageSize) });
        if (debounced) search.set('q', debounced);
        if (category) search.set('category', category);
        if (status) search.set('status', status);
        if (minProbability) search.set('minProbability', minProbability);
        if (maxSpread) search.set('maxSpread', String(Number(maxSpread) / 100));
        if (minVolume) search.set('minVolume', minVolume);
        return search.toString();
    }, [debounced, category, status, minProbability, maxSpread, minVolume, sort, dir, page, pageSize]);

    const { data, error, loading, refresh } = useApi<MarketsResponse>(`/api/markets?${params}`);
    const { data: watchlists, refresh: refreshWatchlists } = useApi<WatchlistsResponse>('/api/watchlists');

    const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
        setter(value);
        setPage(1);
    };

    const clear = () => {
        setTerm('');
        setCategory('');
        setStatus('');
        setMinProbability('');
        setMaxSpread('');
        setMinVolume('');
        setPage(1);
    };

    const star = async (ticker: string) => {
        setBusy(ticker);
        try {
            let listId = watchlists?.watchlists.find((list) => list.name === WATCHLIST_NAME)?.id;
            if (!listId) {
                const created = await apiSend<{ id: string }>('/api/watchlists', 'POST', { name: WATCHLIST_NAME, tickers: [] });
                listId = created.id;
            }
            await apiSend(`/api/watchlists/${listId}`, 'PATCH', { add: ticker });
            toast.push(`${ticker} added to ${WATCHLIST_NAME}`, 'ok');
            await refreshWatchlists();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not update the watchlist', 'error');
        } finally {
            setBusy(null);
        }
    };

    const activeFilters = [debounced, category, status, minProbability, maxSpread, minVolume].filter(Boolean).length;

    return (
        <div>
            <PageHeader
                title="Market explorer"
                description="Every market in the imported dataset, with server side filtering, sorting and CSV export. Filters exclude missing values rather than treating them as zero."
                actions={
                    <>
                        <Button variant="secondary" size="sm" onClick={() => download(`/api/markets?${params}&format=csv`)} disabled={!data?.total}>
                            <Download size={12} /> Export CSV
                        </Button>
                        <Button variant="ghost" size="sm" onClick={refresh} loading={loading}>
                            Refresh
                        </Button>
                    </>
                }
            />
            {data ? <DataModeNotice provenance={data.provenance} /> : null}
            <Warnings items={data?.warnings ?? []} />

            <Panel className="mb-3">
                <div className="grid gap-2 p-3 md:grid-cols-2 xl:grid-cols-4">
                    <label className="relative block">
                        <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
                        <input
                            value={term}
                            onChange={(event) => resetPage(setTerm)(event.target.value)}
                            placeholder="Ticker, title, event or series"
                            className="w-full rounded-md border border-line bg-[#070d16] py-1.5 pl-7 pr-2.5 text-[12px] text-ink placeholder:text-dim focus:border-accent/50 focus:outline-none"
                        />
                    </label>
                    <Select
                        value={category}
                        onChange={(value) => resetPage(setCategory)(value)}
                        ariaLabel="Category"
                        options={[{ value: '', label: 'All categories' }, ...(data?.categories ?? []).map((value) => ({ value, label: value }))]}
                    />
                    <Select
                        value={status}
                        onChange={(value) => resetPage(setStatus)(value)}
                        ariaLabel="Status"
                        options={[{ value: '', label: 'All statuses' }, ...(data?.statuses ?? []).map((value) => ({ value, label: value }))]}
                    />
                    <div className="flex items-center gap-2">
                        <Select value={sort} onChange={(value) => resetPage(setSort)(value)} ariaLabel="Sort by" options={SORTS} />
                        <Select
                            value={dir}
                            onChange={(value) => resetPage(setDir)(value)}
                            ariaLabel="Direction"
                            options={[
                                { value: 'desc', label: 'High to low' },
                                { value: 'asc', label: 'Low to high' },
                            ]}
                        />
                    </div>
                    <Input value={minProbability} onChange={resetPage(setMinProbability)} placeholder="Min probability %" type="number" min={0} max={100} />
                    <Input value={maxSpread} onChange={resetPage(setMaxSpread)} placeholder="Max spread (cents)" type="number" min={0} max={100} />
                    <Input value={minVolume} onChange={resetPage(setMinVolume)} placeholder="Min total volume" type="number" min={0} />
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] text-dim">
                            <Filter size={12} />
                            {activeFilters ? `${activeFilters} filter(s) active` : 'No filters'}
                        </div>
                        {activeFilters ? (
                            <Button variant="ghost" size="sm" onClick={clear}>
                                <X size={12} /> Clear
                            </Button>
                        ) : null}
                    </div>
                </div>
            </Panel>

            <Panel>
                <PanelHeader
                    title="Markets"
                    subtitle={data ? `${fmtNumber(data.total)} matching row(s) · page ${data.page} of ${data.totalPages}` : 'Loading'}
                    action={
                        <Select
                            value={String(pageSize)}
                            onChange={(value) => {
                                setPageSize(Number(value));
                                setPage(1);
                            }}
                            ariaLabel="Rows per page"
                            options={[25, 50, 100].map((value) => ({ value: String(value), label: `${value} / page` }))}
                        />
                    }
                />
                {error && !data ? <ErrorPanel message={error} onRetry={refresh} /> : null}
                {!data && !error ? <TableSkeleton rows={12} columns={8} /> : null}
                {data ? (
                    data.rows.length ? (
                        <>
                            <Table>
                                <thead>
                                    <tr>
                                        <TH>Market</TH>
                                        <TH>Category</TH>
                                        <TH align="right">YES bid / ask</TH>
                                        <TH align="right">Probability</TH>
                                        <TH align="right">Spread</TH>
                                        <TH align="right">24h vol</TH>
                                        <TH align="right">Open interest</TH>
                                        <TH align="right">Closes</TH>
                                        <TH>Status</TH>
                                        <TH align="center">Watch</TH>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.rows.map((market) => (
                                        <TR key={market.marketTicker}>
                                            <TD className="max-w-[300px]">
                                                <MarketLink ticker={market.marketTicker} title={market.title} />
                                            </TD>
                                            <TD className="text-[11px] text-muted">{market.category ?? <span className="text-dim">—</span>}</TD>
                                            <TD align="right">
                                                <TwoWayCell market={market} />
                                            </TD>
                                            <TD align="right">
                                                <ProbabilityCell value={market.impliedProbability} method={market.probabilityMethod} />
                                            </TD>
                                            <TD align="right">
                                                <SpreadCell value={market.spread} />
                                            </TD>
                                            <TD align="right">
                                                <VolumeCell value={market.volume24h} />
                                            </TD>
                                            <TD align="right">
                                                <VolumeCell value={market.openInterest} />
                                            </TD>
                                            <TD align="right" className="text-[10px] text-dim">
                                                {market.closeTime ? new Date(market.closeTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : '—'}
                                            </TD>
                                            <TD>
                                                <StatusBadge status={market.status} />
                                            </TD>
                                            <TD align="center">
                                                <button
                                                    onClick={() => star(market.marketTicker)}
                                                    disabled={busy === market.marketTicker}
                                                    aria-label={`Add ${market.marketTicker} to watchlist`}
                                                    className="rounded p-1 text-dim transition-colors hover:bg-white/5 hover:text-amber disabled:opacity-40"
                                                >
                                                    <Star size={13} className={busy === market.marketTicker ? 'animate-pulse' : undefined} />
                                                </button>
                                            </TD>
                                        </TR>
                                    ))}
                                </tbody>
                            </Table>
                            <Pager page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
                        </>
                    ) : (
                        <EmptyState
                            title="No market matches these filters"
                            message="Clear a filter, or import a run that covers more markets. A filter on probability or spread excludes markets that have no quote."
                            action={
                                activeFilters ? (
                                    <Button size="sm" onClick={clear}>
                                        Clear filters
                                    </Button>
                                ) : (
                                    <Link href="/runs">
                                        <Button size="sm" variant="primary">
                                            Import a run
                                        </Button>
                                    </Link>
                                )
                            }
                        />
                    )
                ) : null}
            </Panel>

            <p className="mt-2 text-[10.5px] text-dim">
                Starring a market writes it to the durable watchlist store. The watchlist lives on the server, so the same list appears on every device.
            </p>
            <Badge tone="outline" className="mt-2">
                {data ? `${data.rows.length} shown of ${data.total}` : '…'}
            </Badge>
        </div>
    );
}
