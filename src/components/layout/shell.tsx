'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
    Activity,
    BarChart3,
    Bell,
    BookOpenCheck,
    CalendarDays,
    Database,
    LayoutDashboard,
    LineChart,
    Menu,
    Settings,
    Star,
    Table2,
    X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/format';
import { useApi } from '@/lib/client/api';
import { Badge } from '@/components/ui/primitives';

const NAV = [
    { href: '/', label: 'Overview', icon: LayoutDashboard },
    { href: '/explorer', label: 'Market Explorer', icon: Table2 },
    { href: '/analytics', label: 'Market Analytics', icon: LineChart },
    { href: '/events', label: 'Events', icon: CalendarDays },
    { href: '/trades', label: 'Trading Activity', icon: Activity },
    { href: '/orderbook', label: 'Order Book', icon: BookOpenCheck },
    { href: '/monitoring', label: 'Market Monitoring', icon: Bell },
    { href: '/watchlists', label: 'Watchlists', icon: Star },
    { href: '/runs', label: 'Runs & Datasets', icon: Database },
    { href: '/settings', label: 'Settings', icon: Settings },
] as const;

interface StatusPayload {
    apify: { configured: boolean; actorId: string | null };
    storage: { kind: string; description: string; durable: boolean };
    snapshot: { mode: 'live' | 'demo'; demoReason: string | null; collectedAt: string; runId: string | null; markets: number } | null;
}

export function Shell({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const { data } = useApi<StatusPayload>('/api/status', { refreshMs: 60_000 });

    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    const mode = data?.snapshot?.mode ?? null;
    const current = NAV.find((item) => (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)));

    return (
        <div className="min-h-screen lg:grid lg:grid-cols-[220px_1fr]">
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-40 flex w-[220px] flex-col border-r border-line bg-bg-soft transition-transform lg:static lg:translate-x-0',
                    open ? 'translate-x-0' : '-translate-x-full',
                )}
            >
                <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-3">
                    <Link href="/" className="flex items-center gap-2">
                        <span className="grid h-7 w-7 place-items-center rounded-md border border-accent/30 bg-accent/10 text-accent">
                            <BarChart3 size={15} />
                        </span>
                        <span className="leading-tight">
                            <span className="block text-[12.5px] font-semibold tracking-tight text-ink">Kalshi Intelligence</span>
                            <span className="block text-[10px] text-dim">Prediction market terminal</span>
                        </span>
                    </Link>
                    <button className="rounded p-1 text-dim hover:text-ink lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">
                        <X size={15} />
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto p-2">
                    {NAV.map((item) => {
                        const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                        const Icon = item.icon;
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={cn(
                                    'mb-0.5 flex items-center gap-2 rounded-md px-2.5 py-[7px] text-[12px] transition-colors',
                                    active ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-white/[0.04] hover:text-ink',
                                )}
                                aria-current={active ? 'page' : undefined}
                            >
                                <Icon size={14} className="shrink-0" />
                                <span className="truncate">{item.label}</span>
                            </Link>
                        );
                    })}
                </nav>

                <div className="border-t border-line px-3 py-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-[0.09em] text-dim">Data source</span>
                        {mode === 'live' ? <Badge tone="up">Live</Badge> : mode === 'demo' ? <Badge tone="amber">Demo</Badge> : <Badge tone="outline">Loading</Badge>}
                    </div>
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-dim">
                        {data
                            ? data.snapshot
                                ? `${data.snapshot.markets.toLocaleString()} markets · ${data.storage.kind} store`
                                : 'No snapshot imported yet'
                            : 'Reading status…'}
                    </p>
                    <p className="mt-1 text-[10px] text-dim/80">
                        Actor {data?.apify.actorId ? data.apify.actorId.slice(0, 10) : 'not set'}
                    </p>
                </div>
            </aside>

            {open ? <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setOpen(false)} aria-hidden /> : null}

            <div className="flex min-h-screen min-w-0 flex-col">
                <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-bg/85 px-3 py-2.5 backdrop-blur lg:px-5">
                    <button className="rounded p-1 text-muted hover:text-ink lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
                        <Menu size={16} />
                    </button>
                    <div className="min-w-0 flex-1">
                        <h1 className="truncate text-[13px] font-medium text-ink">{current?.label ?? 'Kalshi Market Intelligence'}</h1>
                        <p className="truncate text-[10.5px] text-dim">
                            {data?.snapshot
                                ? `Snapshot collected ${new Date(data.snapshot.collectedAt).toLocaleString('en-US')}${data.snapshot.runId ? ` · run ${data.snapshot.runId}` : ''}`
                                : 'Connect Apify to read live actor output'}
                        </p>
                    </div>
                    {mode === 'demo' && data?.snapshot ? (
                        <span className="hidden max-w-[280px] truncate text-[10.5px] text-amber sm:block" title={data.snapshot.demoReason ?? ''}>
                            Demo rows, not live prices
                        </span>
                    ) : null}
                    <Badge tone={mode === 'live' ? 'up' : mode === 'demo' ? 'amber' : 'outline'}>{mode ?? 'status'}</Badge>
                </header>
                <main className="min-w-0 flex-1 px-3 py-4 lg:px-5">{children}</main>
                <footer className="border-t border-line px-3 py-2 text-[10.5px] leading-relaxed text-dim lg:px-5">
                    Data from the kalshi-market-intelligence Apify Actor. Public Kalshi data only. Trades never identify a trader, and a missing
                    value is shown as a dash, never as zero.
                </footer>
            </div>
        </div>
    );
}
