import { describe, expect, it } from 'vitest';
import { planChangeFromEvent, signWebhook, verifyWebhook } from '@/lib/billing/polar';
import { effectivePlan } from '@/lib/auth/entitlement';

const SECRET = `whsec_${Buffer.from('test-webhook-secret').toString('base64')}`;
const NOW = Date.parse('2026-12-15T12:00:00.000Z');
const BODY = JSON.stringify({ type: 'subscription.active', data: { id: 'sub_1' } });

function headers(overrides: Partial<{ id: string | null; timestamp: string | null; signature: string | null }> = {}) {
    const id = 'msg_1';
    const timestamp = String(Math.floor(NOW / 1000));
    return {
        id,
        timestamp,
        signature: `v1,${signWebhook(SECRET, id, timestamp, BODY)}`,
        ...overrides,
    };
}

describe('Polar webhook signature', () => {
    it('accepts a correctly signed body inside the time window', () => {
        expect(verifyWebhook(headers(), BODY, SECRET, NOW)).toEqual({ valid: true });
    });

    it('rejects a tampered body', () => {
        const check = verifyWebhook(headers(), `${BODY} `, SECRET, NOW);
        expect(check.valid).toBe(false);
        expect(check.reason).toMatch(/Signature/);
    });

    it('rejects a missing signature or headers', () => {
        expect(verifyWebhook(headers({ signature: null }), BODY, SECRET, NOW).valid).toBe(false);
        expect(verifyWebhook(headers({ id: null }), BODY, SECRET, NOW).reason).toMatch(/Missing/);
        expect(verifyWebhook(headers({ timestamp: 'not-a-number' }), BODY, SECRET, NOW).reason).toMatch(/timestamp/i);
    });

    it('rejects a timestamp outside the tolerance', () => {
        const old = String(Math.floor(NOW / 1000) - 3600);
        const signature = `v1,${signWebhook(SECRET, 'msg_1', old, BODY)}`;
        expect(verifyWebhook({ id: 'msg_1', timestamp: old, signature }, BODY, SECRET, NOW).reason).toMatch(/tolerance/);
    });

    it('accepts a plain secret without the whsec_ prefix and multiple signatures', () => {
        const raw = Buffer.from('test-webhook-secret').toString('base64');
        const timestamp = String(Math.floor(NOW / 1000));
        const good = signWebhook(raw, 'msg_1', timestamp, BODY);
        expect(verifyWebhook({ id: 'msg_1', timestamp, signature: `v1,wrong v1,${good}` }, BODY, raw, NOW).valid).toBe(true);
    });
});

describe('Polar subscription events to plan changes', () => {
    const future = new Date(NOW + 30 * 86_400_000).toISOString();
    const past = new Date(NOW - 86_400_000).toISOString();

    it('grants Pro while an active subscription is inside its period', () => {
        const change = planChangeFromEvent(
            {
                type: 'subscription.active',
                data: {
                    id: 'sub_1',
                    status: 'active',
                    current_period_end: future,
                    customer: { id: 'cus_1', external_id: 'user-1', email: 'owner@example.com' },
                    metadata: { userId: 'user-1' },
                },
            },
            new Date(NOW),
        );
        expect(change).toMatchObject({ userId: 'user-1', customerId: 'cus_1', subscriptionId: 'sub_1', plan: 'pro', planSource: 'polar', currentPeriodEnd: future });
        expect(effectivePlan({ plan: change!.plan, disabled: false, currentPeriodEnd: change!.currentPeriodEnd })).toBe('pro');
    });

    it('keeps Pro until the period ends after a cancellation, then expires', () => {
        const futureCancel = planChangeFromEvent(
            { type: 'subscription.canceled', data: { id: 'sub_1', status: 'canceled', current_period_end: future, metadata: { userId: 'user-1' } } },
            new Date(NOW),
        );
        expect(futureCancel).toMatchObject({ plan: 'pro', currentPeriodEnd: future });
        expect(effectivePlan({ plan: futureCancel!.plan, disabled: false, currentPeriodEnd: futureCancel!.currentPeriodEnd })).toBe('pro');

        const pastCancel = planChangeFromEvent(
            { type: 'subscription.canceled', data: { id: 'sub_1', status: 'canceled', current_period_end: past, metadata: { userId: 'user-1' } } },
            new Date(NOW),
        );
        expect(effectivePlan({ plan: pastCancel!.plan, disabled: false, currentPeriodEnd: pastCancel!.currentPeriodEnd })).toBe('free');
    });

    it('ends Pro at once on a revocation', () => {
        const change = planChangeFromEvent(
            { type: 'subscription.revoked', data: { id: 'sub_1', status: 'revoked', current_period_end: future, metadata: { userId: 'user-1' } } },
            new Date(NOW),
        );
        expect(change).toMatchObject({ plan: 'free' });
        expect(effectivePlan({ plan: change!.plan, disabled: false, currentPeriodEnd: change!.currentPeriodEnd })).toBe('free');
    });

    it('falls back to the external customer id and ignores unrelated events', () => {
        const change = planChangeFromEvent(
            { type: 'subscription.updated', data: { id: 'sub_2', status: 'active', current_period_end: future, customer: { id: 'cus_2', external_id: 'user-2' } } },
            new Date(NOW),
        );
        expect(change?.userId).toBe('user-2');
        expect(planChangeFromEvent({ type: 'order.paid', data: {} }, new Date(NOW))).toBeNull();
        expect(planChangeFromEvent({ type: 'subscription.active', data: {} }, new Date(NOW))).toBeNull();
    });
});
