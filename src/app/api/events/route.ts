import { loadSnapshot } from '@/lib/data/snapshot-service';
import { summariseEvents } from '@/lib/data/events';
import { paginate } from '@/lib/kalshi/query';
import { requireUser } from '@/lib/auth/guard';
import { ok, errorResponse } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
    try {
        await requireUser();
        const url = new URL(request.url);
        const query = (url.searchParams.get('q') ?? '').toLowerCase().trim();
        const category = (url.searchParams.get('category') ?? '').toLowerCase().trim();
        const page = Number(url.searchParams.get('page') ?? 1) || 1;
        const pageSize = Number(url.searchParams.get('pageSize') ?? 25) || 25;

        const snapshot = await loadSnapshot();
        let events = summariseEvents(snapshot.markets);
        if (query) {
            events = events.filter(
                (event) =>
                    event.eventTicker.toLowerCase().includes(query) ||
                    (event.topMarket?.title ?? '').toLowerCase().includes(query) ||
                    (event.seriesTicker ?? '').toLowerCase().includes(query),
            );
        }
        if (category) events = events.filter((event) => (event.category ?? '').toLowerCase() === category);

        const categories = [...new Set(snapshot.markets.map((market) => market.category).filter(Boolean))].sort();
        return ok({
            ...paginate(events, page, pageSize),
            categories,
            provenance: snapshot.provenance,
            warnings: [
                ...snapshot.warnings,
                'Event groups are derived from market rows. The Actor returns market rows, so an event title as Kalshi shows it on the website is not part of this data.',
            ],
        });
    } catch (error) {
        return errorResponse(error);
    }
}
