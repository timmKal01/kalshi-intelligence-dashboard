import type { Watchlist } from '@/types';
import { getStore, STORE_KEYS } from '@/lib/store';

const MAX_WATCHLISTS = 50;
const MAX_TICKERS = 500;

export async function listWatchlists(): Promise<Watchlist[]> {
    const stored = await getStore().read<Watchlist[]>(STORE_KEYS.watchlists);
    return Array.isArray(stored) ? stored : [];
}

async function save(watchlists: Watchlist[]) {
    await getStore().write(STORE_KEYS.watchlists, watchlists.slice(0, MAX_WATCHLISTS));
}

export async function createWatchlist(name: string, tickers: string[] = []): Promise<Watchlist> {
    const existing = await listWatchlists();
    if (existing.length >= MAX_WATCHLISTS) throw new Error(`Watchlists are capped at ${MAX_WATCHLISTS}.`);
    const now = new Date().toISOString();
    const watchlist: Watchlist = {
        id: crypto.randomUUID(),
        name: name.trim().slice(0, 80),
        tickers: [...new Set(tickers.map((ticker) => ticker.trim()).filter(Boolean))].slice(0, MAX_TICKERS),
        createdAt: now,
        updatedAt: now,
    };
    await save([watchlist, ...existing]);
    return watchlist;
}

export async function updateWatchlist(
    id: string,
    patch: { name?: string; tickers?: string[]; add?: string; remove?: string },
): Promise<Watchlist | null> {
    const watchlists = await listWatchlists();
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
    await save(watchlists);
    return updated;
}

export async function deleteWatchlist(id: string): Promise<boolean> {
    const watchlists = await listWatchlists();
    const next = watchlists.filter((watchlist) => watchlist.id !== id);
    if (next.length === watchlists.length) return false;
    await save(next);
    return true;
}

export async function watchlistTickers(): Promise<{ tickers: string[]; watchlists: number }> {
    const watchlists = await listWatchlists();
    const tickers = [...new Set(watchlists.flatMap((watchlist) => watchlist.tickers))];
    return { tickers, watchlists: watchlists.length };
}
