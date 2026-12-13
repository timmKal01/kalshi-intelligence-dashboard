'use client';

import { AlertTriangle, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/primitives';
import type { SnapshotProvenance } from '@/types';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
    return (
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
                <h2 className="text-[17px] font-semibold tracking-tight text-ink">{title}</h2>
                {description ? <p className="mt-0.5 max-w-3xl text-[12px] leading-relaxed text-dim">{description}</p> : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
    );
}

/**
 * Travels with every screen. Live and demo are never mixed and never implied:
 * the badge, the run id and the collection time are always visible.
 */
export function DataModeNotice({ provenance }: { provenance: SnapshotProvenance }) {
    const demo = provenance.mode === 'demo';
    return (
        <div
            className={
                demo
                    ? 'mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber/30 bg-amber/[0.07] px-3 py-2'
                    : 'mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-panel px-3 py-2'
            }
        >
            <Badge tone={demo ? 'amber' : 'up'}>{demo ? 'Demo data' : 'Live actor data'}</Badge>
            <span className="text-[11px] text-muted">
                {demo
                    ? provenance.demoReason ?? 'Sample rows are being served.'
                    : `Imported from run ${provenance.runId ?? 'unknown'}${
                          provenance.runFinishedAt ? ` on ${new Date(provenance.runFinishedAt).toLocaleString('en-US')}` : ''
                      }.`}
            </span>
            <span className="ml-auto text-[11px] text-dim">
                {provenance.itemCount.toLocaleString()} rows · collected {new Date(provenance.collectedAt).toLocaleString('en-US')}
            </span>
        </div>
    );
}

export function Warnings({ items, tone = 'warn' }: { items: Array<string | null | undefined>; tone?: 'warn' | 'info' }) {
    const rows = items.filter((item): item is string => Boolean(item));
    if (!rows.length) return null;
    return (
        <div className="mb-3 space-y-1">
            {rows.map((row) => (
                <div
                    key={row}
                    className={
                        tone === 'warn'
                            ? 'flex items-start gap-2 rounded border border-amber/20 bg-amber/[0.05] px-2.5 py-1.5 text-[11px] leading-relaxed text-muted'
                            : 'flex items-start gap-2 rounded border border-line bg-panel px-2.5 py-1.5 text-[11px] leading-relaxed text-muted'
                    }
                >
                    {tone === 'warn' ? <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber" /> : <Info size={12} className="mt-0.5 shrink-0 text-dim" />}
                    <span>{row}</span>
                </div>
            ))}
        </div>
    );
}

export function DemoTag({ demo }: { demo: boolean }) {
    if (!demo) return null;
    return <Badge tone="amber">demo</Badge>;
}
