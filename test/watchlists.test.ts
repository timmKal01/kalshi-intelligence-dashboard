import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore, setStoreForTests } from '@/lib/store';
import { createWatchlist, deleteWatchlist, listWatchlists, updateWatchlist, watchlistTickers } from '@/lib/data/watchlists';

const USER = 'user-11111111-1111-1111-1111-111111111111';
const OTHER = 'user-22222222-2222-2222-2222-222222222222';

beforeEach(() => {
    setStoreForTests(new MemoryStore());
});

afterEach(() => {
    setStoreForTests(null);
});

describe('watchlist store', () => {
    it('creates, updates and deletes a watchlist for one account', async () => {
        const list = await createWatchlist(USER, 'Fed', ['KXFED-1']);
        expect(list.tickers).toEqual(['KXFED-1']);
        expect((await listWatchlists(USER)).length).toBe(1);

        const renamed = await updateWatchlist(USER, list.id, { name: 'Fed watch', add: 'KXFED-2' });
        expect(renamed?.name).toBe('Fed watch');
        expect(renamed?.tickers).toEqual(['KXFED-1', 'KXFED-2']);

        const removed = await updateWatchlist(USER, list.id, { remove: 'KXFED-1' });
        expect(removed?.tickers).toEqual(['KXFED-2']);
        expect(await watchlistTickers(USER)).toEqual({ tickers: ['KXFED-2'], watchlists: 1 });

        expect(await deleteWatchlist(USER, list.id)).toBe(true);
        expect(await listWatchlists(USER)).toHaveLength(0);
    });

    it('keeps one account’s lists invisible to another', async () => {
        const mine = await createWatchlist(USER, 'Mine', ['KXA-1']);
        expect(await listWatchlists(OTHER)).toHaveLength(0);
        expect(await updateWatchlist(OTHER, mine.id, { name: 'Stolen' })).toBeNull();
        expect(await deleteWatchlist(OTHER, mine.id)).toBe(false);
        expect((await listWatchlists(USER))[0].name).toBe('Mine');
    });

    it('enforces the plan limit and rejects an invalid account id', async () => {
        await createWatchlist(USER, 'One', [], 2);
        await createWatchlist(USER, 'Two', [], 2);
        await expect(createWatchlist(USER, 'Three', [], 2)).rejects.toMatchObject({ status: 403 });
        await expect(createWatchlist('../evil', 'Bad', [])).rejects.toThrow(/Invalid account id/);
    });
});
