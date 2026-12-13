export function cn(...values: Array<string | false | null | undefined>): string {
    return values.filter(Boolean).join(' ');
}

export function fmtNumber(value: number | null | undefined, options: { compact?: boolean; digits?: number } = {}): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    if (options.compact && Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (options.compact && Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
    return value.toLocaleString('en-US', {
        maximumFractionDigits: options.digits ?? (Math.abs(value) < 1 ? 4 : 2),
        minimumFractionDigits: 0,
    });
}

export function fmtMoney(value: number | null | undefined, compact = false): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    return `${compact ? '$' : '$'}${fmtNumber(value, { compact, digits: Math.abs(value) < 1 ? 4 : 2 })}`;
}

export function fmtProbability(value: number | null | undefined, digits = 2): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    return `${value.toFixed(digits)}%`;
}

export function fmtCents(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    return `${(value * 100).toFixed(1)}¢`;
}

export function fmtDateTime(value: string | null | undefined): string {
    if (!value) return '—';
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return value;
    return new Date(time).toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
    });
}

export function fmtDate(value: string | null | undefined): string {
    if (!value) return '—';
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return value;
    return new Date(time).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' });
}

export function fmtRelative(value: string | null | undefined): string {
    if (!value) return '—';
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return value;
    const diff = Date.now() - time;
    const minutes = Math.round(diff / 60_000);
    if (Math.abs(minutes) < 1) return 'just now';
    if (Math.abs(minutes) < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    return `${days}d ago`;
}

export function fmtDuration(millis: number | null | undefined): string {
    if (millis === null || millis === undefined || !Number.isFinite(millis)) return '—';
    const seconds = Math.round(millis / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    if (minutes < 60) return `${minutes}m ${rest}s`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function fmtPoints(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    return `${value > 0 ? '+' : ''}${value.toFixed(2)} pts`;
}

export function downloadFile(filename: string, content: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
}
