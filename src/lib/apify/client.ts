import type { ActorRun, MarketInput } from '@/types';

export class ApifyError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly body?: unknown,
    ) {
        super(message);
        this.name = 'ApifyError';
    }
}

export interface ApifyConfig {
    token: string;
    actorId: string;
    baseUrl: string;
    timeoutMs: number;
}

const DEFAULT_BASE = 'https://api.apify.com/v2';

/** Reads configuration fresh each time so tests can change the environment. */
export function readApifyConfig(): ApifyConfig | null {
    const token = process.env.APIFY_TOKEN?.trim();
    const actorId = process.env.APIFY_ACTOR_ID?.trim();
    if (!token || !actorId) return null;
    return {
        token,
        actorId,
        baseUrl: process.env.APIFY_BASE_URL?.trim() || DEFAULT_BASE,
        timeoutMs: Number(process.env.APIFY_TIMEOUT_MS ?? 30_000),
    };
}

export function isConfigured(): boolean {
    return readApifyConfig() !== null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class ApifyClient {
    constructor(private readonly config: ApifyConfig) {}

    private async request<T>(path: string, init: RequestInit = {}, attempt = 1): Promise<T> {
        const url = `${this.config.baseUrl}${path}`;
        let response: Response;
        try {
            response = await fetch(url, {
                ...init,
                headers: {
                    Authorization: `Bearer ${this.config.token}`,
                    'Content-Type': 'application/json',
                    ...(init.headers ?? {}),
                },
                signal: AbortSignal.timeout(this.config.timeoutMs),
                cache: 'no-store',
            });
        } catch (error) {
            if (attempt < 3) {
                await sleep(attempt * 500);
                return this.request<T>(path, init, attempt + 1);
            }
            const reason = error instanceof Error ? error.message : 'network error';
            throw new ApifyError(`Apify request failed: ${reason}`, 0);
        }

        if (response.status === 429 || response.status >= 500) {
            if (attempt < 3) {
                const retryAfter = Number(response.headers.get('retry-after'));
                await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : attempt * 800);
                return this.request<T>(path, init, attempt + 1);
            }
        }

        const text = await response.text();
        let payload: unknown = null;
        if (text) {
            try {
                payload = JSON.parse(text);
            } catch {
                payload = text;
            }
        }

        if (!response.ok) {
            const message =
                (payload as { error?: { message?: string } } | null)?.error?.message ??
                `Apify request failed with HTTP ${response.status}`;
            throw new ApifyError(message, response.status, payload);
        }
        return payload as T;
    }

    async getActor() {
        const payload = await this.request<{ data: Record<string, unknown> }>(`/acts/${encodeURIComponent(this.config.actorId)}`);
        return payload.data;
    }

    async listRuns(options: { limit?: number; status?: string; desc?: boolean } = {}): Promise<ActorRun[]> {
        const params = new URLSearchParams({ limit: String(Math.min(options.limit ?? 10, 100)), desc: String(options.desc ?? true) });
        if (options.status) params.set('status', options.status);
        const payload = await this.request<{ data: { items: ActorRun[] } }>(
            `/acts/${encodeURIComponent(this.config.actorId)}/runs?${params.toString()}`,
        );
        return (payload.data?.items ?? []).map(mapRun);
    }

    async getRun(runId: string): Promise<ActorRun> {
        const payload = await this.request<{ data: ActorRun }>(`/actor-runs/${encodeURIComponent(runId)}`);
        return mapRun(payload.data);
    }

    async startRun(input: MarketInput, options: { memoryMbytes?: number } = {}): Promise<ActorRun> {
        const params = new URLSearchParams();
        if (options.memoryMbytes) params.set('memory', String(options.memoryMbytes));
        const suffix = params.size ? `?${params.toString()}` : '';
        const payload = await this.request<{ data: ActorRun }>(`/acts/${encodeURIComponent(this.config.actorId)}/runs${suffix}`, {
            method: 'POST',
            body: JSON.stringify(input),
        });
        return mapRun(payload.data);
    }

    async getDataset(datasetId: string): Promise<{ id: string; itemCount: number }> {
        const payload = await this.request<{ data: { id: string; itemCount: number } }>(`/datasets/${encodeURIComponent(datasetId)}`);
        return payload.data;
    }

    /** One page of dataset rows. `format=json` returns the rows as an array. */
    async listDatasetItems(datasetId: string, options: { limit?: number; offset?: number } = {}): Promise<unknown[]> {
        const params = new URLSearchParams({
            format: 'json',
            clean: 'true',
            limit: String(Math.min(options.limit ?? 1000, 1000)),
            offset: String(options.offset ?? 0),
        });
        const payload = await this.request<unknown>(`/datasets/${encodeURIComponent(datasetId)}/items?${params.toString()}`);
        if (Array.isArray(payload)) return payload;
        const maybe = payload as { items?: unknown[] } | null;
        return Array.isArray(maybe?.items) ? maybe.items : [];
    }

    /** Pages through the dataset up to `max`, so a 10,000 row run cannot exhaust memory. */
    async getAllDatasetItems(datasetId: string, max = 5_000): Promise<{ items: unknown[]; truncated: boolean }> {
        const items: unknown[] = [];
        let offset = 0;
        const pageSize = 1000;
        while (items.length < max) {
            const page = await this.listDatasetItems(datasetId, { limit: Math.min(pageSize, max - items.length), offset });
            items.push(...page);
            if (page.length < pageSize) return { items, truncated: false };
            offset += page.length;
        }
        return { items, truncated: true };
    }

    async listStores(): Promise<Array<{ id: string; name: string | null }>> {
        const payload = await this.request<{ data: { items: Array<{ id: string; name: string | null }> } }>(
            '/key-value-stores?limit=1000&unnamed=false',
        );
        return payload.data?.items ?? [];
    }

    /** Snapshot history the Actor keeps per market, key `HISTORY-<ticker>` in its named store. */
    async getMarketHistory(ticker: string): Promise<unknown[] | null> {
        const storeName = process.env.APIFY_HISTORY_STORE ?? 'kalshi-market-intelligence-history';
        const stores = await this.listStores();
        const store = stores.find((candidate) => candidate.name === storeName);
        if (!store) return null;
        const key = `HISTORY-${ticker.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`;
        try {
            const payload = await this.request<{ data?: unknown[] } | unknown[]>(
                `/key-value-stores/${encodeURIComponent(store.id)}/records/${encodeURIComponent(key)}?format=json`,
            );
            if (Array.isArray(payload)) return payload;
            const data = (payload as { data?: unknown[] })?.data;
            return Array.isArray(data) ? data : null;
        } catch (error) {
            if (error instanceof ApifyError && error.status === 404) return null;
            throw error;
        }
    }
}

export function mapRun(raw: unknown): ActorRun {
    const run = (raw ?? {}) as Record<string, unknown>;
    const stats = (run.stats ?? {}) as Record<string, unknown>;
    return {
        id: String(run.id ?? ''),
        actId: String(run.actId ?? ''),
        status: String(run.status ?? 'UNKNOWN'),
        startedAt: (run.startedAt as string) ?? null,
        finishedAt: (run.finishedAt as string) ?? null,
        defaultDatasetId: (run.defaultDatasetId as string) ?? null,
        defaultKeyValueStoreId: (run.defaultKeyValueStoreId as string) ?? null,
        buildNumber: run.buildNumber === undefined ? null : String(run.buildNumber),
        stats: {
            durationMillis: typeof stats.durationMillis === 'number' ? stats.durationMillis : undefined,
            itemCount: typeof stats.itemCount === 'number' ? stats.itemCount : undefined,
        },
        usageTotalUsd: typeof run.usageTotalUsd === 'number' ? run.usageTotalUsd : null,
        errorMessage: (run.errorMessage as string) ?? null,
    };
}

export function clientFromEnv(): ApifyClient | null {
    const config = readApifyConfig();
    return config ? new ApifyClient(config) : null;
}
