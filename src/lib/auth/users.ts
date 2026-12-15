import { createHash } from 'node:crypto';
import { getStore } from '@/lib/store';

/**
 * Accounts live in the same durable store as watchlists: Upstash on Vercel,
 * JSON files locally. The email index and the listing index are separate keys
 * so a lookup by email is one read, and the admin page does not read every
 * password hash.
 */

export type Plan = 'free' | 'pro';
export type PlanSource = 'signup' | 'manual' | 'polar';

export interface User {
    id: string;
    email: string;
    name: string | null;
    passwordHash: string;
    plan: Plan;
    planSource: PlanSource;
    /** Set by Polar. A paid plan ends here; null on a manual grant that never expires. */
    currentPeriodEnd: string | null;
    polarCustomerId: string | null;
    polarSubscriptionId: string | null;
    role: 'owner' | 'member';
    disabled: boolean;
    createdAt: string;
    lastLoginAt: string | null;
}

/** Everything a page or an API response may see. Never the hash. */
export interface PublicUser {
    id: string;
    email: string;
    name: string | null;
    plan: Plan;
    planSource: PlanSource;
    currentPeriodEnd: string | null;
    role: 'owner' | 'member';
    createdAt: string;
    lastLoginAt: string | null;
}

interface UserSummary {
    id: string;
    email: string;
    name: string | null;
    plan: Plan;
    planSource: PlanSource;
    currentPeriodEnd: string | null;
    role: 'owner' | 'member';
    disabled: boolean;
    createdAt: string;
    lastLoginAt: string | null;
}

/** Email keys are hashed so the storage key stays inside the safe key charset. */
function emailKey(normalized: string): string {
    return `email:${createHash('sha256').update(normalized).digest('hex')}`;
}

const KEY = {
    user: (id: string) => `user:${id}`,
    email: emailKey,
    session: (hash: string) => `session:${hash}`,
    index: 'users:index',
} as const;

export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

export function isEmailShape(email: string): boolean {
    return /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/.test(email) && email.length <= 254;
}

export function publicUser(user: User): PublicUser {
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
        planSource: user.planSource,
        currentPeriodEnd: user.currentPeriodEnd,
        role: user.role,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
    };
}

async function readIndex(): Promise<UserSummary[]> {
    const stored = await getStore().read<UserSummary[]>(KEY.index);
    return Array.isArray(stored) ? stored : [];
}

async function writeIndex(entries: UserSummary[]) {
    await getStore().write(KEY.index, entries.slice(0, 5000));
}

function summaryOf(user: User): UserSummary {
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
        planSource: user.planSource,
        currentPeriodEnd: user.currentPeriodEnd,
        role: user.role,
        disabled: user.disabled,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
    };
}

async function upsertSummary(user: User) {
    const index = await readIndex();
    const next = index.filter((entry) => entry.id !== user.id);
    next.unshift(summaryOf(user));
    await writeIndex(next);
}

export async function countUsers(): Promise<number> {
    return (await readIndex()).length;
}

export async function listUsers(): Promise<UserSummary[]> {
    return readIndex();
}

export async function findUserById(id: string): Promise<User | null> {
    return getStore().read<User>(KEY.user(id));
}

export async function findUserByEmail(email: string): Promise<User | null> {
    const id = await getStore().read<string>(KEY.email(normalizeEmail(email)));
    if (!id) return null;
    return findUserById(id);
}

export interface CreateUserInput {
    email: string;
    name?: string | null;
    passwordHash: string;
}

/** Creates the account. The very first account becomes the owner, so a fresh deploy has an admin. */
export async function createUser(input: CreateUserInput): Promise<User> {
    const email = input.email.trim();
    const normalized = normalizeEmail(email);
    if (await getStore().read<string>(KEY.email(normalized))) {
        throw Object.assign(new Error('An account with that email already exists.'), { status: 409 });
    }
    const users = await countUsers();
    const now = new Date().toISOString();
    const user: User = {
        id: crypto.randomUUID(),
        email,
        name: input.name?.trim() || null,
        passwordHash: input.passwordHash,
        plan: 'free',
        planSource: 'signup',
        currentPeriodEnd: null,
        polarCustomerId: null,
        polarSubscriptionId: null,
        role: users === 0 ? 'owner' : 'member',
        disabled: false,
        createdAt: now,
        lastLoginAt: null,
    };
    await getStore().write(KEY.user(user.id), user);
    await getStore().write(KEY.email(normalized), user.id);
    await upsertSummary(user);
    return user;
}

export async function saveUser(user: User): Promise<User> {
    await getStore().write(KEY.user(user.id), user);
    await upsertSummary(user);
    return user;
}

export async function recordLogin(userId: string): Promise<void> {
    const user = await findUserById(userId);
    if (!user) return;
    await saveUser({ ...user, lastLoginAt: new Date().toISOString() });
}

export interface PlanUpdate {
    plan: Plan;
    planSource: PlanSource;
    currentPeriodEnd?: string | null;
    polarCustomerId?: string | null;
    polarSubscriptionId?: string | null;
}

export async function setPlan(userId: string, update: PlanUpdate): Promise<User | null> {
    const user = await findUserById(userId);
    if (!user) return null;
    return saveUser({
        ...user,
        plan: update.plan,
        planSource: update.planSource,
        currentPeriodEnd:
            update.currentPeriodEnd === undefined ? user.currentPeriodEnd : update.currentPeriodEnd,
        polarCustomerId: update.polarCustomerId === undefined ? user.polarCustomerId : update.polarCustomerId,
        polarSubscriptionId:
            update.polarSubscriptionId === undefined ? user.polarSubscriptionId : update.polarSubscriptionId,
    });
}

export async function setDisabled(userId: string, disabled: boolean): Promise<User | null> {
    const user = await findUserById(userId);
    if (!user) return null;
    return saveUser({ ...user, disabled });
}

/** Session records live next to the user but are read by hash, never by raw token. */
export const sessionKeys = {
    record: KEY.session,
};

export function ownerEmails(): string[] {
    return (process.env.ADMIN_EMAILS ?? '')
        .split(',')
        .map((entry) => normalizeEmail(entry))
        .filter(Boolean);
}

export function isAdmin(user: Pick<User, 'role' | 'email'>): boolean {
    return user.role === 'owner' || ownerEmails().includes(normalizeEmail(user.email));
}
