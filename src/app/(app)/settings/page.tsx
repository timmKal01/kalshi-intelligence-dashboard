'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CheckCircle2, Circle, CreditCard, Database, KeyRound, LogOut, Server, Shield, ShieldCheck, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { apiSend, useApi } from '@/lib/client/api';
import { fmtDateTime } from '@/lib/format';
import { PLANS } from '@/lib/auth/entitlement';
import { Badge, Button, ErrorPanel, Panel, PanelHeader, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { PageHeader } from '@/components/common/data-mode';

interface StatusResponse {
    account: {
        id: string;
        email: string;
        name: string | null;
        admin: boolean;
        createdAt: string;
        plan: {
            plan: 'free' | 'pro';
            label: string;
            source: 'signup' | 'manual' | 'polar' | null;
            currentPeriodEnd: string | null;
            limits: { label: string; markets: number; csv: boolean; liveLevels: boolean; monitors: number; runStart: boolean; watchlists: number };
        };
    };
    apify: { configured: boolean; actorId: string | null; hasToken: boolean; historyStore: string };
    storage: { kind: string; description: string; durable: boolean };
    billing: { configured: boolean };
    runProtection: { requiresSecret: boolean };
    alerts: { webhookConfigured: boolean };
    counts: { watchlists: number; monitors: number };
    snapshot: {
        mode: 'live' | 'demo';
        demoReason: string | null;
        collectedAt: string;
        importedAt: string;
        runId: string | null;
        markets: number;
        trades: number;
        candles: number;
    } | null;
    runtime: { nodeEnv: string; onVercel: boolean };
}

const ENV = [
    {
        key: 'APIFY_TOKEN',
        required: true,
        note: 'Server only. Every Apify call is made from a route handler, so this value never reaches the browser.',
    },
    {
        key: 'APIFY_ACTOR_ID',
        required: true,
        note: 'The kalshi-market-intelligence actor id, lbzCz48GnHv30hs7W when you run the published actor.',
    },
    {
        key: 'UPSTASH_REDIS_REST_URL / TOKEN',
        required: false,
        note: 'Required on Vercel, where the filesystem is read only. Accounts, sessions, watchlists, monitors and the snapshot all live here. The Upstash integration on the Vercel Marketplace injects the same endpoint as KV_REST_API_URL / KV_REST_API_TOKEN, and either pair is read. Without them the app falls back to an in-memory store and says so.',
    },
    { key: 'DATA_DIR', required: false, note: 'Local only. Where the JSON store lives. Defaults to .data in the project root.' },
    {
        key: 'ADMIN_EMAILS',
        required: false,
        note: 'Comma separated emails that can open the Accounts page. The first account created is always the owner as well.',
    },
    {
        key: 'POLAR_ACCESS_TOKEN',
        required: false,
        note: 'Organization access token from Polar. Along with POLAR_PRODUCT_ID it turns on checkout and the customer portal. Without it accounts stay on Free and checkout answers that it is not configured.',
    },
    { key: 'POLAR_PRODUCT_ID', required: false, note: 'The Polar product that represents the Pro plan.' },
    {
        key: 'POLAR_WEBHOOK_SECRET',
        required: false,
        note: 'Signing secret of the Polar webhook endpoint (/api/billing/webhook). Every subscription event is verified against it before a plan changes.',
    },
    { key: 'POLAR_SERVER', required: false, note: 'production (default) or sandbox, so you can test with Polar sandbox keys first.' },
    { key: 'RUN_API_SECRET', required: false, note: 'If set, starting a run also requires the x-run-secret header. Starting runs needs the Pro plan either way.' },
    {
        key: 'CRON_SECRET',
        required: false,
        note: 'If set, the scheduled GET /api/monitors/check requires it as a Bearer token. That path evaluates every account. The Monitoring page uses POST, signed in and rate limited, and only evaluates the caller.',
    },
    { key: 'ALERT_WEBHOOK_URL', required: false, note: 'Optional POST target for fired alerts. A failed webhook never fails the check.' },
    { key: 'APIFY_HISTORY_STORE', required: false, note: 'Name of the Actor key-value store that holds per market snapshot history. Defaults to the actor default.' },
    { key: 'KALSHI_API_BASE', required: false, note: 'Override the public Kalshi base URL used by the on demand order book reader.' },
];

const FEATURES: Array<{ name: string; done: boolean; note: string }> = [
    { name: 'Import an Actor run by id, or the newest successful run', done: true, note: 'Runs and Datasets page. Rows are normalized, deduped and cached with their provenance.' },
    { name: 'Overview, explorer, analytics, events, trades, order book, monitoring, watchlists, runs, settings', done: true, note: 'Ten sections, all reading the same imported snapshot.' },
    { name: 'Email and password accounts', done: true, note: 'Passwords hashed with scrypt, sessions stored only as a SHA-256 hash, HttpOnly cookie. Public landing page, private terminal.' },
    { name: 'Per account data', done: true, note: 'Watchlists, monitors and alerts are keyed by account id, so one user can never read or change another user’s rows.' },
    { name: 'Plan limits enforced on the server', done: true, note: 'Free and Pro limits are checked in every route handler, not just hidden in the interface.' },
    { name: 'Polar billing and signed webhook', done: true, note: 'Checkout, customer portal and subscription events verified with HMAC. Active only when the POLAR_* variables are set.' },
    { name: 'Owner accounts page', done: true, note: 'List accounts, grant or remove Pro by hand, disable an account. Never shows password hashes or sessions.' },
    { name: 'Threshold monitoring with baselines and optional webhook', done: true, note: 'Evaluation runs over the cached snapshot, on demand for the signed in account or from cron for every account.' },
    { name: 'Demo mode when credentials are missing', done: true, note: 'Every row and every screen is labelled demo; demo rows never mix with live rows.' },
    { name: 'Unit tests for normalization, metrics, filtering, validation, auth and billing', done: true, note: 'Vitest, no network. Run npm test.' },
    { name: 'Background worker for alerts', done: false, note: 'The app has no queue or scheduler process. vercel.json schedules GET /api/monitors/check once a day.' },
    { name: 'Event titles as Kalshi shows them', done: false, note: 'The Actor dataset has no event title field. Groups are derived from the event ticker.' },
    { name: 'Price levels from the Actor itself', done: false, note: 'The Actor stores aggregate depth only. Level ladders come from Kalshi on demand.' },
];

export default function SettingsPage() {
    const { data, error, refresh } = useApi<StatusResponse>('/api/status');
    const router = useRouter();
    const toast = useToast();
    const [billingBusy, setBillingBusy] = useState<'checkout' | 'portal' | 'signout' | null>(null);
    const [billingNote, setBillingNote] = useState<string | null>(null);

    async function startCheckout() {
        setBillingNote(null);
        setBillingBusy('checkout');
        try {
            const { url } = await apiSend<{ url: string }>('/api/billing/checkout', 'POST');
            window.location.href = url;
        } catch (caught) {
            const message = caught instanceof Error ? caught.message : 'Could not start checkout.';
            setBillingNote(message);
            toast.push(message, 'error');
            setBillingBusy(null);
        }
    }

    async function openPortal() {
        setBillingNote(null);
        setBillingBusy('portal');
        try {
            const { url } = await apiSend<{ url: string }>('/api/billing/portal', 'POST');
            window.location.href = url;
        } catch (caught) {
            const message = caught instanceof Error ? caught.message : 'Could not open the billing portal.';
            setBillingNote(message);
            toast.push(message, 'error');
            setBillingBusy(null);
        }
    }

    async function signOut() {
        setBillingBusy('signout');
        try {
            await apiSend('/api/auth/sign-out', 'POST');
            router.push('/');
            router.refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Could not sign out.', 'error');
            setBillingBusy(null);
        }
    }

    if (error && !data) {
        return (
            <Panel>
                <ErrorPanel message={error} onRetry={refresh} />
            </Panel>
        );
    }
    if (!data) {
        return (
            <Panel>
                <TableSkeleton rows={8} columns={3} />
            </Panel>
        );
    }

    const account = data.account;
    const plan = account.plan;

    return (
        <div>
            <PageHeader
                title="Settings and status"
                description="Your account and plan, plus every integration fact. Values on this page are booleans and names, never secrets, and configuration is read on the server only."
                actions={
                    <Link href="/runs">
                        <Button size="sm" variant="secondary">
                            Open runs
                        </Button>
                    </Link>
                }
            />

            <div id="plan" className="mb-3 grid gap-3 xl:grid-cols-[1.1fr_1fr]">
                <Panel>
                    <PanelHeader
                        title="Account"
                        subtitle="Signed in with email and password"
                        action={<Badge tone={plan.plan === 'pro' ? 'up' : 'outline'}>{plan.label}</Badge>}
                    />
                    <div className="space-y-2 p-3 text-[11.5px]">
                        <Line label="Email" value={account.email} />
                        <Line label="Name" value={account.name ?? 'not set'} />
                        <Line label="Plan" value={`${plan.label}${plan.source ? ` (${plan.source})` : ''}`} ok={plan.plan === 'pro'} />
                        {plan.currentPeriodEnd ? (
                            <Line label={plan.plan === 'pro' ? 'Renews / ends' : 'Paid period ended'} value={fmtDateTime(plan.currentPeriodEnd)} />
                        ) : plan.source === 'manual' && plan.plan === 'pro' ? (
                            <Line label="Granted by hand" value="never expires" ok />
                        ) : null}
                        <Line label="Account created" value={fmtDateTime(account.createdAt)} />
                        <Line label="Owner access" value={account.admin ? 'yes' : 'no'} ok={account.admin} />
                        <div className="flex flex-wrap gap-2 pt-2">
                            {plan.plan === 'free' ? (
                                <Button variant="primary" size="sm" loading={billingBusy === 'checkout'} onClick={() => void startCheckout()}>
                                    <CreditCard size={12} /> Upgrade to Pro
                                </Button>
                            ) : null}
                            {plan.plan === 'pro' && plan.source === 'polar' ? (
                                <Button variant="secondary" size="sm" loading={billingBusy === 'portal'} onClick={() => void openPortal()}>
                                    <CreditCard size={12} /> Manage billing
                                </Button>
                            ) : null}
                            {account.admin ? (
                                <Link href="/admin">
                                    <Button variant="secondary" size="sm">
                                        <Shield size={12} /> Accounts
                                    </Button>
                                </Link>
                            ) : null}
                            <Button variant="secondary" size="sm" loading={billingBusy === 'signout'} onClick={() => void signOut()}>
                                <LogOut size={12} /> Sign out
                            </Button>
                        </div>
                        {billingNote ? (
                            <p className="mt-2 rounded border border-amber/30 bg-amber/[0.07] px-2.5 py-2 text-[11px] leading-relaxed text-amber">{billingNote}</p>
                        ) : null}
                        {!data.billing.configured ? (
                            <p className="mt-2 rounded border border-line bg-panel-2/60 px-2.5 py-2 text-[10.5px] leading-relaxed text-dim">
                                Polar billing is not configured on this deployment yet. Checkout and the customer portal turn on once POLAR_ACCESS_TOKEN,
                                POLAR_PRODUCT_ID and POLAR_WEBHOOK_SECRET are set. Until then accounts stay on Free, or the owner can grant Pro from the
                                Accounts page.
                            </p>
                        ) : null}
                    </div>
                </Panel>

                <Panel>
                    <PanelHeader title="Plan limits" subtitle="Enforced on the server in every route handler" action={<UserRound size={14} className="text-accent" />} />
                    <Table>
                        <thead>
                            <tr>
                                <TH>Limit</TH>
                                <TH align="right">Free</TH>
                                <TH align="right">Pro</TH>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <TD className="text-[11px] text-muted">Markets per explorer query</TD>
                                <TD align="right" className="tnum text-[11px] text-muted">{PLANS.free.markets}</TD>
                                <TD align="right" className="tnum text-[11px] text-ink">{PLANS.pro.markets}</TD>
                            </tr>
                            <tr>
                                <TD className="text-[11px] text-muted">Watchlists</TD>
                                <TD align="right" className="tnum text-[11px] text-muted">{PLANS.free.watchlists}</TD>
                                <TD align="right" className="tnum text-[11px] text-ink">{PLANS.pro.watchlists}</TD>
                            </tr>
                            <tr>
                                <TD className="text-[11px] text-muted">Monitor rules</TD>
                                <TD align="right" className="tnum text-[11px] text-muted">{PLANS.free.monitors}</TD>
                                <TD align="right" className="tnum text-[11px] text-ink">{PLANS.pro.monitors}</TD>
                            </tr>
                            <tr>
                                <TD className="text-[11px] text-muted">CSV export</TD>
                                <TD align="right" className="text-[11px] text-muted">no</TD>
                                <TD align="right" className="text-[11px] text-ink">yes</TD>
                            </tr>
                            <tr>
                                <TD className="text-[11px] text-muted">Live order book levels</TD>
                                <TD align="right" className="text-[11px] text-muted">no</TD>
                                <TD align="right" className="text-[11px] text-ink">yes</TD>
                            </tr>
                            <tr>
                                <TD className="text-[11px] text-muted">Start Actor runs</TD>
                                <TD align="right" className="text-[11px] text-muted">no</TD>
                                <TD align="right" className="text-[11px] text-ink">yes</TD>
                            </tr>
                        </tbody>
                    </Table>
                    <p className="border-t border-line-soft px-3 py-2 text-[10.5px] leading-relaxed text-dim">
                        Importing an existing run and reading every screen stay available on Free. Payments are handled by Polar as merchant of record;
                        the price is shown at checkout.
                    </p>
                </Panel>
            </div>

            <div className="mb-3 grid gap-3 xl:grid-cols-2">
                <Panel>
                    <PanelHeader title="Data source" action={<Badge tone={data.snapshot?.mode === 'demo' ? 'amber' : 'up'}>{data.snapshot?.mode ?? 'none'}</Badge>} />
                    <div className="space-y-2 p-3 text-[11.5px]">
                        <Line label="Actor configured" value={data.apify.configured ? 'yes' : 'no'} ok={data.apify.configured} />
                        <Line label="Actor id" value={data.apify.actorId ?? 'not set'} mono />
                        <Line label="Token present" value={data.apify.hasToken ? 'yes, server side only' : 'no'} ok={data.apify.hasToken} />
                        <Line label="History store" value={data.apify.historyStore} mono />
                        {data.snapshot ? (
                            <>
                                <Line label="Imported run" value={data.snapshot.runId ?? 'none'} mono />
                                <Line label="Collected" value={fmtDateTime(data.snapshot.collectedAt)} />
                                <Line label="Imported" value={fmtDateTime(data.snapshot.importedAt)} />
                                <Line label="Rows" value={`${data.snapshot.markets} markets, ${data.snapshot.trades} trades, ${data.snapshot.candles} candles`} />
                            </>
                        ) : (
                            <p className="text-amber">No snapshot has been imported yet.</p>
                        )}
                        {data.snapshot?.mode === 'demo' ? <p className="text-[11px] leading-relaxed text-amber">{data.snapshot.demoReason}</p> : null}
                    </div>
                </Panel>

                <Panel>
                    <PanelHeader title="Runtime" />
                    <div className="space-y-2 p-3 text-[11.5px]">
                        <Line label="Environment" value={data.runtime.nodeEnv} />
                        <Line label="On Vercel" value={data.runtime.onVercel ? 'yes' : 'no'} />
                        <Line label="Store" value={data.storage.description} ok={data.storage.durable} />
                        <Line label="Store durable" value={data.storage.durable ? 'yes' : 'no, state is lost on restart'} ok={data.storage.durable} />
                        <Line label="Billing configured" value={data.billing.configured ? 'yes (Polar)' : 'not configured'} ok={data.billing.configured} />
                        <Line label="Run secret required" value={data.runProtection.requiresSecret ? 'yes' : 'no'} />
                        <Line label="Alert webhook" value={data.alerts.webhookConfigured ? 'configured' : 'not configured'} ok={data.alerts.webhookConfigured} />
                        <Line label="Your watchlists" value={String(data.counts.watchlists)} />
                        <Line label="Your monitors" value={String(data.counts.monitors)} />
                    </div>
                </Panel>
            </div>

            <Panel className="mb-3">
                <PanelHeader title="Environment variables" subtitle="Copy these into .env.local for development, or the Vercel project settings for production" />
                <Table>
                    <thead>
                        <tr>
                            <TH>Variable</TH>
                            <TH>Required</TH>
                            <TH>What it does</TH>
                        </tr>
                    </thead>
                    <tbody>
                        {ENV.map((row) => (
                            <TR key={row.key}>
                                <TD className="whitespace-nowrap font-mono text-[10.5px] text-accent">{row.key}</TD>
                                <TD>{row.required ? <Badge tone="down">required</Badge> : <Badge tone="outline">optional</Badge>}</TD>
                                <TD className="text-[11px] leading-relaxed text-muted">{row.note}</TD>
                            </TR>
                        ))}
                    </tbody>
                </Table>
            </Panel>

            <div className="mb-3 grid gap-3 xl:grid-cols-3">
                <Panel>
                    <PanelHeader title="Deploy on Vercel" />
                    <ol className="list-decimal space-y-1.5 p-3 pl-7 text-[11px] leading-relaxed text-muted">
                        <li>Set APIFY_TOKEN and APIFY_ACTOR_ID in the project environment.</li>
                        <li>Connect Upstash Redis, so accounts, sessions, watchlists and the snapshot survive.</li>
                        <li>Deploy. The first account you create becomes the owner; you can also list ADMIN_EMAILS.</li>
                        <li>Optional: set the four POLAR_* variables and point a Polar webhook at /api/billing/webhook to take payments.</li>
                        <li>vercel.json already schedules GET /api/monitors/check daily. Set CRON_SECRET so only the cron can run it.</li>
                    </ol>
                </Panel>
                <Panel>
                    <PanelHeader title="Run locally" />
                    <pre className="overflow-x-auto p-3 font-mono text-[10.5px] leading-relaxed text-muted">{`cp .env.example .env.local
npm install
npm run dev
# create an account at /sign-up

npm test        # unit tests
npm run build   # production build`}</pre>
                </Panel>
                <Panel>
                    <PanelHeader title="Safety boundaries" />
                    <ul className="space-y-1.5 p-3 text-[11px] leading-relaxed text-muted">
                        <li className="flex gap-1.5">
                            <KeyRound size={12} className="mt-0.5 shrink-0 text-dim" /> The Apify token and Polar token are read only inside route handlers and
                            are never returned by an endpoint.
                        </li>
                        <li className="flex gap-1.5">
                            <Server size={12} className="mt-1 shrink-0 text-dim" /> Starting a run is rate limited, needs the Pro plan, and can also require a
                            shared secret.
                        </li>
                        <li className="flex gap-1.5">
                            <Database size={12} className="mt-0.5 shrink-0 text-dim" /> Writes are validated with Zod and storage keys are whitelisted.
                        </li>
                        <li className="flex gap-1.5">
                            <ShieldCheck size={12} className="mt-0.5 shrink-0 text-dim" /> Public Kalshi data only. No Kalshi account, no cookies, no scraping
                            behind a login.
                        </li>
                    </ul>
                </Panel>
            </div>

            <Panel>
                <PanelHeader title="Feature status" subtitle="What is implemented in this build, and what is deliberately not" />
                <div className="grid gap-2 p-3 md:grid-cols-2">
                    {FEATURES.map((feature) => (
                        <div key={feature.name} className="flex gap-2 rounded border border-line-soft px-2.5 py-2">
                            {feature.done ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-up" /> : <Circle size={13} className="mt-0.5 shrink-0 text-dim" />}
                            <div className="min-w-0">
                                <div className="text-[11.5px] text-ink">{feature.name}</div>
                                <p className="mt-0.5 text-[10.5px] leading-relaxed text-dim">{feature.note}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </Panel>
        </div>
    );
}

function Line({ label, value, ok, mono }: { label: string; value: string; ok?: boolean; mono?: boolean }) {
    return (
        <div className="flex items-start justify-between gap-3">
            <span className="text-dim">{label}</span>
            <span className={`${mono ? 'font-mono text-[10.5px]' : ''} ${ok === undefined ? 'text-ink' : ok ? 'text-up' : 'text-amber'} max-w-[60%] break-words text-right`}>
                {value}
            </span>
        </div>
    );
}
