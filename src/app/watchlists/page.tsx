'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus, Star, Trash2, X } from 'lucide-react';
import type { SnapshotProvenance, Watchlist } from '@/types';
import { apiSend, useApi } from '@/lib/client/api';
import { fmtNumber, fmtProbability } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Input, Panel, PanelHeader, RefreshButton, Stat, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { DataModeNotice, PageHeader, Warnings } from '@/components/common/data-mode';

interface Member {
    title: string | null;
    category: string | null;
    status: string | null;
    impliedProbability: number | null;
    spread: number | null;
    volume24h: number | null;
    closeTime: string | null;
}

interface WatchlistsResponse {
    watchlists: Watchlist[];
    stats: Record<string, { markets: number; missing: number; averageProbability: number | null; volume24h: number; bestProbabilityTicker: string | null }>;
    members: Record<string, Member>;
    provenance: SnapshotProvenance;
    warnings: string[];
}

export default function WatchlistsPage() {
    const toast = useToast();
    const { data, error, loading, refresh } = useApi<WatchlistsResponse>('/api/watchlists');
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const [adding, setAdding] = useState<Record<string, string>>({});

    const create = async () => {
        if (!name.trim()) return;
        setSaving(true);
        try {
            await apiSend('/api/watchlists', 'POST', { name, tickers: [] });
            setName('');
            await refresh();
            toast.push('Watchlist created', 'ok');
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not create the watchlist', 'error');
        } finally {
            setSaving(false);
        }
    };

    const addTicker = async (watchlist: Watchlist) => {
        const ticker = (adding[watchlist.id] ?? '').trim();
        if (!ticker) return;
        try {
            await apiSend(`/api/watchlists/${watchlist.id}`, 'PATCH', { add: ticker });
            setAdding((current) => ({ ...current, [watchlist.id]: '' }));
            await refresh();
            toast.push(`${ticker} added`, 'ok');
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not add the ticker', 'error');
        }
    };

    const removeTicker = async (watchlist: Watchlist, ticker: string) => {
        try {
            await apiSend(`/api/watchlists/${watchlist.id}`, 'PATCH', { remove: ticker });
            await refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not remove the ticker', 'error');
        }
    };

    const removeList = async (watchlist: Watchlist) => {
        try {
            await apiSend(`/api/watchlists/${watchlist.id}`, 'DELETE');
            await refresh();
            toast.push('Watchlist deleted', 'ok');
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not delete the watchlist', 'error');
        }
    };

    if (error && !data) {
        return (
            <Panel>
                <ErrorPanel message={error} onRetry={refresh} />
            </Panel>
        );
    }

    const totalWatched = data ? new Set(data.watchlists.flatMap((list) => list.tickers)).size : 0;

    return (
        <div>
            <PageHeader
                title="Watchlists"
                description="Server side lists that survive a reload and follow you across devices. A ticker that the current run did not return is kept and marked, never silently dropped."
                actions={<RefreshButton onClick={refresh} loading={loading} />}
            />
            {data ? <DataModeNotice provenance={data.provenance} /> : null}
            {data ? <Warnings items={data.warnings} /> : null}

            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Watchlists" value={fmtNumber(data?.watchlists.length ?? null)} sub="capped at 50" />
                <Stat label="Distinct tickers" value={fmtNumber(totalWatched)} sub="across every list" />
                <Stat label="Resolved in this run" value={fmtNumber(data ? Object.keys(data.members).length : null)} sub="the rest are kept and flagged" />
                <Stat label="Storage" value="Durable" sub="file locally, Upstash on Vercel" />
            </div>

            <Panel className="mb-3">
                <div className="flex flex-wrap items-center gap-2 p-3">
                    <div className="min-w-[240px] flex-1">
                        <Input value={name} onChange={setName} placeholder="New watchlist name, for example Fed 2027" />
                    </div>
                    <Button variant="primary" size="sm" onClick={create} loading={saving} disabled={saving || !name.trim()}>
                        <Plus size={12} /> Create list
                    </Button>
                </div>
            </Panel>

            {!data ? (
                <Panel>
                    <TableSkeleton rows={8} columns={6} />
                </Panel>
            ) : data.watchlists.length ? (
                <div className="space-y-3">
                    {data.watchlists.map((watchlist) => {
                        const stats = data.stats[watchlist.id];
                        return (
                            <Panel key={watchlist.id}>
                                <PanelHeader
                                    title={
                                        <span className="flex items-center gap-2">
                                            <Star size={12} className="text-amber" />
                                            {watchlist.name}
                                        </span>
                                    }
                                    subtitle={`${watchlist.tickers.length} ticker(s) · ${stats?.markets ?? 0} resolved · average probability ${
                                        stats?.averageProbability === null || stats?.averageProbability === undefined ? '—' : `${stats.averageProbability}%`
                                    } · ${fmtNumber(stats?.volume24h ?? 0, { compact: true })} 24h contracts`}
                                    action={
                                        <div className="flex items-center gap-1.5">
                                            <Button variant="ghost" size="sm" onClick={() => removeList(watchlist)} title="Delete watchlist">
                                                <Trash2 size={12} />
                                            </Button>
                                        </div>
                                    }
                                />
                                <div className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-2">
                                    <div className="min-w-[200px] flex-1">
                                        <Input
                                            value={adding[watchlist.id] ?? ''}
                                            onChange={(value) => setAdding((current) => ({ ...current, [watchlist.id]: value }))}
                                            placeholder="Add a market ticker"
                                        />
                                    </div>
                                    <Button size="sm" variant="secondary" onClick={() => addTicker(watchlist)}>
                                        Add
                                    </Button>
                                </div>
                                {watchlist.tickers.length ? (
                                    <Table>
                                        <thead>
                                            <tr>
                                                <TH>Ticker</TH>
                                                <TH>Market</TH>
                                                <TH align="right">Probability</TH>
                                                <TH align="right">24h volume</TH>
                                                <TH>Closes</TH>
                                                <TH />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {watchlist.tickers.map((ticker) => {
                                                const member = data.members[ticker];
                                                return (
                                                    <TR key={ticker}>
                                                        <TD className="font-mono text-[10.5px] text-muted">
                                                            <Link href={`/markets/${encodeURIComponent(ticker)}`} className="hover:text-accent">
                                                                {ticker}
                                                            </Link>
                                                        </TD>
                                                        <TD className="max-w-[300px] truncate text-[11.5px] text-ink">
                                                            {member?.title ?? <span className="text-dim">not in the current snapshot</span>}
                                                        </TD>
                                                        <TD align="right">{member ? fmtProbability(member.impliedProbability) : <span className="text-dim">—</span>}</TD>
                                                        <TD align="right" className="text-[11px] text-muted">
                                                            {member ? fmtNumber(member.volume24h, { compact: true }) : '—'}
                                                        </TD>
                                                        <TD className="whitespace-nowrap text-[10.5px] text-dim">
                                                            {member?.closeTime ? new Date(member.closeTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : '—'}
                                                        </TD>
                                                        <TD align="right">
                                                            <button
                                                                onClick={() => removeTicker(watchlist, ticker)}
                                                                className="text-dim hover:text-down"
                                                                aria-label={`Remove ${ticker}`}
                                                            >
                                                                <X size={12} />
                                                            </button>
                                                        </TD>
                                                    </TR>
                                                );
                                            })}
                                        </tbody>
                                    </Table>
                                ) : (
                                    <EmptyState title="Empty list" message="Add tickers here, or star a market from the Market Explorer." />
                                )}
                            </Panel>
                        );
                    })}
                </div>
            ) : (
                <Panel>
                    <EmptyState
                        title="No watchlists yet"
                        message="Create one above, or press the star on any row in the Market Explorer."
                        action={
                            <Link href="/explorer">
                                <Button size="sm" variant="primary">
                                    Open explorer
                                </Button>
                            </Link>
                        }
                    />
                </Panel>
            )}
            <Badge tone="outline" className="mt-3">
                {data?.watchlists.length ?? 0} list(s)
            </Badge>
        </div>
    );
}
