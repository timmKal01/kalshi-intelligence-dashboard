'use client';

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, Check, Copy, Loader2, RefreshCw, X } from 'lucide-react';
import { cn } from '@/lib/format';

/* ---------------------------------- panels --------------------------------- */

export function Panel({ children, className, as: Tag = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'div' }) {
    return <Tag className={cn('panel', className)}>{children}</Tag>;
}

export function PanelHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
    return (
        <div className="panel-header">
            <div className="min-w-0">
                <div className="text-ink normal-case tracking-normal text-[13px] font-medium">{title}</div>
                {subtitle ? <div className="text-dim normal-case tracking-normal text-[11px] mt-0.5">{subtitle}</div> : null}
            </div>
            {action ? <div className="shrink-0">{action}</div> : null}
        </div>
    );
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
    return (
        <div className="flex items-end justify-between gap-4 mb-3">
            <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
                {hint ? <p className="text-[12px] text-dim mt-0.5">{hint}</p> : null}
            </div>
            {action}
        </div>
    );
}

/* ---------------------------------- badges --------------------------------- */

type Tone = 'neutral' | 'up' | 'down' | 'accent' | 'blue' | 'amber' | 'outline';

const TONES: Record<Tone, string> = {
    neutral: 'bg-white/[0.04] text-muted border-line',
    up: 'bg-up/10 text-up border-up/25',
    down: 'bg-down/10 text-down border-down/25',
    accent: 'bg-accent/10 text-accent border-accent/25',
    blue: 'bg-blue/10 text-blue border-blue/25',
    amber: 'bg-amber/10 text-amber border-amber/25',
    outline: 'bg-transparent text-muted border-line',
};

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap',
                TONES[tone],
                className,
            )}
        >
            {children}
        </span>
    );
}

export function Change({ value, suffix = 'pts', digits = 2 }: { value: number | null | undefined; suffix?: string; digits?: number }) {
    if (value === null || value === undefined || !Number.isFinite(value)) return <span className="text-dim">—</span>;
    const positive = value > 0;
    const negative = value < 0;
    return (
        <span className={cn('tnum text-[12px]', positive && 'text-up', negative && 'text-down', !positive && !negative && 'text-muted')}>
            {positive ? '+' : ''}
            {value.toFixed(digits)}
            {suffix ? ` ${suffix}` : ''}
        </span>
    );
}

/* ---------------------------------- buttons -------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
    primary: 'bg-accent/15 text-accent border-accent/35 hover:bg-accent/25',
    secondary: 'bg-white/[0.04] text-ink border-line hover:bg-white/[0.07]',
    ghost: 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-white/[0.05]',
    danger: 'bg-down/10 text-down border-down/30 hover:bg-down/20',
};

export function Button({
    children,
    onClick,
    variant = 'secondary',
    size = 'md',
    type = 'button',
    disabled,
    loading,
    className,
    title,
}: {
    children: ReactNode;
    onClick?: () => void;
    variant?: ButtonVariant;
    size?: ButtonSize;
    type?: 'button' | 'submit';
    disabled?: boolean;
    loading?: boolean;
    className?: string;
    title?: string;
}) {
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled || loading}
            title={title}
            className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-md border font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                size === 'sm' ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-[12px]',
                BUTTON_VARIANTS[variant],
                className,
            )}
        >
            {loading ? <Loader2 size={size === 'sm' ? 12 : 14} className="animate-spin" /> : null}
            {children}
        </button>
    );
}

export function RefreshButton({ onClick, loading, label = 'Refresh' }: { onClick: () => void; loading?: boolean; label?: string }) {
    return (
        <Button variant="ghost" size="sm" onClick={onClick} loading={loading} title={label}>
            <RefreshCw size={12} />
            {label}
        </Button>
    );
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <Button
            variant="ghost"
            size="sm"
            title={label}
            onClick={async () => {
                try {
                    await navigator.clipboard.writeText(value);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1200);
                } catch {
                    setCopied(false);
                }
            }}
        >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Copied' : label}
        </Button>
    );
}

/* ---------------------------------- inputs --------------------------------- */

const FIELD_CLASS =
    'w-full rounded-md border border-line bg-[#070d16] px-2.5 py-1.5 text-[12px] text-ink placeholder:text-dim focus:border-accent/50 focus:outline-none';

export function Input(props: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    type?: string;
    className?: string;
    min?: number;
    max?: number;
    step?: number;
    ariaLabel?: string;
}) {
    const { value, onChange, placeholder, type = 'text', className, min, max, step, ariaLabel } = props;
    return (
        <input
            type={type}
            value={value}
            min={min}
            max={max}
            step={step}
            placeholder={placeholder}
            aria-label={ariaLabel ?? placeholder}
            onChange={(event) => onChange(event.target.value)}
            className={cn(FIELD_CLASS, className)}
        />
    );
}

export function Select({
    value,
    onChange,
    options,
    ariaLabel,
    className,
}: {
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string }>;
    ariaLabel?: string;
    className?: string;
}) {
    return (
        <select
            value={value}
            aria-label={ariaLabel}
            onChange={(event) => onChange(event.target.value)}
            className={cn(FIELD_CLASS, 'appearance-none pr-7 cursor-pointer', className)}
        >
            {options.map((option) => (
                <option key={option.value} value={option.value} className="bg-[#070d16]">
                    {option.label}
                </option>
            ))}
        </select>
    );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
    const id = useId();
    return (
        <label htmlFor={id} className="flex items-center gap-2 text-[12px] text-muted cursor-pointer select-none">
            <input
                id={id}
                type="checkbox"
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#22d3ee] rounded border-line bg-transparent"
            />
            {label}
        </label>
    );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-[0.08em] text-dim">{label}</span>
            {children}
            {hint ? <span className="text-[10px] text-dim">{hint}</span> : null}
        </div>
    );
}

/* ---------------------------------- tables --------------------------------- */

export function Table({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div className="overflow-x-auto">
            <table className={cn('w-full border-collapse text-[12px]', className)}>{children}</table>
        </div>
    );
}

export function TH({ children, align = 'left', className }: { children?: ReactNode; align?: 'left' | 'right' | 'center'; className?: string }) {
    return (
        <th
            scope="col"
            className={cn(
                'sticky top-0 z-[1] border-b border-line bg-panel px-2.5 py-2 text-[10px] font-medium uppercase tracking-[0.07em] text-dim whitespace-nowrap',
                align === 'right' && 'text-right',
                align === 'center' && 'text-center',
                align === 'left' && 'text-left',
                className,
            )}
        >
            {children}
        </th>
    );
}

export function TD({ children, align = 'left', className, title }: { children?: ReactNode; align?: 'left' | 'right' | 'center'; className?: string; title?: string }) {
    return (
        <td
            title={title}
            className={cn(
                'border-b border-line-soft/70 px-2.5 py-1.5 align-middle',
                align === 'right' && 'text-right tnum',
                align === 'center' && 'text-center',
                className,
            )}
        >
            {children}
        </td>
    );
}

export function TR({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
    return (
        <tr
            onClick={onClick}
            className={cn('transition-colors hover:bg-white/[0.025]', onClick && 'cursor-pointer', className)}
        >
            {children}
        </tr>
    );
}

/* --------------------------------- states ---------------------------------- */

export function Skeleton({ className }: { className?: string }) {
    return <div className={cn('skeleton h-3 w-full', className)} />;
}

export function TableSkeleton({ rows = 8, columns = 7 }: { rows?: number; columns?: number }) {
    return (
        <div className="p-3 space-y-2">
            {Array.from({ length: rows }).map((_, rowIndex) => (
                <div key={rowIndex} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                    {Array.from({ length: columns }).map((__, columnIndex) => (
                        <Skeleton key={columnIndex} className={columnIndex === 0 ? 'w-4/5' : 'w-full'} />
                    ))}
                </div>
            ))}
        </div>
    );
}

export function EmptyState({ title, message, action, icon }: { title: string; message?: string; action?: ReactNode; icon?: ReactNode }) {
    return (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <div className="text-dim">{icon ?? <AlertTriangle size={20} />}</div>
            <div className="text-[13px] font-medium text-ink">{title}</div>
            {message ? <p className="max-w-md text-[12px] leading-relaxed text-dim">{message}</p> : null}
            {action ? <div className="mt-2">{action}</div> : null}
        </div>
    );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div className="flex items-start gap-3 border-b border-line-soft bg-down/[0.06] px-3 py-2.5 last:border-b-0">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-down" />
            <div className="min-w-0 flex-1">
                <div className="text-[12px] text-ink">Request failed</div>
                <div className="text-[11px] text-muted break-words">{message}</div>
            </div>
            {onRetry ? (
                <Button size="sm" variant="ghost" onClick={onRetry}>
                    Retry
                </Button>
            ) : null}
        </div>
    );
}

export function Stat({ label, value, sub, tone = 'neutral', icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone; icon?: ReactNode }) {
    return (
        <div className="panel px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-[0.09em] text-dim">{label}</span>
                <span className={cn(tone === 'up' && 'text-up', tone === 'down' && 'text-down', tone === 'accent' && 'text-accent', !['up', 'down', 'accent'].includes(tone) && 'text-dim')}>
                    {icon}
                </span>
            </div>
            <div className="mt-1 tnum text-[19px] leading-6 font-semibold text-ink">{value}</div>
            {sub ? <div className="mt-0.5 text-[11px] text-dim">{sub}</div> : null}
        </div>
    );
}

export function Pager({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (page: number) => void }) {
    return (
        <div className="flex items-center justify-between gap-3 border-t border-line-soft px-3 py-2 text-[11px] text-dim">
            <span className="tnum">
                page {page} of {totalPages} · {total.toLocaleString()} rows
            </span>
            <div className="flex items-center gap-1.5">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                    Prev
                </Button>
                <Button size="sm" variant="ghost" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
                    Next
                </Button>
            </div>
        </div>
    );
}

/* ---------------------------------- modal ---------------------------------- */

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
    useEffect(() => {
        if (!open) return;
        const handler = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [open, onClose]);

    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 pt-20" role="dialog" aria-modal="true" aria-label={title}>
            <div className="panel w-full max-w-lg fade-in">
                <div className="panel-header">
                    <span className="text-[13px] normal-case tracking-normal text-ink">{title}</span>
                    <button onClick={onClose} aria-label="Close" className="rounded p-1 text-dim hover:text-ink hover:bg-white/5">
                        <X size={14} />
                    </button>
                </div>
                <div className="p-3.5">{children}</div>
            </div>
        </div>
    );
}

/* ---------------------------------- toast ---------------------------------- */

interface Toast {
    id: number;
    message: string;
    tone: 'ok' | 'error' | 'info';
}

const ToastContext = createContext<{ push: (message: string, tone?: Toast['tone']) => void }>({ push: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const push = useCallback((message: string, tone: Toast['tone'] = 'info') => {
        const id = Date.now() + Math.random();
        setToasts((current) => [...current, { id, message, tone }].slice(-4));
        setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4500);
    }, []);
    const value = useMemo(() => ({ push }), [push]);

    return (
        <ToastContext.Provider value={value}>
            {children}
            <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2">
                {toasts.map((toast) => (
                    <div
                        key={toast.id}
                        className={cn(
                            'pointer-events-auto fade-in rounded-md border px-3 py-2 text-[12px] shadow-lg backdrop-blur',
                            toast.tone === 'ok' && 'border-up/30 bg-up/10 text-ink',
                            toast.tone === 'error' && 'border-down/30 bg-down/10 text-ink',
                            toast.tone === 'info' && 'border-line bg-panel text-ink',
                        )}
                        role="status"
                    >
                        {toast.message}
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    return useContext(ToastContext);
}
