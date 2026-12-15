import { createMonitor, listAlerts, listMonitors, monitorSummary } from '@/lib/data/monitors';
import { formatZodError, monitorBodySchema } from '@/lib/validation';
import { isConfigured } from '@/lib/apify/client';
import { requireUser } from '@/lib/auth/guard';
import { limitsFor } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
    try {
        const user = await requireUser();
        const [monitors, alerts] = await Promise.all([listMonitors(user.id), listAlerts(user.id)]);
        const limits = limitsFor(user);
        return ok({
            monitors,
            alerts,
            limit: limits.monitors,
            summary: monitorSummary(monitors),
            webhookConfigured: Boolean(process.env.ALERT_WEBHOOK_URL),
            scheduler: {
                note: 'Alerts are evaluated when this endpoint is called, either by the Monitoring page or by a scheduled job. The app ships no background worker.',
                configured: Boolean(process.env.CRON_SECRET),
            },
            apifyConfigured: isConfigured(),
        });
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request: Request) {
    const limited = writeLimit(request, 'monitors:write', 30, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const body = await request.json().catch(() => null);
        const parsed = monitorBodySchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const monitor = await createMonitor(
            user.id,
            {
                name: parsed.data.name,
                type: parsed.data.type,
                tickers: parsed.data.tickers,
                threshold: parsed.data.threshold,
                direction: parsed.data.direction,
                enabled: parsed.data.enabled,
            },
            limitsFor(user).monitors,
        );
        return ok(monitor, { status: 201 });
    } catch (error) {
        return errorResponse(error);
    }
}
