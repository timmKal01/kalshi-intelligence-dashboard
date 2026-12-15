import { deleteWatchlist, updateWatchlist } from '@/lib/data/watchlists';
import { formatZodError, watchlistPatchSchema } from '@/lib/validation';
import { requireUser } from '@/lib/auth/guard';
import { limitsFor } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
    const limited = writeLimit(request, 'watchlists:patch', 60, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const { id } = await context.params;
        const body = await request.json().catch(() => null);
        const parsed = watchlistPatchSchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const updated = await updateWatchlist(user.id, id, parsed.data, limitsFor(user).watchlists);
        if (!updated) return fail('Watchlist not found.', 404);
        return ok(updated);
    } catch (error) {
        return errorResponse(error);
    }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
    const limited = writeLimit(request, 'watchlists:delete', 30, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const { id } = await context.params;
        const removed = await deleteWatchlist(user.id, id);
        if (!removed) return fail('Watchlist not found.', 404);
        return ok({ id, deleted: true });
    } catch (error) {
        return errorResponse(error);
    }
}
