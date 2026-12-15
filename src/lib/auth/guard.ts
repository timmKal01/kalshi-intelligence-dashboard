import { redirect } from 'next/navigation';
import { readSession, sessionTokenFromCookies } from '@/lib/auth/session';
import { isAdmin, type User } from '@/lib/auth/users';

/** An error a route can throw and let errorResponse turn into JSON. */
export class HttpError extends Error {
    readonly status: number;
    constructor(message: string, status = 400) {
        super(message);
        this.status = status;
    }
}

export async function currentUser(): Promise<User | null> {
    const token = await sessionTokenFromCookies();
    if (!token) return null;
    const found = await readSession(token).catch(() => null);
    return found?.user ?? null;
}

/** For route handlers: throws 401 instead of redirecting. */
export async function requireUser(): Promise<User> {
    const user = await currentUser();
    if (!user) throw new HttpError('Sign in to continue.', 401);
    return user;
}

export async function requireAdmin(): Promise<User> {
    const user = await requireUser();
    if (!isAdmin(user)) throw new HttpError('Only the owner can manage accounts.', 403);
    return user;
}

/** For server components: sends an anonymous visitor to sign in, then back. */
export async function requirePageUser(nextPath: string): Promise<User> {
    const user = await currentUser();
    if (!user) redirect(`/sign-in?next=${encodeURIComponent(nextPath)}`);
    return user;
}
