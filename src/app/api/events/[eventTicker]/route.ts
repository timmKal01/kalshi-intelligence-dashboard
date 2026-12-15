import { loadSnapshot } from '@/lib/data/snapshot-service';
import { summariseEvents } from '@/lib/data/events';
import { sortMarkets } from '@/lib/kalshi/query';
import { requireUser } from '@/lib/auth/guard';
import { ok, fail, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ eventTicker: string }> }) {
    try {
        await requireUser();
        const { eventTicker } = await context.params;
        const snapshot = await loadSnapshot();
        const markets = snapshot.markets.filter((market) => market.eventTicker === eventTicker);
        if (!markets.length) return fail(`No markets for event ${eventTicker} in the current snapshot.`, 404);
        const summary = summariseEvents(markets).find((event) => event.eventTicker === eventTicker) ?? null;
        return ok({
            summary,
            markets: sortMarkets(markets, 'volume24h', 'desc'),
            provenance: snapshot.provenance,
            warnings: snapshot.warnings,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
