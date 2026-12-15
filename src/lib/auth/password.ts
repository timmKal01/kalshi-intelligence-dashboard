import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

/**
 * Password hashing with scrypt, which ships with Node, so there is no native
 * module to break on a Vercel build. Parameters are stored with the hash so a
 * future change can verify old hashes before rehashing them.
 */

const scrypt = promisify(scryptCallback) as (
    password: string,
    salt: Buffer,
    keylen: number,
    options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_BYTES = 64;
const SALT_BYTES = 16;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

export function passwordProblem(password: string): string | null {
    if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
    if (password.length > PASSWORD_MAX_LENGTH) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
    if (!/[a-zA-Z]/.test(password)) return 'Include at least one letter.';
    if (!/[0-9]/.test(password)) return 'Include at least one number.';
    return null;
}

export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const key = await scrypt(password.normalize('NFKC'), salt, KEY_BYTES, PARAMS);
    return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltB64, keyB64] = parts;
    const params = { N: Number(n), r: Number(r), p: Number(p), maxmem: PARAMS.maxmem };
    if (!Number.isFinite(params.N) || !Number.isFinite(params.r) || !Number.isFinite(params.p)) return false;
    let expected: Buffer;
    let actual: Buffer;
    try {
        expected = Buffer.from(keyB64, 'base64');
        actual = await scrypt(password.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, params);
    } catch {
        return false;
    }
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
}

/** A constant time dummy check, so a missing account does not answer faster than a wrong password. */
export async function burnPasswordCheck(password: string): Promise<void> {
    await scrypt(password.normalize('NFKC'), Buffer.alloc(SALT_BYTES, 7), KEY_BYTES, PARAMS);
}
