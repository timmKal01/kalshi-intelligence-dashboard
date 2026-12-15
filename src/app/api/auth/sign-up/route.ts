import { signUpSchema } from '@/lib/auth/schemas';
import { formatZodError } from '@/lib/validation';
import { hashPassword, passwordProblem } from '@/lib/auth/password';
import { createUser, publicUser } from '@/lib/auth/users';
import { createSession } from '@/lib/auth/session';
import { planSummary } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse, rateLimit, clientIp } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
    const limit = rateLimit(`signup:${clientIp(request)}`, 5, 10 * 60_000);
    if (!limit.allowed) return fail(`Too many sign up attempts. Try again in ${limit.retryAfter}s.`, 429);

    try {
        const body = await request.json().catch(() => null);
        const parsed = signUpSchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const problem = passwordProblem(parsed.data.password);
        if (problem) return fail(problem, 422);

        const passwordHash = await hashPassword(parsed.data.password);
        const user = await createUser({
            email: parsed.data.email,
            name: parsed.data.name ?? null,
            passwordHash,
        });
        const cookie = await createSession(user.id, request.headers.get('user-agent'));
        const response = ok({ user: { ...publicUser(user), plan: planSummary(user) } }, { status: 201 });
        response.cookies.set(cookie.name, cookie.value, cookie.options);
        return response;
    } catch (error) {
        return errorResponse(error);
    }
}
