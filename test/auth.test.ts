import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore, getStore, setStoreForTests } from '@/lib/store';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from '@/lib/auth/password';
import {
    countUsers,
    createUser,
    findUserByEmail,
    findUserById,
    isAdmin,
    listUsers,
    normalizeEmail,
    ownerEmails,
    publicUser,
    setDisabled,
    setPlan,
} from '@/lib/auth/users';
import { clearedCookie, createSession, destroySession, hashToken, readSession, sessionExpired } from '@/lib/auth/session';
import { effectivePlan, hasFeature, limitsFor, PLANS, planSummary } from '@/lib/auth/entitlement';

beforeEach(() => {
    setStoreForTests(new MemoryStore());
});

afterEach(() => {
    setStoreForTests(null);
});

describe('password hashing', () => {
    it('hashes with scrypt and verifies the same password', async () => {
        const stored = await hashPassword('correct horse battery 42');
        expect(stored.startsWith('scrypt$')).toBe(true);
        expect(stored).not.toContain('correct horse battery 42');
        expect(await verifyPassword('correct horse battery 42', stored)).toBe(true);
        expect(await verifyPassword('wrong password 42', stored)).toBe(false);
    });

    it('uses a fresh salt for every hash', async () => {
        const a = await hashPassword('same password 42');
        const b = await hashPassword('same password 42');
        expect(a).not.toBe(b);
        expect(await verifyPassword('same password 42', a)).toBe(true);
        expect(await verifyPassword('same password 42', b)).toBe(true);
    });

    it('rejects malformed stored hashes without throwing', async () => {
        expect(await verifyPassword('anything 42', 'not-a-hash')).toBe(false);
        expect(await verifyPassword('anything 42', 'scrypt$bad$params$1$2$3')).toBe(false);
    });

    it('states the password rules', () => {
        expect(passwordProblem('short1a')).toMatch(/at least 10/);
        expect(passwordProblem('alllettersonly')).toMatch(/number/);
        expect(passwordProblem('1234567890')).toMatch(/letter/);
        expect(passwordProblem('abcdefgh12')).toBeNull();
    });

    it('burns a comparable amount of work for unknown accounts', async () => {
        await expect(burnPasswordCheck('whatever 42')).resolves.toBeUndefined();
    });
});

describe('accounts', () => {
    it('makes the first account the owner and the next a member', async () => {
        const first = await createUser({ email: 'Owner@Example.com', passwordHash: 'hash' });
        const second = await createUser({ email: 'member@example.com', passwordHash: 'hash' });
        expect(first.role).toBe('owner');
        expect(second.role).toBe('member');
        expect(await countUsers()).toBe(2);
        expect((await listUsers()).map((user) => user.email)).toEqual(['member@example.com', 'Owner@Example.com']);
        expect(isAdmin(first)).toBe(true);
        expect(isAdmin(second)).toBe(false);
    });

    it('finds an account by a case insensitive email and refuses duplicates', async () => {
        await createUser({ email: 'Owner@Example.com', passwordHash: 'hash' });
        expect(normalizeEmail(' Owner@EXAMPLE.com ')).toBe('owner@example.com');
        expect((await findUserByEmail('owner@example.com'))?.email).toBe('Owner@Example.com');
        await expect(createUser({ email: 'owner@example.com', passwordHash: 'hash' })).rejects.toMatchObject({ status: 409 });
    });

    it('never exposes the password hash through publicUser', async () => {
        const user = await createUser({ email: 'owner@example.com', passwordHash: 'secret-hash' });
        const safe = publicUser(user);
        expect('passwordHash' in safe).toBe(false);
        expect(JSON.stringify(safe)).not.toContain('secret-hash');
    });

    it('updates plan and disabled state', async () => {
        const user = await createUser({ email: 'owner@example.com', passwordHash: 'hash' });
        const pro = await setPlan(user.id, { plan: 'pro', planSource: 'manual', currentPeriodEnd: null });
        expect(pro?.plan).toBe('pro');
        expect((await findUserById(user.id))?.planSource).toBe('manual');
        const disabled = await setDisabled(user.id, true);
        expect(disabled?.disabled).toBe(true);
        expect(await setPlan('missing-id', { plan: 'pro', planSource: 'manual' })).toBeNull();
    });

    it('reads extra owner emails from ADMIN_EMAILS', async () => {
        const saved = process.env.ADMIN_EMAILS;
        process.env.ADMIN_EMAILS = 'Boss@Example.com, other@example.com';
        try {
            expect(ownerEmails()).toEqual(['boss@example.com', 'other@example.com']);
            expect(isAdmin({ role: 'member', email: 'boss@example.com' })).toBe(true);
            expect(isAdmin({ role: 'member', email: 'stranger@example.com' })).toBe(false);
        } finally {
            if (saved === undefined) delete process.env.ADMIN_EMAILS;
            else process.env.ADMIN_EMAILS = saved;
        }
    });
});

describe('sessions', () => {
    it('stores only the token hash and restores the user', async () => {
        const user = await createUser({ email: 'owner@example.com', passwordHash: 'hash' });
        const cookie = await createSession(user.id, 'vitest');
        expect(cookie.name).toBe('kid_session');
        expect(cookie.options.httpOnly).toBe(true);
        expect(cookie.options.sameSite).toBe('lax');
        expect(cookie.options.path).toBe('/');

        const raw = await getStore().read(`session:${hashToken(cookie.value)}`);
        expect(raw).not.toBeNull();
        expect(JSON.stringify(raw)).not.toContain(cookie.value);

        const restored = await readSession(cookie.value);
        expect(restored?.user.id).toBe(user.id);

        await destroySession(cookie.value);
        expect(await readSession(cookie.value)).toBeNull();
    });

    it('treats an expired session as signed out and removes it', async () => {
        const user = await createUser({ email: 'owner@example.com', passwordHash: 'hash' });
        const token = 'expired-token-value';
        const key = `session:${hashToken(token)}`;
        await getStore().write(key, {
            userId: user.id,
            createdAt: '2020-01-01T00:00:00.000Z',
            expiresAt: '2020-01-31T00:00:00.000Z',
            lastSeenAt: '2020-01-01T00:00:00.000Z',
            userAgent: null,
        });
        expect(await readSession(token)).toBeNull();
        expect(await getStore().read(key)).toBeNull();
        expect(sessionExpired({ expiresAt: '2020-01-31T00:00:00.000Z' } as never, Date.parse('2020-02-01'))).toBe(true);
    });

    it('refuses a session whose account was disabled', async () => {
        const user = await createUser({ email: 'owner@example.com', passwordHash: 'hash' });
        const cookie = await createSession(user.id, null);
        await setDisabled(user.id, true);
        expect(await readSession(cookie.value)).toBeNull();
    });

    it('clears the cookie with an expired max age', () => {
        const cleared = clearedCookie();
        expect(cleared.value).toBe('');
        expect(cleared.options.maxAge).toBe(0);
    });
});

describe('plan entitlement', () => {
    it('gives Pro only while the paid period is in the future', () => {
        const future = new Date(Date.now() + 86_400_000).toISOString();
        const past = new Date(Date.now() - 86_400_000).toISOString();
        expect(effectivePlan(null)).toBe('free');
        expect(effectivePlan({ plan: 'free', disabled: false, currentPeriodEnd: null })).toBe('free');
        expect(effectivePlan({ plan: 'pro', disabled: false, currentPeriodEnd: null })).toBe('pro');
        expect(effectivePlan({ plan: 'pro', disabled: false, currentPeriodEnd: future })).toBe('pro');
        expect(effectivePlan({ plan: 'pro', disabled: false, currentPeriodEnd: past })).toBe('free');
        expect(effectivePlan({ plan: 'pro', disabled: true, currentPeriodEnd: future })).toBe('free');
    });

    it('maps features and limits from the effective plan', () => {
        const pro = { plan: 'pro' as const, disabled: false, currentPeriodEnd: null };
        const free = { plan: 'free' as const, disabled: false, currentPeriodEnd: null };
        expect(limitsFor(free)).toEqual(PLANS.free);
        expect(limitsFor(pro)).toEqual(PLANS.pro);
        expect(hasFeature(free, 'csv')).toBe(false);
        expect(hasFeature(free, 'liveLevels')).toBe(false);
        expect(hasFeature(free, 'runStart')).toBe(false);
        expect(hasFeature(pro, 'csv')).toBe(true);
        expect(hasFeature(pro, 'liveLevels')).toBe(true);
        expect(hasFeature(pro, 'runStart')).toBe(true);
        expect(PLANS.pro.markets).toBeGreaterThan(PLANS.free.markets);
    });

    it('summarises a plan for the API without leaking the hash', async () => {
        const user = await createUser({ email: 'owner@example.com', passwordHash: 'secret-hash' });
        const summary = planSummary(user);
        expect(summary.plan).toBe('free');
        expect(summary.label).toBe('Free');
        expect(summary.limits).toEqual(PLANS.free);
        expect(JSON.stringify(summary)).not.toContain('secret-hash');
    });
});
