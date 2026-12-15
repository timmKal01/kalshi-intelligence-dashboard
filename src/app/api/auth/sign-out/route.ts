import { clearedCookie, destroySession, sessionTokenFromCookies } from '@/lib/auth/session';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST() {
    try {
        const token = await sessionTokenFromCookies();
        if (token) await destroySession(token);
        const cleared = clearedCookie();
        const response = ok({ signedOut: true });
        response.cookies.set(cleared.name, cleared.value, cleared.options);
        return response;
    } catch (error) {
        return errorResponse(error);
    }
}
