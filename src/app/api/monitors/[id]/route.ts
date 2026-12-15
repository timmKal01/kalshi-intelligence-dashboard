import { deleteMonitor, updateMonitor } from '@/lib/data/monitors';
import { formatZodError, monitorPatchSchema } from '@/lib/validation';
import { requireUser } from '@/lib/auth/guard';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
    const limited = writeLimit(request, 'monitors:patch', 60, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const { id } = await context.params;
        const body = await request.json().catch(() => null);
        const parsed = monitorPatchSchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const updated = await updateMonitor(user.id, id, parsed.data);
        if (!updated) return fail('Monitor not found.', 404);
        return ok(updated);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
    const limited = writeLimit(request, 'monitors:delete', 30, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const { id } = await context.params;
        const removed = await deleteMonitor(user.id, id);
        if (!removed) return fail('Monitor not found.', 404);
        return ok({ id, deleted: true });
    } catch (error) {
        return errorResponse(error);
    }
}
