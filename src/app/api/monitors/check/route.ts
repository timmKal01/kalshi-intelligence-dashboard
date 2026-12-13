import { evaluateMonitors, listAlerts } from '@/lib/data/monitors';
import { loadSnapshot } from '@/lib/data/snapshot-service';
import { ok, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Poll based alert evaluation. Call it from the Monitoring page, or from a
 * Vercel Cron entry with the CRON_SECRET header. It reads the cached snapshot,
 * so a check never starts an Actor run.
 */
export async function POST(request: Request) {
    const limited = writeLimit(request, 'monitors:check', 12, 60_000);
    if (limited) return limited;

    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
        const authorization = request.headers.get('authorization');
        const header = request.headers.get('x-cron-secret');
        if (authorization !== `Bearer ${cronSecret}` && header !== cronSecret) {
            return ok({
                alerts: [],
                checked: 0,
                skipped: 0,
                demo: false,
                blocked: 'This endpoint requires the CRON_SECRET header.',
            });
        }
    }

    try {
        const snapshot = await loadSnapshot();
        const result = await evaluateMonitors(snapshot);
        return ok({ ...result, provenance: snapshot.provenance, recent: (await listAlerts()).slice(0, 20) });
    } catch (error) {
        return errorResponse(error);
    }
}
