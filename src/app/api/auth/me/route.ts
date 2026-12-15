import { currentUser } from '@/lib/auth/guard';
import { planSummary } from '@/lib/auth/entitlement';
import { isAdmin, publicUser } from '@/lib/auth/users';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
    try {
        const user = await currentUser();
        if (!user) return fail('Not signed in.', 401);
        return ok({ user: { ...publicUser(user), admin: isAdmin(user), plan: planSummary(user) } });
    } catch (error) {
        return errorResponse(error);
    }
}
