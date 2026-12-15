import { buildOverview } from '@/lib/data/overview';
import { requireUser } from '@/lib/auth/guard';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
    try {
        const user = await requireUser();
        return ok(await buildOverview(user.id));
    } catch (error) {
        return errorResponse(error);
    }
}
