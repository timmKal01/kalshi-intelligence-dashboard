import { loadSnapshot } from '@/lib/data/snapshot-service';
import { createWatchlist, listWatchlists } from '@/lib/data/watchlists';
import { impliedProbability } from '@/lib/kalshi/metrics';
import { formatZodError, watchlistBodySchema } from '@/lib/validation';
import { requireUser } from '@/lib/auth/guard';
import { limitsFor } from '@/lib/auth/entitlement';
import { ok, fail, errorResponse, writeLimit } from '@/lib/api/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface WatchlistStats {
    markets: number;
    missing: number;
    averageProbability: number | null;
    volume24h: number;
    bestProbabilityTicker: string | null;
}

export async function GET() {
    try {
        const user = await requireUser();
        const [watchlists, snapshot] = await Promise.all([listWatchlists(user.id), loadSnapshot()]);
        const byTicker = new Map(snapshot.markets.map((market) => [market.marketTicker, market]));
        const stats: Record<string, WatchlistStats> = {};
        const memberTickers = new Set(watchlists.flatMap((watchlist) => watchlist.tickers));

        // A compact copy of every watched market, so the page never has to refetch per ticker.
        const members: Record<
            string,
            {
                title: string | null;
                category: string | null;
                status: string | null;
                impliedProbability: number | null;
                spread: number | null;
                volume24h: number | null;
                closeTime: string | null;
            }
        > = {};
        for (const ticker of memberTickers) {
            const market = byTicker.get(ticker);
            if (!market) continue;
            members[ticker] = {
                title: market.title,
                category: market.category,
                status: market.status,
                impliedProbability: impliedProbability(market),
                spread: market.spread,
                volume24h: market.volume24h,
                closeTime: market.closeTime,
            };
        }

        for (const watchlist of watchlists) {
            const found = watchlist.tickers.map((ticker) => byTicker.get(ticker)).filter((market) => market !== undefined);
            const probabilities = found
                .map((market) => ({ ticker: market.marketTicker, value: impliedProbability(market) }))
                .filter((entry): entry is { ticker: string; value: number } => entry.value !== null);
            const best = [...probabilities].sort((a, b) => b.value - a.value)[0] ?? null;
            stats[watchlist.id] = {
                markets: found.length,
                missing: watchlist.tickers.length - found.length,
                averageProbability: probabilities.length
                    ? Number((probabilities.reduce((sum, entry) => sum + entry.value, 0) / probabilities.length).toFixed(2))
                    : null,
                volume24h: Number(found.reduce((sum, market) => sum + (market.volume24h ?? 0), 0).toFixed(2)),
                bestProbabilityTicker: best?.ticker ?? null,
            };
        }
        return ok({
            watchlists,
            stats,
            members,
            limit: limitsFor(user).watchlists,
            provenance: snapshot.provenance,
            warnings: snapshot.warnings,
        });
    } catch (error) {
        return errorResponse(error);
    }
}

export async function POST(request: Request) {
    const limited = writeLimit(request, 'watchlists:write', 30, 60_000);
    if (limited) return limited;
    try {
        const user = await requireUser();
        const body = await request.json().catch(() => null);
        const parsed = watchlistBodySchema.safeParse(body);
        if (!parsed.success) return fail(formatZodError(parsed.error), 422);
        const watchlist = await createWatchlist(user.id, parsed.data.name, parsed.data.tickers, limitsFor(user).watchlists);
        return ok(watchlist, { status: 201 });
    } catch (error) {
        return errorResponse(error);
    }
}
