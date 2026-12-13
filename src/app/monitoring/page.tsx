'use client';

import { useState } from 'react';
import { Bell, Plus, Trash2 } from 'lucide-react';
import type { Alert, MonitorRule } from '@/types';
import { apiSend, useApi } from '@/lib/client/api';
import { fmtDateTime, fmtNumber } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorPanel, Input, Panel, PanelHeader, Select, Stat, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { PageHeader, Warnings } from '@/components/common/data-mode';

interface MonitorsResponse {
    monitors: MonitorRule[];
    alerts: Alert[];
    summary: { total: number; enabled: number; lastCheckedAt: string | null };
    webhookConfigured: boolean;
    scheduler: { note: string; configured: boolean };
    apifyConfigured: boolean;
}

const TYPES = [
    { value: 'probability_move', label: 'Probability move (points)' },
    { value: 'volume_change', label: 'Volume change (%)' },
    { value: 'spread_change', label: 'Spread change (cents)' },
    { value: 'large_trade', label: 'Large trade (contracts)' },
    { value: 'approaching_expiry', label: 'Approaching expiry (days)' },
];

export default function MonitoringPage() {
    const toast = useToast();
    const { data, error, loading, refresh } = useApi<MonitorsResponse>('/api/monitors');
    const [name, setName] = useState('');
    const [type, setType] = useState('probability_move');
    const [tickers, setTickers] = useState('');
    const [threshold, setThreshold] = useState('2');
    const [direction, setDirection] = useState('both');
    const [saving, setSaving] = useState(false);
    const [checking, setChecking] = useState(false);
    const [lastCheck, setLastCheck] = useState<string | null>(null);

    const create = async () => {
        setSaving(true);
        try {
            await apiSend('/api/monitors', 'POST', {
                name: name.trim() || `${type} rule`,
                type,
                tickers: tickers
                    .split(',')
                    .map((value) => value.trim())
                    .filter(Boolean),
                threshold: Number(threshold) || 0,
                direction,
                enabled: true,
            });
            setName('');
            setTickers('');
            toast.push('Monitor created', 'ok');
            await refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not create the monitor', 'error');
        } finally {
            setSaving(false);
        }
    };

    const toggle = async (monitor: MonitorRule) => {
        try {
            await apiSend(`/api/monitors/${monitor.id}`, 'PATCH', { enabled: !monitor.enabled });
            await refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not update the monitor', 'error');
        }
    };

    const remove = async (monitor: MonitorRule) => {
        try {
            await apiSend(`/api/monitors/${monitor.id}`, 'DELETE');
            await refresh();
            toast.push('Monitor removed', 'ok');
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not remove the monitor', 'error');
        }
    };

    const runCheck = async () => {
        setChecking(true);
        try {
            const result = await apiSend<{ alerts: Alert[]; checked: number; skipped: number; demo: boolean; recent: Alert[] }>(
                '/api/monitors/check',
                'POST',
            );
            setLastCheck(`${result.alerts.length} alert(s) from ${result.checked} monitor(s); ${result.skipped} skipped`);
            toast.push(
                result.alerts.length
                    ? `${result.alerts.length} alert(s) fired${result.demo ? ' on demo rows' : ''}`
                    : 'Checked. No rule crossed its threshold.',
                result.alerts.length ? 'ok' : 'info',
            );
            await refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'The check failed', 'error');
        } finally {
            setChecking(false);
        }
    };

    if (error && !data) {
        return (
            <Panel>
                <ErrorPanel message={error} onRetry={refresh} />
            </Panel>
        );
    }

    return (
        <div>
            <PageHeader
                title="Market monitoring"
                description="Threshold rules over the imported snapshot. A rule stores a baseline on its first check and only fires on a change after that, so a new rule never alerts on itself."
                actions={
                    <Button variant="primary" size="sm" onClick={runCheck} loading={checking} disabled={!data?.summary.total}>
                        <Bell size={12} /> Run check now
                    </Button>
                }
            />
            {data ? <Warnings items={[data.scheduler.note]} tone="info" /> : null}

            <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Rules" value={fmtNumber(data?.summary.total ?? null)} sub={`${fmtNumber(data?.summary.enabled ?? null)} enabled`} />
                <Stat label="Alerts stored" value={fmtNumber(data?.alerts.length ?? null)} sub="newest first, capped at 200" />
                <Stat label="Last check" value={data?.summary.lastCheckedAt ? fmtDateTime(data.summary.lastCheckedAt) : 'never'} sub={lastCheck ?? 'baseline stored on first run'} />
                <Stat
                    label="Delivery"
                    value={data?.webhookConfigured ? 'Webhook' : 'In app only'}
                    sub={data?.webhookConfigured ? 'ALERT_WEBHOOK_URL set' : 'set ALERT_WEBHOOK_URL to push alerts out'}
                />
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-[1fr_1.3fr]">
                <Panel>
                    <PanelHeader title="New rule" subtitle="Thresholds are absolute; the direction filter applies to the change" />
                    <div className="grid gap-2 p-3">
                        <Input value={name} onChange={setName} placeholder="Rule name, for example Fed cut watch" />
                        <Select value={type} onChange={setType} ariaLabel="Rule type" options={TYPES} />
                        <Input value={tickers} onChange={setTickers} placeholder="Tickers, comma separated. Empty means the 25 most traded." />
                        <div className="grid grid-cols-2 gap-2">
                            <Input value={threshold} onChange={setThreshold} placeholder="Threshold" type="number" min={0} />
                            <Select
                                value={direction}
                                onChange={setDirection}
                                ariaLabel="Direction"
                                options={[
                                    { value: 'both', label: 'Either direction' },
                                    { value: 'up', label: 'Up only' },
                                    { value: 'down', label: 'Down only' },
                                ]}
                            />
                        </div>
                        <Button variant="primary" size="sm" onClick={create} loading={saving} disabled={saving}>
                            <Plus size={12} /> Create rule
                        </Button>
                        <p className="text-[10px] leading-relaxed text-dim">
                            Probability thresholds are percentage points. Spread thresholds are cents. Volume is a percent change. A large-trade rule fires
                            on a single print. Approaching expiry fires when the days left fall to the threshold.
                        </p>
                    </div>
                </Panel>

                <Panel>
                    <PanelHeader title="Rules" subtitle={data ? `${data.monitors.length} configured` : 'Loading'} />
                    {!data ? (
                        <TableSkeleton rows={4} columns={5} />
                    ) : data.monitors.length ? (
                        <Table>
                            <thead>
                                <tr>
                                    <TH>Name</TH>
                                    <TH>Type</TH>
                                    <TH align="right">Threshold</TH>
                                    <TH>Tickers</TH>
                                    <TH>Enabled</TH>
                                    <TH />
                                </tr>
                            </thead>
                            <tbody>
                                {data.monitors.map((monitor) => (
                                    <TR key={monitor.id}>
                                        <TD className="max-w-[180px] truncate text-[12px] text-ink">{monitor.name}</TD>
                                        <TD className="text-[10.5px] text-muted">{TYPES.find((entry) => entry.value === monitor.type)?.label ?? monitor.type}</TD>
                                        <TD align="right">{monitor.threshold}</TD>
                                        <TD className="max-w-[160px] truncate font-mono text-[10px] text-dim">{monitor.tickers.length ? monitor.tickers.join(', ') : 'top 25'}</TD>
                                        <TD>
                                            <button onClick={() => toggle(monitor)} className={monitor.enabled ? 'text-[10px] uppercase text-up' : 'text-[10px] uppercase text-dim'}>
                                                {monitor.enabled ? 'on' : 'off'}
                                            </button>
                                        </TD>
                                        <TD align="right">
                                            <button onClick={() => remove(monitor)} className="text-dim hover:text-down" aria-label={`Delete ${monitor.name}`}>
                                                <Trash2 size={12} />
                                            </button>
                                        </TD>
                                    </TR>
                                ))}
                            </tbody>
                        </Table>
                    ) : (
                        <EmptyState title="No rules yet" message="Create one on the left. Alerts are only produced when a check runs, from the cached snapshot." />
                    )}
                </Panel>
            </div>

            <Panel>
                <PanelHeader title="Alert feed" subtitle="Every alert keeps the snapshot it was computed from" />
                {data && data.alerts.length ? (
                    <Table>
                        <thead>
                            <tr>
                                <TH>At</TH>
                                <TH>Rule</TH>
                                <TH>Ticker</TH>
                                <TH>Message</TH>
                                <TH align="right">Observed</TH>
                                <TH align="right">Threshold</TH>
                                <TH>Source</TH>
                            </tr>
                        </thead>
                        <tbody>
                            {data.alerts.map((alert) => (
                                <TR key={alert.id}>
                                    <TD className="whitespace-nowrap text-[10.5px] text-muted">{fmtDateTime(alert.at)}</TD>
                                    <TD className="max-w-[150px] truncate text-[11px] text-ink">{alert.ruleName}</TD>
                                    <TD className="font-mono text-[10px] text-dim">{alert.ticker}</TD>
                                    <TD className="max-w-[380px] text-[11px] text-muted">{alert.message}</TD>
                                    <TD align="right">{alert.observed === null ? '—' : alert.observed.toFixed(2)}</TD>
                                    <TD align="right">{alert.threshold}</TD>
                                    <TD>{alert.demo ? <Badge tone="amber">demo</Badge> : <Badge tone="outline">live</Badge>}</TD>
                                </TR>
                            ))}
                        </tbody>
                    </Table>
                ) : (
                    <EmptyState title="No alerts" message="Nothing has crossed a threshold yet. The first check after a rule is created stores its baseline instead of firing." />
                )}
            </Panel>

            <p className="mt-2 text-[10.5px] leading-relaxed text-dim">
                In production, vercel.json calls GET /api/monitors/check once a day, and CRON_SECRET protects that call. The page posts to the same route,
                which is rate limited. No alert is produced from a live Kalshi read: every check runs over the imported snapshot.
            </p>
            {loading ? <span className="sr-only">Loading</span> : null}
        </div>
    );
}
