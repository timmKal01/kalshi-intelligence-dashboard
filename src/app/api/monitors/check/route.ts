import { evaluateMonitors, listAlerts } from '@/lib/data/monitors';
import { loadSnapshot } from '@/lib/data/snapshot-service';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Alert evaluation over the cached snapshot. It never starts an Actor run.
 *
 * Two ways in, with different protection:
 * - GET is the scheduled path for Vercel Cron (see vercel.json). When
 *   CRON_SECRET is set, this one requires `Authorization: Bearer <secret>`,
 *   which is exactly the header Vercel Cron sends.
 * - POST is the in-app path used by the Monitoring page, rate limited per IP.
 *   It cannot carry a secret, so CRON_SECRET does not apply to it.
 */
async function evaluate(request: Request) {
    const limited = writeLimit(request, 'monitors:check', 12, 60_000);
    if (limited) return limited;

    try {
        const snapshot = await loadSnapshot();
        const result = await evaluateMonitors(snapshot);
        return ok({ ...result, provenance: snapshot.provenance, recent: (await listAlerts()).slice(0, 20) });
    } catch (error) {
        return errorResponse(error);
    }
}

/** Vercel Cron uses GET. Protected by CRON_SECRET when that variable is set. */
export async function GET(request: Request) {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
        const authorization = request.headers.get('authorization');
        const header = request.headers.get('x-cron-secret');
        if (authorization !== `Bearer ${cronSecret}` && header !== cronSecret) {
            return fail('This endpoint requires the CRON_SECRET header.', 401);
        }
    }
    return evaluate(request);
}

/** The Monitoring page uses POST. Rate limited, no secret required. */
export async function POST(request: Request) {
    return evaluate(request);
}
