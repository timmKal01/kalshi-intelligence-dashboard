import { requireUser } from '@/lib/auth/guard';
import { createCheckout, PolarError } from '@/lib/billing/polar';
import { ok, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Starts a Polar checkout for the signed in account and returns where to send the browser. */
export async function POST(request: Request) {
    const limited = writeLimit(request, 'billing:checkout', 10, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const origin = new URL(request.url).origin;
        const session = await createCheckout({ userId: user.id, email: user.email, origin });
        return ok(session);
    } catch (error) {
        if (error instanceof PolarError) {
            return errorResponse(Object.assign(new Error(error.message), { status: error.status }));
        }
        return errorResponse(error);
    }
}
