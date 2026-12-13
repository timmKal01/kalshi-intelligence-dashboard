import { NextResponse } from 'next/server';

export function ok<T>(data: T, init?: ResponseInit) {
    return NextResponse.json({ ok: true, data }, { status: 200, ...init });
}

export function fail(message: string, status = 400, details?: unknown) {
    return NextResponse.json({ ok: false, error: { message, details } }, { status });
}

export function methodNotAllowed(allowed: string[]) {
    return NextResponse.json(
        { ok: false, error: { message: `Method not allowed. Use ${allowed.join(', ')}.` } },
        { status: 405, headers: { Allow: allowed.join(', ') } },
    );
}

export function clientIp(request: Request): string {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0].trim();
    return request.headers.get('x-real-ip') ?? 'local';
}

interface Bucket {
    hits: number[];
}

const buckets = new Map<string, Bucket>();

/** Sliding window limiter. In-process only: on Vercel each instance keeps its own window. */
export function rateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfter: number } {
    const now = Date.now();
    const bucket = buckets.get(key) ?? { hits: [] };
    bucket.hits = bucket.hits.filter((time) => now - time < windowMs);
    if (bucket.hits.length >= limit) {
        const retryAfter = Math.ceil((windowMs - (now - bucket.hits[0])) / 1000);
        buckets.set(key, bucket);
        return { allowed: false, retryAfter: Math.max(1, retryAfter) };
    }
    bucket.hits.push(now);
    buckets.set(key, bucket);
    if (buckets.size > 5000) {
        for (const [bucketKey, value] of buckets) {
            if (!value.hits.length) buckets.delete(bucketKey);
        }
    }
    return { allowed: true, retryAfter: 0 };
}

/**
 * Starting an Actor run costs money, so it is the one write that can require a
 * shared secret. Without RUN_API_SECRET the route is open but rate limited.
 */
export function checkRunPermission(request: Request): { allowed: boolean; response?: NextResponse } {
    const secret = process.env.RUN_API_SECRET;
    if (secret) {
        const provided = request.headers.get('x-run-secret') ?? '';
        if (provided !== secret) {
            return { allowed: false, response: fail('A valid x-run-secret header is required to start runs.', 401) };
        }
    }
    const limit = rateLimit(`run:${clientIp(request)}`, 6, 10 * 60_000);
    if (!limit.allowed) {
        return {
            allowed: false,
            response: NextResponse.json(
                { ok: false, error: { message: `Too many run requests. Try again in ${limit.retryAfter}s.` } },
                { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
            ),
        };
    }
    return { allowed: true };
}

export function writeLimit(request: Request, key: string, limit = 60, windowMs = 60_000) {
    const result = rateLimit(`${key}:${clientIp(request)}`, limit, windowMs);
    if (result.allowed) return null;
    return NextResponse.json(
        { ok: false, error: { message: `Too many requests. Try again in ${result.retryAfter}s.` } },
        { status: 429, headers: { 'Retry-After': String(result.retryAfter) } },
    );
}

/** Maps a thrown error to an HTTP response without leaking tokens or stack traces. */
export function errorResponse(error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected error';
    const status = typeof (error as { status?: number })?.status === 'number' ? (error as { status: number }).status : 500;
    const safe = message.replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer [redacted]');
    return fail(safe, status >= 400 && status < 600 ? status : 500);
}
