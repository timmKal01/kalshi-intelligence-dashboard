import { signInSchema } from '@/lib/auth/schemas';
import { burnPasswordCheck, verifyPassword } from '@/lib/auth/password';
import { findUserByEmail, normalizeEmail, publicUser, recordLogin } from '@/lib/auth/users';
import { createSession } from '@/lib/auth/session';
import { planSummary } from '@/lib/auth/entitlement';
import { formatZodError } from '@/lib/validation';
import { ok, fail, errorResponse, rateLimit, clientIp } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const WRONG = 'That email and password do not match an account.';

export async function POST(request: Request) {
    const ipLimit = rateLimit(`signin:ip:${clientIp(request)}`, 15, 10 * 60_000);
    if (!ipLimit.allowed) return fail(`Too many sign in attempts. Try again in ${ipLimit.retryAfter}s.`, 429);

    try {
        const body = await request.json().catch(() => null);
        const parsed = signInSchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);

        const email = normalizeEmail(parsed.data.email);
        const emailLimit = rateLimit(`signin:email:${email}`, 8, 15 * 60_000);
        if (!emailLimit.allowed) return fail(`Too many attempts for this account. Try again in ${emailLimit.retryAfter}s.`, 429);

        const user = await findUserByEmail(email);
        if (!user) {
            await burnPasswordCheck(parsed.data.password);
            return fail(WRONG, 401);
        }
        const valid = await verifyPassword(parsed.data.password, user.passwordHash);
        if (!valid) return fail(WRONG, 401);
        if (user.disabled) return fail('This account has been disabled.', 403);

        await recordLogin(user.id);
        const cookie = await createSession(user.id, request.headers.get('user-agent'));
        const response = ok({ user: { ...publicUser(user), plan: planSummary(user) } });
        response.cookies.set(cookie.name, cookie.value, cookie.options);
        return response;
    } catch (error) {
        return errorResponse(error);
    }
}
