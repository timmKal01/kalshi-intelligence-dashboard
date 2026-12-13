'use client';

import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';

const axisStyle = {
    stroke: '#26324a',
    tick: { fill: '#8896b0', fontSize: 10 },
    tickLine: false,
} as const;

const tooltipStyle = {
    contentStyle: {
        background: '#0a1019',
        border: '1px solid #1b2536',
        borderRadius: 8,
        fontSize: 11,
        color: '#e6edf9',
        padding: '6px 8px',
    },
    labelStyle: { color: '#8896b0', fontSize: 10, marginBottom: 2 },
    itemStyle: { color: '#e6edf9', fontSize: 11 },
} as const;

const shortDate = (value: string) => {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return value;
    return new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const shortStamp = (value: string) => {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return value;
    return new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export function ProbabilityChart({ data }: { data: Array<{ t: string; probability: number | null; count?: number }> }) {
    const rows = data.filter((point) => point.probability !== null);
    if (!rows.length) return <EmptyChart label="No probability history in this snapshot. Run the Actor with historical candles." />;
    return (
        <ResponsiveContainer width="100%" height={210}>
            <AreaChart data={rows} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
                <defs>
                    <linearGradient id="probFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                    </linearGradient>
                </defs>
                <CartesianGrid stroke="#141d2b" vertical={false} />
                <XAxis dataKey="t" {...axisStyle} tickFormatter={shortDate} minTickGap={28} />
                <YAxis {...axisStyle} domain={[0, 100]} tickFormatter={(value: number) => `${value}%`} width={46} />
                <Tooltip
                    {...tooltipStyle}
                    formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(2)}%`, 'Implied probability'] as [string, string]}
                    labelFormatter={(label: unknown) => shortDate(String(label))}
                />
                <Area type="monotone" dataKey="probability" stroke="#22d3ee" strokeWidth={1.6} fill="url(#probFill)" dot={false} isAnimationActive={false} />
            </AreaChart>
        </ResponsiveContainer>
    );
}

export function VolumeChart({ data }: { data: Array<{ t: string; volume: number }> }) {
    if (!data.length) return <EmptyChart label="No candle volume in this snapshot." />;
    return (
        <ResponsiveContainer width="100%" height={180}>
            <BarChart data={data} margin={{ top: 8, right: 10, bottom: 0, left: -14 }}>
                <CartesianGrid stroke="#141d2b" vertical={false} />
                <XAxis dataKey="t" {...axisStyle} tickFormatter={shortDate} minTickGap={28} />
                <YAxis {...axisStyle} width={52} tickFormatter={(value: number) => (value >= 1000 ? `${Math.round(value / 1000)}K` : String(value))} />
                <Tooltip
                    {...tooltipStyle}
                    formatter={(value: unknown) => [Number(value ?? 0).toLocaleString(), 'Contracts'] as [string, string]}
                    labelFormatter={(label: unknown) => shortDate(String(label))}
                />
                <Bar dataKey="volume" fill="#4d8df6" radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
        </ResponsiveContainer>
    );
}

export function MarketPriceChart({ data }: { data: Array<{ t: string; probability: number | null }> }) {
    const rows = data.filter((point) => point.probability !== null);
    if (rows.length < 2) return <EmptyChart label="Fewer than two usable candles for this market, so no history line is drawn." />;
    return (
        <ResponsiveContainer width="100%" height={230}>
            <LineChart data={rows} margin={{ top: 10, right: 12, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#141d2b" vertical={false} />
                <XAxis dataKey="t" {...axisStyle} tickFormatter={shortStamp} minTickGap={40} />
                <YAxis {...axisStyle} domain={[0, 100]} tickFormatter={(value: number) => `${value}%`} width={46} />
                <Tooltip
                    {...tooltipStyle}
                    formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(2)}%`, 'Implied probability'] as [string, string]}
                    labelFormatter={(label: unknown) => shortStamp(String(label))}
                />
                <Line type="monotone" dataKey="probability" stroke="#22d3ee" strokeWidth={1.7} dot={false} isAnimationActive={false} />
            </LineChart>
        </ResponsiveContainer>
    );
}

export function CategoryBars({ data }: { data: Array<{ category: string; markets: number; volume24h: number }> }) {
    if (!data.length) return <EmptyChart label="No categories in this snapshot." />;
    const rows = data.slice(0, 8);
    const max = Math.max(...rows.map((row) => row.volume24h), 1);
    return (
        <div className="space-y-2 p-3">
            {rows.map((row) => (
                <div key={row.category} className="grid grid-cols-[110px_1fr_78px] items-center gap-2">
                    <span className="truncate text-[11px] text-muted" title={row.category}>
                        {row.category}
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                        <span
                            className="block h-full rounded-full bg-blue/70"
                            style={{ width: `${Math.max(2, (row.volume24h / max) * 100)}%` }}
                        />
                    </span>
                    <span className="tnum text-right text-[11px] text-dim">{compact(row.volume24h)}</span>
                </div>
            ))}
            <p className="pt-1 text-[10px] text-dim">Bars are 24h volume; the number is contracts traded in 24 hours, not a probability.</p>
        </div>
    );
}

export function ScoreBars({ data }: { data: Array<{ label: string; value: number; display: string }>; tone?: string }) {
    if (!data.length) return <EmptyChart label="Nothing to rank." />;
    const max = Math.max(...data.map((row) => Math.abs(row.value)), 1);
    return (
        <div className="space-y-2 p-3">
            {data.map((row) => (
                <div key={row.label} className="grid grid-cols-[1fr_72px] items-center gap-2">
                    <div className="min-w-0">
                        <div className="truncate text-[11px] text-muted" title={row.label}>
                            {row.label}
                        </div>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                            <span
                                className={row.value >= 0 ? 'block h-full rounded-full bg-up/70' : 'block h-full rounded-full bg-down/70'}
                                style={{ width: `${Math.max(2, (Math.abs(row.value) / max) * 100)}%` }}
                            />
                        </span>
                    </div>
                    <span className="tnum text-right text-[11px] text-ink">{row.display}</span>
                </div>
            ))}
        </div>
    );
}

export function DepthChart({ yesBids, noBids }: { yesBids: Array<{ price: number; quantity: number }>; noBids: Array<{ price: number; quantity: number }> }) {
    const rows: Array<{ label: string; yes: number; no: number }> = [];
    const buckets = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95];
    for (const edge of buckets) {
        const from = Math.max(0, edge - 0.1);
        const to = edge;
        const sum = (levels: Array<{ price: number; quantity: number }>) =>
            levels.filter((level) => level.price >= from && level.price < to).reduce((total, level) => total + level.quantity, 0);
        rows.push({ label: `${Math.round(from * 100)}-${Math.round(to * 100)}c`, yes: sum(yesBids), no: sum(noBids) });
    }
    if (!yesBids.length && !noBids.length) return <EmptyChart label="No levels returned." />;
    return (
        <ResponsiveContainer width="100%" height={200}>
            <BarChart data={rows} margin={{ top: 8, right: 10, bottom: 0, left: -16 }}>
                <CartesianGrid stroke="#141d2b" vertical={false} />
                <XAxis dataKey="label" {...axisStyle} />
                <YAxis {...axisStyle} width={52} />
                <Tooltip
                    {...tooltipStyle}
                    formatter={(value: unknown, name: unknown) => [Number(value ?? 0).toLocaleString(), name === 'yes' ? 'YES bids' : 'NO bids'] as [string, string]}
                />
                <Bar dataKey="yes" fill="#22c55e" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="no" fill="#f43f5e" radius={[2, 2, 0, 0]} isAnimationActive={false} />
            </BarChart>
        </ResponsiveContainer>
    );
}

export function ProbabilityHistogram({ data }: { data: Array<{ bucket: string; count: number; mid: number }> }) {
    if (!data.length) return <EmptyChart label="No priced markets to bucket." />;
    return (
        <ResponsiveContainer width="100%" height={190}>
            <BarChart data={data} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#141d2b" vertical={false} />
                <XAxis dataKey="bucket" {...axisStyle} interval={0} />
                <YAxis {...axisStyle} width={46} allowDecimals={false} />
                <Tooltip
                    {...tooltipStyle}
                    formatter={(value: unknown) => [`${value} markets`, 'Count'] as [string, string]}
                    labelFormatter={(label: unknown) => `Bid/ask midpoint ${String(label)}`}
                />
                <Bar dataKey="count" radius={[2, 2, 0, 0]} isAnimationActive={false}>
                    {data.map((row) => (
                        <Cell key={row.bucket} fill={row.mid < 0.5 ? '#f43f5e' : '#22c55e'} fillOpacity={0.65} />
                    ))}
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    );
}

export function EmptyChart({ label }: { label: string }) {
    return (
        <div className="grid h-[160px] place-items-center px-4 text-center">
            <p className="max-w-sm text-[11px] leading-relaxed text-dim">{label}</p>
        </div>
    );
}

function compact(value: number): string {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
    return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
}
