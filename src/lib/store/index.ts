import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Durable storage for watchlists, monitors and the last imported snapshot.
 *
 * Three backends, picked by environment:
 * - Upstash Redis REST (production on Vercel): UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 * - JSON files under DATA_DIR (default .data), for local development
 * - In-process memory, only when the filesystem is read-only, and the UI says so
 *
 * The app never uses browser storage for anything that must survive a reload.
 */

export interface DurableStore {
    readonly kind: 'upstash' | 'file' | 'memory';
    read<T>(key: string): Promise<T | null>;
    write<T>(key: string, value: T): Promise<void>;
    remove(key: string): Promise<void>;
    describe(): string;
}

const KEY_PATTERN = /^[a-zA-Z0-9:_-]{1,120}$/;

function assertKey(key: string) {
    if (!KEY_PATTERN.test(key)) throw new Error(`Unsafe storage key: ${key}`);
}

class MemoryStore implements DurableStore {
    readonly kind = 'memory' as const;
    private data = new Map<string, string>();
    async read<T>(key: string): Promise<T | null> {
        const raw = this.data.get(key);
        return raw === undefined ? null : (JSON.parse(raw) as T);
    }
    async write<T>(key: string, value: T): Promise<void> {
        this.data.set(key, JSON.stringify(value));
    }
    async remove(key: string): Promise<void> {
        this.data.delete(key);
    }
    describe(): string {
        return 'in-process memory (not durable, lost on restart)';
    }
}

class FileStore implements DurableStore {
    readonly kind = 'file' as const;
    private queue: Promise<unknown> = Promise.resolve();
    constructor(private readonly directory: string) {}

    private file(key: string): string {
        assertKey(key);
        return path.join(this.directory, `${key.replaceAll(':', '__')}.json`);
    }

    async read<T>(key: string): Promise<T | null> {
        try {
            const raw = await readFile(this.file(key), 'utf8');
            return JSON.parse(raw) as T;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
            throw error;
        }
    }

    /** Writes are serialized and atomic (temp file then rename) so two saves cannot interleave. */
    async write<T>(key: string, value: T): Promise<void> {
        const task = this.queue.then(async () => {
            await mkdir(this.directory, { recursive: true });
            const target = this.file(key);
            const temporary = `${target}.tmp`;
            await writeFile(temporary, JSON.stringify(value, null, 2), 'utf8');
            await rename(temporary, target);
        });
        this.queue = task.catch(() => undefined);
        await task;
    }

    async remove(key: string): Promise<void> {
        const task = this.queue.then(async () => {
            const { rm } = await import('node:fs/promises');
            await rm(this.file(key), { force: true });
        });
        this.queue = task.catch(() => undefined);
        await task;
    }

    describe(): string {
        return `JSON files in ${this.directory}`;
    }
}

class UpstashStore implements DurableStore {
    readonly kind = 'upstash' as const;
    constructor(
        private readonly url: string,
        private readonly token: string,
    ) {}

    private async command<T>(command: unknown[]): Promise<T> {
        const response = await fetch(this.url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(command),
            signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`Upstash request failed with HTTP ${response.status}`);
        const payload = (await response.json()) as { result?: T; error?: string };
        if (payload.error) throw new Error(`Upstash error: ${payload.error}`);
        return payload.result as T;
    }

    async read<T>(key: string): Promise<T | null> {
        assertKey(key);
        const raw = await this.command<string | null>(['GET', key]);
        return raw === null || raw === undefined ? null : (JSON.parse(raw) as T);
    }

    async write<T>(key: string, value: T): Promise<void> {
        assertKey(key);
        await this.command(['SET', key, JSON.stringify(value)]);
    }

    async remove(key: string): Promise<void> {
        assertKey(key);
        await this.command(['DEL', key]);
    }

    describe(): string {
        return 'Upstash Redis (durable)';
    }
}

let instance: DurableStore | null = null;

/**
 * Two sets of names reach the same Upstash REST API:
 * - UPSTASH_REDIS_REST_URL / _TOKEN, when the database was created by hand.
 * - KV_REST_API_URL / KV_REST_API_TOKEN, which is what the Upstash integration
 *   on the Vercel Marketplace injects. Same endpoint, same protocol.
 * Either pair is enough; the UPSTASH_* names win when both exist.
 */
export function resolveRedis(): { url: string; token: string } | null {
    const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
    return url && token ? { url, token } : null;
}

export function getStore(): DurableStore {
    if (instance) return instance;
    const redis = resolveRedis();
    if (redis) {
        instance = new UpstashStore(redis.url, redis.token);
        return instance;
    }
    if (process.env.VERCEL) {
        // Vercel's filesystem is read-only and ephemeral: memory keeps the UI working,
        // and the status endpoint tells the operator to configure Upstash.
        instance = new MemoryStore();
        return instance;
    }
    instance = new FileStore(process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), '.data'));
    return instance;
}

/** Test seam: lets a unit test swap the backend without touching the environment. */
export function setStoreForTests(store: DurableStore | null) {
    instance = store;
}

export const STORE_KEYS = {
    watchlists: 'watchlists',
    monitors: 'monitors',
    alerts: 'alerts',
    snapshot: 'snapshot:last',
    previousSnapshot: 'snapshot:previous',
    runCache: 'runs:recent',
} as const;

export { MemoryStore, FileStore, UpstashStore };
