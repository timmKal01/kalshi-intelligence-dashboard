import { evaluateAllMonitors, evaluateMonitors, listAlerts } from '@/lib/data/monitors';
import { loadSnapshot } from '@/lib/data/snapshot-service';
import { requireUser } from '@/lib/auth/guard';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Alert evaluation over the cached snapshot. It never starts an Actor run.
 *
 * Two ways in, with different protection:
 * - GET is the scheduled path for Vercel Cron (see vercel.json). When
 *   CRON_SECRET is set, this one requires `Authorization: Bearer <secret>`.
 *   It evaluates every account's rules.
 * - POST is the in-app path used by the Monitoring page, signed in, rate
 *   limited per IP. It only evaluates the caller's own rules.
 */
export async function GET(request: Request) {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
        const authorization = request.headers.get('authorization');
        const header = request.headers.get('x-cron-secret');
        if (authorization !== `Bearer ${cronSecret}` && header !== cronSecret) {
            return fail('This endpoint requires the CRON_SECRET header.', 401);
        }
    }
    try {
        const snapshot = await loadSnapshot();
        const result = await evaluateAllMonitors(snapshot);
        return ok({ ...result, provenance: snapshot.provenance });
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request: Request) {
    const limited = writeLimit(request, 'monitors:check', 12, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const snapshot = await loadSnapshot();
        const result = await evaluateMonitors(snapshot, user.id);
        return ok({ ...result, provenance: snapshot.provenance, recent: (await listAlerts(user.id)).slice(0, 20) });
    } catch (error) {
        return errorResponse(error);
    }
}
