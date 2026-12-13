import { buildOverview } from '@/lib/data/overview';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
    try {
        return ok(await buildOverview());
    } catch (error) {
        return errorResponse(error);
    }
}
