import { NextResponse, type NextRequest } from 'next/server';

/**
 * Edge gate: the landing page and the sign in and sign up screens are public,
 * everything else needs a session cookie. This checks only that the cookie is
 * there, because the edge runtime cannot reach the JSON/Redis store through
 * the Node store adapter. Every route handler and every protected page then
 * verifies the session against the store, so a forged cookie gets a 401.
 */

const PUBLIC_PAGES = new Set(['/', '/sign-in', '/sign-up']);

const PUBLIC_API = new Set([
    '/api/auth/sign-in',
    '/api/auth/sign-up',
    '/api/auth/sign-out',
    '/api/auth/me',
    '/api/public/teaser',
    '/api/billing/webhook',
    '/api/monitors/check', // GET is the cron path, protected by CRON_SECRET in the handler
]);

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    if (PUBLIC_PAGES.has(pathname) || PUBLIC_API.has(pathname)) return NextResponse.next();

    const token = request.cookies.get('kid_session')?.value;
    if (token) return NextResponse.next();

    if (pathname.startsWith('/api/')) {
        return NextResponse.json(
            { ok: false, error: { message: 'Sign in to continue.' } },
            { status: 401 },
        );
    }

    const url = request.nextUrl.clone();
    url.pathname = '/sign-in';
    url.search = `next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
