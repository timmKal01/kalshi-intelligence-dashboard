import { clientFromEnv } from '@/lib/apify/client';
import { requireUser } from '@/lib/auth/guard';
import { hasFeature } from '@/lib/auth/entitlement';
import { fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const flatten = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Downloads one run's dataset as CSV, built server side so the token stays there. */
export async function GET(_request: Request, context: { params: Promise<{ runId: string }> }) {
    const client = clientFromEnv();
    if (!client) return fail('Apify is not configured.', 412);
    try {
        const user = await requireUser();
        if (!hasFeature(user, 'csv')) return fail('CSV export is part of the Pro plan.', 403);
        const { runId } = await context.params;
        const run = await client.getRun(runId);
        if (!run.defaultDatasetId) return fail('That run has no default dataset.', 404);
        const { items, truncated } = await client.getAllDatasetItems(run.defaultDatasetId, 5000);
        if (!items.length) {
            return new Response('No rows were produced by this run.\n', {
                status: 200,
                headers: { 'Content-Type': 'text/csv; charset=utf-8' },
            });
        }
        const headers = [...new Set(items.flatMap((item) => Object.keys(item as Record<string, unknown>)))];
        const lines = [
            headers.join(','),
            ...items.map((item) => {
                const row = item as Record<string, unknown>;
                return headers.map((header) => flatten(row[header])).join(',');
            }),
        ];
        if (truncated) lines.push('# export truncated at 5000 rows');
        return new Response(lines.join('\n'), {
            status: 200,
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="kalshi-run-${runId}.csv"`,
            },
        });
    } catch (error) {
        return errorResponse(error);
    }
}
