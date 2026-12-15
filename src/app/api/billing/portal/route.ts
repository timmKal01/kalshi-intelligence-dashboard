import { requireUser, HttpError } from '@/lib/auth/guard';
import { createPortalSession, PolarError } from '@/lib/billing/polar';
import { ok, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Opens Polar's customer portal so the buyer can update payment or cancel. */
export async function POST(request: Request) {
    const limited = writeLimit(request, 'billing:portal', 10, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        if (!user.polarCustomerId) throw new HttpError('This account has no billing profile yet. Upgrade first.', 409);
        const session = await createPortalSession(user.polarCustomerId);
        return ok(session);
    } catch (error) {
        if (error instanceof PolarError) {
            return errorResponse(Object.assign(new Error(error.message), { status: error.status }));
        }
        return errorResponse(error);
    }
}
