'use client';

import Link from 'next/link';
import { cn, fmtCents, fmtNumber, fmtProbability } from '@/lib/format';
import type { Market } from '@/types';

export function MarketLink({ ticker, title, className }: { ticker: string; title?: string | null; className?: string }) {
    return (
        <Link href={`/markets/${encodeURIComponent(ticker)}`} className={cn('block min-w-0 hover:text-accent', className)} title={title ?? ticker}>
            <div className="truncate text-[12px] text-ink">{title ?? ticker}</div>
            <div className="truncate font-mono text-[10px] text-dim">{ticker}</div>
        </Link>
    );
}

export function ProbabilityCell({ value, method }: { value: number | null; method?: string | null }) {
    if (value === null) {
        return (
            <span className="text-dim" title="No bid and no trade, so no probability is derived. This is not 0%.">
                —
            </span>
        );
    }
    return (
        <span className="tnum text-[12px] text-ink" title={method ? `Basis: ${method.replaceAll('_', ' ')}` : undefined}>
            {fmtProbability(value)}
        </span>
    );
}

export function TwoWayCell({ market }: { market: Pick<Market, 'yesBid' | 'yesAsk'> }) {
    if (market.yesBid === null && market.yesAsk === null) return <span className="text-dim">—</span>;
    return (
        <span className="tnum text-[11px] text-muted" title="YES bid and YES ask in cents per contract">
            {fmtCents(market.yesBid)} / {fmtCents(market.yesAsk)}
        </span>
    );
}

export function SpreadCell({ value }: { value: number | null }) {
    if (value === null) return <span className="text-dim" title="A spread needs both sides of the book.">—</span>;
    return <span className={cn('tnum text-[11px]', value > 0.1 ? 'text-amber' : 'text-muted')}>{fmtCents(value)}</span>;
}

export function VolumeCell({ value }: { value: number | null }) {
    if (value === null) return <span className="text-dim">—</span>;
    return <span className="tnum text-[11px] text-muted">{fmtNumber(value, { compact: true })}</span>;
}

export function StatusBadge({ status }: { status: string | null }) {
    if (!status) return <span className="text-dim">—</span>;
    const tone = status === 'active' || status === 'open' ? 'text-up' : status === 'closed' || status === 'settled' ? 'text-dim' : 'text-amber';
    return <span className={cn('text-[10px] uppercase tracking-[0.06em]', tone)}>{status}</span>;
}

const METHOD_LABEL: Record<string, string> = {
    yes_bid_ask_midpoint: 'bid/ask midpoint',
    last_traded_price: 'last trade',
    best_available_yes_quote: 'one-sided quote',
    reported_by_actor: 'reported',
};

export function MethodNote({ method }: { method: string | null }) {
    if (!method) return null;
    return <span className="text-[10px] text-dim">from {METHOD_LABEL[method] ?? method.replaceAll('_', ' ')}</span>;
}
