import type { Alert, Market, MonitorRule, MonitorRuleType, Snapshot, MonitorBaselineEntry } from '@/types';
import { getStore, STORE_KEYS } from '@/lib/store';
import { impliedProbability } from '@/lib/kalshi/metrics';

const MAX_MONITORS = 40;
const MAX_ALERTS = 200;

export async function listMonitors(): Promise<MonitorRule[]> {
    const stored = await getStore().read<MonitorRule[]>(STORE_KEYS.monitors);
    return Array.isArray(stored) ? stored : [];
}

async function save(monitors: MonitorRule[]) {
    await getStore().write(STORE_KEYS.monitors, monitors.slice(0, MAX_MONITORS));
}

export async function listAlerts(): Promise<Alert[]> {
    const stored = await getStore().read<Alert[]>(STORE_KEYS.alerts);
    return Array.isArray(stored) ? stored : [];
}

export async function createMonitor(input: Omit<MonitorRule, 'id' | 'createdAt' | 'updatedAt'>): Promise<MonitorRule> {
    const existing = await listMonitors();
    if (existing.length >= MAX_MONITORS) throw new Error(`Monitors are capped at ${MAX_MONITORS}.`);
    const now = new Date().toISOString();
    const monitor: MonitorRule = {
        ...input,
        id: crypto.randomUUID(),
        tickers: [...new Set(input.tickers.map((ticker) => ticker.trim()).filter(Boolean))],
        createdAt: now,
        updatedAt: now,
        lastCheckedAt: null,
        baseline: {},
    };
    await save([monitor, ...existing]);
    return monitor;
}

export async function updateMonitor(id: string, patch: Partial<MonitorRule>): Promise<MonitorRule | null> {
    const monitors = await listMonitors();
    const index = monitors.findIndex((monitor) => monitor.id === id);
    if (index === -1) return null;
    const updated: MonitorRule = { ...monitors[index], ...patch, id: monitors[index].id, updatedAt: new Date().toISOString() };
    monitors[index] = updated;
    await save(monitors);
    return updated;
}

export async function deleteMonitor(id: string): Promise<boolean> {
    const monitors = await listMonitors();
    const next = monitors.filter((monitor) => monitor.id !== id);
    if (next.length === monitors.length) return false;
    await save(next);
    return true;
}

interface EvaluateResult {
    alerts: Alert[];
    checked: number;
    skipped: number;
    demo: boolean;
}

/**
 * Poll based evaluation. There is no scheduler in this app: a page calls this
 * route, or Vercel Cron does in production. The first check stores a baseline
 * and reports nothing, so a brand new monitor never fires on its own baseline.
 */
export async function evaluateMonitors(snapshot: Snapshot): Promise<EvaluateResult> {
    const monitors = await listMonitors();
    const alerts: Alert[] = [];
    const now = new Date();
    const nowIso = now.toISOString();
    const demo = snapshot.provenance.mode === 'demo';
    const byTicker = new Map(snapshot.markets.map((market) => [market.marketTicker, market]));
    let checked = 0;
    let skipped = 0;

    const targetsFor = (monitor: MonitorRule): string[] => {
        if (monitor.tickers.length) return monitor.tickers.filter((ticker) => byTicker.has(ticker));
        return snapshot.markets.slice(0, 25).map((market) => market.marketTicker);
    };

    for (const monitor of monitors) {
        if (!monitor.enabled) {
            skipped += 1;
            continue;
        }
        const targets = targetsFor(monitor);
        if (!targets.length) {
            skipped += 1;
            continue;
        }
        checked += 1;
        const baseline = { ...(monitor.baseline ?? {}) };

        for (const ticker of targets) {
            const market = byTicker.get(ticker);
            if (!market) continue;
            const observed = observe(monitor.type, market, snapshot, monitor, now);
            if (observed === null) continue;
            const previous = baseline[ticker];
            if (!previous && monitor.type !== 'large_trade' && monitor.type !== 'approaching_expiry') {
                baseline[ticker] = {
                    impliedProbability: impliedProbability(market),
                    volume: market.volume ?? 0,
                    spread: market.spread,
                    checkedAt: nowIso,
                };
                continue;
            }

            const fired = evaluate(monitor, market, observed, previous, now);
            if (fired) {
                alerts.push({
                    id: crypto.randomUUID(),
                    ruleId: monitor.id,
                    ruleName: monitor.name,
                    type: monitor.type,
                    ticker,
                    message: fired,
                    observed,
                    threshold: monitor.threshold,
                    at: nowIso,
                    demo,
                });
            }
            baseline[ticker] = {
                impliedProbability: impliedProbability(market),
                volume: market.volume ?? 0,
                spread: market.spread,
                checkedAt: nowIso,
            };
        }

        monitor.baseline = baseline;
        monitor.lastCheckedAt = nowIso;
        monitor.updatedAt = nowIso;
    }

    if (checked) await save(monitors);
    if (alerts.length) {
        const existing = await listAlerts();
        await getStore().write(STORE_KEYS.alerts, [...alerts, ...existing].slice(0, MAX_ALERTS));
        await deliverWebhook(alerts, demo);
    }
    return { alerts, checked, skipped, demo };
}

function observe(
    type: MonitorRuleType,
    market: Market,
    snapshot: Snapshot,
    monitor: MonitorRule,
    now: Date,
): number | null {
    switch (type) {
        case 'probability_move':
            return impliedProbability(market);
        case 'volume_change':
            return market.volume ?? null;
        case 'spread_change':
            return market.spread;
        case 'large_trade': {
            const since = monitor.lastCheckedAt ? Date.parse(monitor.lastCheckedAt) : now.getTime() - 24 * 60 * 60 * 1000;
            const trades = snapshot.trades.filter(
                (trade) => trade.marketTicker === market.marketTicker && Date.parse(trade.createdAt ?? '') >= since,
            );
            const biggest = trades.reduce((max, trade) => Math.max(max, trade.count ?? 0), 0);
            return biggest || null;
        }
        case 'approaching_expiry': {
            const close = market.closeTime ?? market.expirationTime;
            if (!close) return null;
            return Math.round((Date.parse(close) - now.getTime()) / 86_400_000);
        }
        default:
            return null;
    }
}

function evaluate(
    monitor: MonitorRule,
    market: Market,
    observed: number,
    previous: MonitorBaselineEntry | undefined,
    now: Date,
): string | null {
    const label = market.title ?? market.marketTicker;
    switch (monitor.type) {
        case 'probability_move': {
            const before = previous?.impliedProbability ?? null;
            if (before === null) return null;
            const change = observed - before;
            if (Math.abs(change) < monitor.threshold) return null;
            if (monitor.direction === 'up' && change <= 0) return null;
            if (monitor.direction === 'down' && change >= 0) return null;
            return `${label}: probability moved ${change > 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(2)} points to ${observed.toFixed(2)}%.`;
        }
        case 'volume_change': {
            const before = previous?.volume ?? null;
            if (before === null || before <= 0) return null;
            const change = ((observed - before) / before) * 100;
            if (Math.abs(change) < monitor.threshold) return null;
            if (monitor.direction === 'up' && change < 0) return null;
            if (monitor.direction === 'down' && change > 0) return null;
            return `${label}: cumulative volume ${change > 0 ? 'rose' : 'fell'} ${Math.abs(change).toFixed(1)}%.`;
        }
        case 'spread_change': {
            const before = previous?.spread ?? null;
            if (before === null) return null;
            const change = (observed - before) * 100;
            if (Math.abs(change) < monitor.threshold) return null;
            if (monitor.direction === 'up' && change < 0) return null;
            if (monitor.direction === 'down' && change > 0) return null;
            return `${label}: spread ${change > 0 ? 'widened' : 'narrowed'} by ${Math.abs(change).toFixed(1)} cents.`;
        }
        case 'large_trade':
            if (observed < monitor.threshold) return null;
            return `${label}: public trade of ${observed} contracts at or above the ${monitor.threshold} threshold.`;
        case 'approaching_expiry':
            if (observed > monitor.threshold) return null;
            return `${label}: closes in ${Math.max(0, observed)} day(s).`;
        default:
            return null;
    }
}

async function deliverWebhook(alerts: Alert[], demo: boolean) {
    const url = process.env.ALERT_WEBHOOK_URL;
    if (!url) return;
    try {
        await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(process.env.ALERT_WEBHOOK_SECRET ? { 'x-alert-secret': process.env.ALERT_WEBHOOK_SECRET } : {}) },
            body: JSON.stringify({ source: 'kalshi-intelligence-dashboard', demo, count: alerts.length, alerts }),
            signal: AbortSignal.timeout(8000),
        });
    } catch {
        // A webhook failure must never fail the check that produced the alert.
    }
}

export function monitorSummary(monitors: MonitorRule[]) {
    return {
        total: monitors.length,
        enabled: monitors.filter((monitor) => monitor.enabled).length,
        lastCheckedAt: monitors
            .map((monitor) => monitor.lastCheckedAt)
            .filter((value): value is string => Boolean(value))
            .sort()
            .at(-1) ?? null,
    };
}
