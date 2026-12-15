import type { Watchlist } from '@/types';
import { getStore } from '@/lib/store';

/**
 * Watchlists are per account. The key carries the user id, so one user's list
 * can never be read or changed by another, even if an id is guessed.
 */

const MAX_WATCHLISTS = 50;
const MAX_TICKERS = 500;

function key(userId: string): string {
    if (!/^[a-zA-Z0-9-]{8,64}$/.test(userId)) throw new Error('Invalid account id.');
    return `watchlists:${userId}`;
}

export async function listWatchlists(userId: string): Promise<Watchlist[]> {
    const stored = await getStore().read<Watchlist[]>(key(userId));
    return Array.isArray(stored) ? stored : [];
}

async function save(userId: string, watchlists: Watchlist[], limit = MAX_WATCHLISTS) {
    await getStore().write(key(userId), watchlists.slice(0, Math.min(limit, MAX_WATCHLISTS)));
}

export async function createWatchlist(
    userId: string,
    name: string,
    tickers: string[] = [],
    limit = MAX_WATCHLISTS,
): Promise<Watchlist> {
    const existing = await listWatchlists(userId);
    if (existing.length >= Math.min(limit, MAX_WATCHLISTS)) {
        throw Object.assign(new Error(`Your plan allows ${Math.min(limit, MAX_WATCHLISTS)} watchlists.`), { status: 403 });
    }
    const now = new Date().toISOString();
    const watchlist: Watchlist = {
        id: crypto.randomUUID(),
        name: name.trim().slice(0, 80),
        tickers: [...new Set(tickers.map((ticker) => ticker.trim()).filter(Boolean))].slice(0, MAX_TICKERS),
        createdAt: now,
        updatedAt: now,
    };
    await save(userId, [watchlist, ...existing], limit);
    return watchlist;
}

export async function updateWatchlist(
    userId: string,
    id: string,
    patch: { name?: string; tickers?: string[]; add?: string; remove?: string },
    limit = MAX_WATCHLISTS,
): Promise<Watchlist | null> {
    const watchlists = await listWatchlists(userId);
    const index = watchlists.findIndex((watchlist) => watchlist.id === id);
    if (index === -1) return null;
    const current = watchlists[index];
    let tickers = patch.tickers
        ? [...new Set(patch.tickers.map((ticker) => ticker.trim()).filter(Boolean))]
        : [...current.tickers];
    if (patch.add) tickers = [...new Set([...tickers, patch.add.trim()])];
    if (patch.remove) tickers = tickers.filter((ticker) => ticker !== patch.remove?.trim());
    const updated: Watchlist = {
        ...current,
        name: patch.name?.trim().slice(0, 80) ?? current.name,
        tickers: tickers.slice(0, MAX_TICKERS),
        updatedAt: new Date().toISOString(),
    };
    watchlists[index] = updated;
    await save(userId, watchlists, limit);
    return updated;
}

export async function deleteWatchlist(userId: string, id: string): Promise<boolean> {
    const watchlists = await listWatchlists(userId);
    const next = watchlists.filter((watchlist) => watchlist.id !== id);
    if (next.length === watchlists.length) return false;
    await save(userId, next);
    return true;
}

export async function watchlistTickers(userId: string): Promise<{ tickers: string[]; watchlists: number }> {
    const watchlists = await listWatchlists(userId);
    const tickers = [...new Set(watchlists.flatMap((watchlist) => watchlist.tickers))];
    return { tickers, watchlists: watchlists.length };
}
