import { loadSnapshot } from '@/lib/data/snapshot-service';
import { filterMarkets, marketsToCsv, queryMarkets, sortMarkets, uniqueValues } from '@/lib/kalshi/query';
import { formatZodError, marketQuerySchema, searchParamsToObject } from '@/lib/validation';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
    try {
        const url = new URL(request.url);
        const parsed = marketQuerySchema.safeParse(searchParamsToObject(url.searchParams));
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);

        const snapshot = await loadSnapshot();

        if (parsed.data.format === 'csv') {
            // The export covers every filtered row, not only the visible page.
            const filtered = sortMarkets(filterMarkets(snapshot.markets, parsed.data), parsed.data.sort, parsed.data.dir);
            return new Response(marketsToCsv(filtered), {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="kalshi-markets-${new Date().toISOString().slice(0, 10)}.csv"`,
                },
            });
        }

        const page = queryMarkets(snapshot.markets, parsed.data);
        return ok({
            ...page,
            provenance: snapshot.provenance,
            categories: uniqueValues(snapshot.markets, 'category'),
            statuses: uniqueValues(snapshot.markets, 'status'),
            warnings: snapshot.warnings,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
