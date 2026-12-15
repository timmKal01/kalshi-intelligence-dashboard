import { planChangeFromEvent, verifyWebhook, type PolarEvent } from '@/lib/billing/polar';
import { findUserByEmail, findUserById, listUsers, setPlan } from '@/lib/auth/users';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Polar calls this when a subscription is created, renewed, canceled or
 * revoked. The body is verified against POLAR_WEBHOOK_SECRET before anything
 * is written. Nothing here trusts the payload without that check.
 */
export async function POST(request: Request) {
    const secret = process.env.POLAR_WEBHOOK_SECRET?.trim();
    if (!secret) return fail('Polar webhooks are not configured.', 503);

    try {
        const body = await request.text();
        const check = verifyWebhook(
            {
                id: request.headers.get('webhook-id'),
                timestamp: request.headers.get('webhook-timestamp'),
                signature: request.headers.get('webhook-signature'),
            },
            body,
            secret,
        );
        if (!check.valid) return fail(check.reason ?? 'Invalid webhook signature.', 401);

        let event: PolarEvent;
        try {
            event = JSON.parse(body) as PolarEvent;
        } catch {
            return fail('Webhook body is not JSON.', 400);
        }

        const change = planChangeFromEvent(event);
        if (!change) return ok({ ignored: true, type: event.type ?? null });

        // Resolve the account: metadata first, then external id, then email, then customer id.
        let user = change.userId ? await findUserById(change.userId) : null;
        const sub = (event.data ?? {}) as { customer?: { email?: string | null } };
        if (!user && sub.customer?.email) user = await findUserByEmail(sub.customer.email);
        if (!user && change.customerId) {
            const all = await listUsers();
            for (const summary of all) {
                const candidate = await findUserById(summary.id);
                if (candidate?.polarCustomerId === change.customerId) {
                    user = candidate;
                    break;
                }
            }
        }
        if (!user) return ok({ ignored: true, reason: 'No matching account.', type: change.eventType });

        await setPlan(user.id, {
            plan: change.plan,
            planSource: change.planSource,
            currentPeriodEnd: change.currentPeriodEnd,
            polarCustomerId: change.customerId ?? user.polarCustomerId,
            polarSubscriptionId: change.subscriptionId ?? user.polarSubscriptionId,
        });
        return ok({ updated: true, userId: user.id, plan: change.plan, type: change.eventType });
    } catch (error) {
        return errorResponse(error);
    }
}
