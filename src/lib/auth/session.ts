import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { getStore } from '@/lib/store';
import { findUserById, type User } from '@/lib/auth/users';

/**
 * Sessions: a random 32 byte token in an HttpOnly cookie, and only its SHA 256
 * hash in the store. A stolen database therefore cannot be replayed as a login.
 */

export const SESSION_COOKIE = 'kid_session';
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const RENEW_BELOW_MS = 20 * 24 * 60 * 60 * 1000;

export interface SessionRecord {
    userId: string;
    createdAt: string;
    expiresAt: string;
    lastSeenAt: string;
    userAgent: string | null;
}

export interface SessionCookie {
    name: string;
    value: string;
    options: {
        httpOnly: true;
        sameSite: 'lax';
        secure: boolean;
        path: '/';
        maxAge: number;
    };
}

export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
    return randomBytes(32).toString('base64url');
}

export function cookieFor(token: string): SessionCookie {
    return {
        name: SESSION_COOKIE,
        value: token,
        options: {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: Math.floor(SESSION_MS / 1000),
        },
    };
}

export function clearedCookie(): SessionCookie {
    return { ...cookieFor(''), options: { ...cookieFor('').options, maxAge: 0 } };
}

export async function createSession(userId: string, userAgent: string | null): Promise<SessionCookie> {
    const token = newToken();
    const now = Date.now();
    const record: SessionRecord = {
        userId,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + SESSION_MS).toISOString(),
        lastSeenAt: new Date(now).toISOString(),
        userAgent: userAgent ? userAgent.slice(0, 200) : null,
    };
    await getStore().write(`session:${hashToken(token)}`, record);
    return cookieFor(token);
}

export function sessionExpired(record: SessionRecord, now = Date.now()): boolean {
    const expires = Date.parse(record.expiresAt);
    return !Number.isFinite(expires) || expires <= now;
}

/** Reads a session record and the user it belongs to. Expired sessions are removed. */
export async function readSession(token: string): Promise<{ user: User; record: SessionRecord } | null> {
    if (!token) return null;
    const key = `session:${hashToken(token)}`;
    const record = await getStore().read<SessionRecord>(key).catch(() => null);
    if (!record) return null;
    if (sessionExpired(record)) {
        await getStore().remove(key).catch(() => undefined);
        return null;
    }
    const user = await findUserById(record.userId).catch(() => null);
    if (!user || user.disabled) return null;

    const remaining = Date.parse(record.expiresAt) - Date.now();
    if (remaining < RENEW_BELOW_MS) {
        const renewed: SessionRecord = { ...record, expiresAt: new Date(Date.now() + SESSION_MS).toISOString() };
        await getStore().write(key, renewed).catch(() => undefined);
        return { user, record: renewed };
    }
    return { user, record };
}

export async function destroySession(token: string): Promise<void> {
    if (!token) return;
    await getStore().remove(`session:${hashToken(token)}`).catch(() => undefined);
}

export async function sessionTokenFromCookies(): Promise<string | null> {
    const jar = await cookies();
    return jar.get(SESSION_COOKIE)?.value ?? null;
}
