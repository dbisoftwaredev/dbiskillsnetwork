import { NextResponse, type NextRequest } from 'next/server';
import { api, type Tokens } from '../../lib/api';
import { readClaims, safeNext } from '../../lib/rules';
import {
  clearAccountSetupToken,
  clearChallenge,
  clearSession,
  forgetRefreshToken,
  homeFor,
  readRefreshToken,
  readSession,
  storeAccountSetupToken,
  storeChallenge,
  storeTokens,
} from '../../lib/session';

// The browser calls /api/v1/* itself and receives the API's tokens as JSON. This handler is the
// one place that turns them into httpOnly cookies, so server-rendered pages can read the session
// and page JavaScript never has to keep a token.

const refuse = (status: number, message: string) => NextResponse.json({ message }, { status });
const str = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length < 8192;
const ttl = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Cookies are only written for our own pages; JSON bodies already force a preflight elsewhere. */
function foreign(request: NextRequest): boolean {
  return request.headers.get('sec-fetch-site') === 'cross-site';
}

/** GET /session: whether an unexpired sign-in exists. Never returns a token. */
export async function GET() {
  return NextResponse.json({ signedIn: Boolean(await readSession()) }, { headers: { 'cache-control': 'no-store' } });
}

/** POST /session: stores a sign-in, a pending email-code challenge, or an account-setup token. */
export async function POST(request: NextRequest) {
  if (foreign(request)) return refuse(403, 'Forbidden.');
  if (!request.headers.get('content-type')?.includes('application/json')) return refuse(415, 'Send JSON.');
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return refuse(400, 'Send a JSON object.');

  if (str(body.accessToken) && str(body.refreshToken) && ttl(body.expiresIn)) {
    const claims = readClaims(body.accessToken);
    if (!claims) return refuse(400, 'Unreadable access token.');
    await storeTokens({ accessToken: body.accessToken, refreshToken: body.refreshToken, expiresIn: body.expiresIn });
    await clearChallenge();
    await clearAccountSetupToken();
    const redirectTo = safeNext(body.next) || (await homeFor({ ...claims, accessToken: body.accessToken }));
    return NextResponse.json({ redirectTo });
  }
  if (str(body.challengeToken) && ttl(body.expiresIn)) {
    await storeChallenge(body.challengeToken, body.expiresIn, str(body.email) ? body.email : undefined);
    return NextResponse.json({ stored: 'challenge' });
  }
  if (str(body.setupToken)) {
    await clearChallenge();
    await storeAccountSetupToken(body.setupToken);
    return NextResponse.json({ stored: 'setup' });
  }
  return refuse(400, 'Nothing to store.');
}

/** PUT /session: trades the refresh token for a new sign-in, so a form left open past the access
 *  token's lifetime can still be saved without losing what was typed. */
export async function PUT(request: NextRequest) {
  if (foreign(request)) return refuse(403, 'Forbidden.');
  const refreshToken = await readRefreshToken();
  const result = refreshToken ? await api<Tokens>('/auth/refresh', { body: { refreshToken } }) : null;
  if (result?.ok) {
    await storeTokens(result.data);
    return NextResponse.json({ signedIn: true });
  }
  // Keep the refresh token through an outage; drop it only when the API rejects it.
  if (!result || (result.status >= 400 && result.status < 500)) {
    await clearSession();
    return NextResponse.json({ signedIn: false }, { status: 401 });
  }
  return NextResponse.json({ signedIn: false }, { status: 503 });
}

/** DELETE /session signs out. DELETE /session?only=challenge,refresh,setup drops just those cookies. */
export async function DELETE(request: NextRequest) {
  if (foreign(request)) return refuse(403, 'Forbidden.');
  const only = request.nextUrl.searchParams.get('only');
  if (only !== null) {
    const parts = only.split(',');
    if (parts.includes('challenge')) await clearChallenge();
    if (parts.includes('refresh')) await forgetRefreshToken();
    if (parts.includes('setup')) await clearAccountSetupToken();
    return NextResponse.json({ cleared: parts });
  }
  const refreshToken = await readRefreshToken();
  if (refreshToken) await api('/auth/signout', { body: { refreshToken } });
  await clearSession();
  return NextResponse.json({ redirectTo: '/auth/login?notice=signed-out' });
}
