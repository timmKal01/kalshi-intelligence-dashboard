import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Plan, PlanSource } from '@/lib/auth/users';

/**
 * Polar as the merchant of record: checkout, the customer portal, and the
 * subscription webhook that flips an account to Pro or back.
 *
 * Nothing here runs unless the environment is configured. With no token the
 * app still works, accounts simply stay on the Free plan and Settings says
 * checkout is not configured.
 */

export type PolarServer = 'production' | 'sandbox';

export interface PolarConfig {
    token: string;
    productId: string;
    server: PolarServer;
    webhookSecret: string | null;
}

export function polarConfig(): PolarConfig | null {
    const token = process.env.POLAR_ACCESS_TOKEN?.trim();
    const productId = process.env.POLAR_PRODUCT_ID?.trim();
    if (!token || !productId) return null;
    return {
        token,
        productId,
        server: process.env.POLAR_SERVER === 'sandbox' ? 'sandbox' : 'production',
        webhookSecret: process.env.POLAR_WEBHOOK_SECRET?.trim() || null,
    };
}

export function billingConfigured(): boolean {
    return polarConfig() !== null;
}

export function apiBase(server: PolarServer): string {
    return server === 'sandbox' ? 'https://sandbox-api.polar.sh' : 'https://api.polar.sh';
}

export class PolarError extends Error {
    readonly status: number;
    constructor(message: string, status = 502) {
        super(message);
        this.status = status;
    }
}

async function polarPost<T>(config: PolarConfig, path: string, body: unknown): Promise<T> {
    let response: Response;
    try {
        response = await fetch(`${apiBase(config.server)}/v1${path}`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${config.token}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15_000),
        });
    } catch {
        throw new PolarError('Could not reach Polar. Try again in a moment.');
    }
    if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new PolarError(`Polar answered ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}.`);
    }
    return (await response.json()) as T;
}

export interface CheckoutInput {
    userId: string;
    email: string;
    origin: string;
}

/** Creates a hosted checkout session and returns the URL to send the buyer to. */
export async function createCheckout(input: CheckoutInput): Promise<{ url: string }> {
    const config = polarConfig();
    if (!config) throw new PolarError('Checkout is not configured. Set POLAR_ACCESS_TOKEN and POLAR_PRODUCT_ID.', 412);
    const checkout = await polarPost<{ url?: string }>(config, '/checkouts', {
        products: [config.productId],
        success_url: `${input.origin}/settings?checkout=success`,
        return_url: `${input.origin}/settings`,
        customer_email: input.email,
        external_customer_id: input.userId,
        metadata: { userId: input.userId },
        allow_discount_codes: true,
    });
    if (!checkout.url) throw new PolarError('Polar did not return a checkout URL.');
    return { url: checkout.url };
}

/** Creates a customer portal session so the buyer can update or cancel the plan. */
export async function createPortalSession(customerId: string): Promise<{ url: string }> {
    const config = polarConfig();
    if (!config) throw new PolarError('Billing is not configured. Set POLAR_ACCESS_TOKEN and POLAR_PRODUCT_ID.', 412);
    const session = await polarPost<{ customer_portal_url?: string }>(config, '/customer-sessions', { customer_id: customerId });
    if (!session.customer_portal_url) throw new PolarError('Polar did not return a portal URL.');
    return { url: session.customer_portal_url };
}

/* ------------------------------------------------------------------ */
/* Webhook signature verification (Standard Webhooks, used by Polar)   */
/* ------------------------------------------------------------------ */

export interface WebhookHeaders {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
}

export interface WebhookCheck {
    valid: boolean;
    reason?: string;
}

const TOLERANCE_SECONDS = 5 * 60;

function secretBytes(secret: string): Buffer {
    const raw = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
    return Buffer.from(raw, 'base64');
}

export function signWebhook(secret: string, id: string, timestamp: string, body: string): string {
    const message = `${id}.${timestamp}.${body}`;
    return createHmac('sha256', secretBytes(secret)).update(message).digest('base64');
}

export function verifyWebhook(headers: WebhookHeaders, body: string, secret: string, now = Date.now()): WebhookCheck {
    if (!headers.id || !headers.timestamp || !headers.signature) return { valid: false, reason: 'Missing webhook headers.' };
    const seconds = Number(headers.timestamp);
    if (!Number.isFinite(seconds)) return { valid: false, reason: 'Bad timestamp.' };
    if (Math.abs(now / 1000 - seconds) > TOLERANCE_SECONDS) return { valid: false, reason: 'Timestamp outside the tolerance.' };
    const expected = signWebhook(secret, headers.id, headers.timestamp, body);
    const expectedBuffer = Buffer.from(expected);
    const candidates = headers.signature
        .split(' ')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => (entry.startsWith('v1,') ? entry.slice(3) : entry));
    for (const candidate of candidates) {
        const actual = Buffer.from(candidate);
        if (actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer)) return { valid: true };
    }
    return { valid: false, reason: 'Signature does not match.' };
}

/* ------------------------------------------------------------------ */
/* Event mapping                                                       */
/* ------------------------------------------------------------------ */

export interface PolarSubscription {
    id?: string;
    status?: string;
    current_period_end?: string | null;
    product_id?: string | null;
    customer?: { id?: string; external_id?: string | null; email?: string | null } | null;
    metadata?: Record<string, string | undefined> | null;
}

export interface PolarEvent {
    type?: string;
    data?: PolarSubscription | Record<string, unknown>;
}

export interface PlanChange {
    userId: string | null;
    customerId: string | null;
    subscriptionId: string | null;
    plan: Plan;
    planSource: PlanSource;
    currentPeriodEnd: string | null;
    eventType: string;
}

function asSubscription(event: PolarEvent): PolarSubscription | null {
    if (!event.data || typeof event.data !== 'object') return null;
    return event.data as PolarSubscription;
}

/**
 * Turns a Polar subscription event into a plan change.
 * active, trialing and uncanceled grant Pro until the period ends.
 * canceled and past_due keep Pro until that same end date; effectivePlan in
 * entitlement.ts stops applying it once the date passes.
 * revoked ends Pro at once.
 */
export function planChangeFromEvent(event: PolarEvent, now = new Date()): PlanChange | null {
    const type = event.type ?? '';
    if (!type.startsWith('subscription.')) return null;
    const subscription = asSubscription(event);
    if (!subscription) return null;
    const userId = subscription.metadata?.userId ?? subscription.customer?.external_id ?? null;
    const customerId = subscription.customer?.id ?? null;
    const subscriptionId = subscription.id ?? null;
    const periodEnd = subscription.current_period_end ?? null;
    const status = subscription.status ?? '';

    const base = { userId, customerId, subscriptionId, planSource: 'polar' as const, eventType: type };

    if (type === 'subscription.revoked' || status === 'revoked') {
        return { ...base, plan: 'free', currentPeriodEnd: now.toISOString() };
    }
    if (type === 'subscription.canceled' || status === 'canceled') {
        return { ...base, plan: 'pro', currentPeriodEnd: periodEnd ?? now.toISOString() };
    }
    if (status === 'active' || status === 'trialing' || status === 'past_due' || type === 'subscription.uncanceled' || type === 'subscription.resumed' || type === 'subscription.updated') {
        const end = periodEnd ? Date.parse(periodEnd) : NaN;
        if (Number.isFinite(end)) {
            return { ...base, plan: end > now.getTime() ? 'pro' : 'free', currentPeriodEnd: periodEnd };
        }
        return { ...base, plan: 'pro', currentPeriodEnd: null };
    }
    if (status === 'incomplete' || status === 'incomplete_expired' || status === 'unpaid') {
        return { ...base, plan: 'free', currentPeriodEnd: now.toISOString() };
    }
    return null;
}
