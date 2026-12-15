import { requireAdmin } from '@/lib/auth/guard';
import { adminPlanSchema } from '@/lib/auth/schemas';
import { findUserById, listUsers, setDisabled, setPlan } from '@/lib/auth/users';
import { formatZodError } from '@/lib/validation';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Owner only: list accounts. Never returns password hashes or session tokens. */
export async function GET() {
    try {
        await requireAdmin();
        const users = await listUsers();
        return ok({ users, count: users.length });
    } catch (error) {
        return errorResponse(error);
    }
}

/** Owner only: grant or remove Pro by hand, or disable an account. */
export async function PATCH(request: Request) {
    const limited = writeLimit(request, 'admin:users', 60, 60_000);
    if (limited) return limited;
    try {
        await requireAdmin();
        const body = await request.json().catch(() => null);
        const parsed = adminPlanSchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);

        let updated = await findUserById(parsed.data.userId);
        if (!updated) return fail('Account not found.', 404);
        if (parsed.data.plan !== undefined) {
            updated =
                (await setPlan(updated.id, {
                    plan: parsed.data.plan,
                    planSource: 'manual',
                    currentPeriodEnd: null,
                })) ?? updated;
        }
        if (parsed.data.disabled !== undefined) {
            updated = (await setDisabled(updated.id, parsed.data.disabled)) ?? updated;
        }
        return ok({
            id: updated.id,
            plan: updated.plan,
            planSource: updated.planSource,
            currentPeriodEnd: updated.currentPeriodEnd,
            disabled: updated.disabled,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
