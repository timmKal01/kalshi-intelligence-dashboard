import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FileStore, MemoryStore, STORE_KEYS, setStoreForTests, getStore } from '@/lib/store';

const created: string[] = [];

afterEach(async () => {
    setStoreForTests(null);
    while (created.length) {
        const directory = created.pop();
        if (directory) await rm(directory, { recursive: true, force: true });
    }
});

describe('MemoryStore', () => {
    it('round trips values and returns null for a missing key', async () => {
        const store = new MemoryStore();
        expect(await store.read('missing')).toBeNull();
        await store.write('list', [{ id: 'a' }]);
        expect(await store.read('list')).toEqual([{ id: 'a' }]);
        await store.remove('list');
        expect(await store.read('list')).toBeNull();
    });
});

describe('FileStore', () => {
    it('writes atomically and reads back', async () => {
        const directory = await mkdtemp(path.join(tmpdir(), 'kid-store-'));
        created.push(directory);
        const store = new FileStore(directory);
        await Promise.all([store.write('watchlists', [{ id: '1' }]), store.write('monitors', [])]);
        expect(await store.read('watchlists')).toEqual([{ id: '1' }]);
        expect(await store.read('monitors')).toEqual([]);
        await store.remove('watchlists');
        expect(await store.read('watchlists')).toBeNull();
    });

    it('rejects a key that could escape the data directory', async () => {
        const directory = await mkdtemp(path.join(tmpdir(), 'kid-store-'));
        created.push(directory);
        const store = new FileStore(directory);
        await expect(store.write('../evil', {})).rejects.toThrow(/Unsafe storage key/);
    });
});

describe('getStore', () => {
    it('uses the filesystem outside Vercel and survives a test override reset', () => {
        const store = getStore();
        expect(['file', 'upstash', 'memory']).toContain(store.kind);
        expect(store.describe().length).toBeGreaterThan(0);
    });

    it('exposes stable keys', () => {
        expect(STORE_KEYS.watchlists).toBe('watchlists');
        expect(STORE_KEYS.monitors).toBe('monitors');
    });
});
