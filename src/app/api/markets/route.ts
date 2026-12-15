import { loadSnapshot } from '@/lib/data/snapshot-service';
import { filterMarkets, marketsToCsv, paginate, sortMarkets, uniqueValues } from '@/lib/kalshi/query';
import { formatZodError, marketQuerySchema, searchParamsToObject } from '@/lib/validation';
import { requireUser } from '@/lib/auth/guard';
import { hasFeature, limitsFor } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
    try {
        const user = await requireUser();
        const url = new URL(request.url);
        const parsed = marketQuerySchema.safeParse(searchParamsToObject(url.searchParams));
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const query = parsed.data;

        if (query.format === 'csv' && !hasFeature(user, 'csv')) {
            return fail('CSV export is part of the Pro plan.', 403);
        }

        const limits = limitsFor(user);
        const snapshot = await loadSnapshot();

        // Filter and sort over the snapshot, then apply the plan's visible market
        // cap before paging or exporting, so a lower plan cannot be bypassed by
        // asking for a later page or a CSV.
        const matched = sortMarkets(filterMarkets(snapshot.markets, query), query.sort, query.dir);
        const visible = matched.slice(0, limits.markets);

        if (query.format === 'csv') {
            return new Response(marketsToCsv(visible), {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="kalshi-markets-${new Date().toISOString().slice(0, 10)}.csv"`,
                },
            });
        }

        const page = paginate(visible, query.page ?? 1, query.pageSize ?? 25);
        return ok({
            ...page,
            plan: {
                plan: limits.label,
                visibleMarkets: limits.markets,
                matched: matched.length,
                capped: matched.length > limits.markets,
            },
            provenance: snapshot.provenance,
            categories: uniqueValues(snapshot.markets, 'category'),
            statuses: uniqueValues(snapshot.markets, 'status'),
            warnings: snapshot.warnings,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
