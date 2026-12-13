'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface Envelope<T> {
    ok: boolean;
    data?: T;
    error?: { message: string; details?: unknown };
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, {
        ...init,
        headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers ?? {}) },
        cache: 'no-store',
    });
    const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
    if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error?.message ?? `Request failed with HTTP ${response.status}`);
    }
    return payload.data as T;
}

export function apiSend<T>(url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
    return apiFetch<T>(url, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

interface UseApiOptions {
    /** Poll interval in ms. 0 disables polling. */
    refreshMs?: number;
    enabled?: boolean;
}

export function useApi<T>(url: string | null, options: UseApiOptions = {}) {
    const { refreshMs = 0, enabled = true } = options;
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(Boolean(url && enabled));
    const active = useRef(true);

    const load = useCallback(
        async (silent = false) => {
            if (!url || !enabled) return;
            if (!silent) setLoading(true);
            try {
                const result = await apiFetch<T>(url);
                if (!active.current) return;
                setData(result);
                setError(null);
            } catch (caught) {
                if (!active.current) return;
                setError(caught instanceof Error ? caught.message : 'Request failed');
            } finally {
                if (active.current) setLoading(false);
            }
        },
        [url, enabled],
    );

    useEffect(() => {
        active.current = true;
        void load();
        return () => {
            active.current = false;
        };
    }, [load]);

    useEffect(() => {
        if (!refreshMs || !url || !enabled) return;
        const timer = setInterval(() => void load(true), refreshMs);
        return () => clearInterval(timer);
    }, [refreshMs, load, url, enabled]);

    return { data, error, loading, refresh: () => load(true), setData } as const;
}

export function useDebounced<T>(value: T, delay = 300): T {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}

export function download(url: string) {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.rel = 'noopener';
    anchor.click();
}
