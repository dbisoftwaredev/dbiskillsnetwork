import { NextResponse, type NextRequest } from 'next/server';
import { isDemoPath, isDemoToken } from './lib/demo-gate';
import { ACCESS_COOKIE } from './lib/rules';

// Browser forms call /api/v1/* directly, but the access token lives in an httpOnly cookie that page
// JavaScript cannot read. This adds it as a bearer token before the /api rewrite (next.config.mjs)
// forwards the request to the API.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const path = request.nextUrl.pathname.replace(/^\/api\/v1/, '');
  if (path === '/admin' || path.startsWith('/admin/')) {
    const refresh = request.cookies.get('dbi_admin_refresh')?.value;
    headers.delete('cookie');
    if (refresh && request.method === 'POST' && (path === '/admin/auth/refresh' || path === '/admin/auth/signout')) {
      headers.set('cookie', 'dbi_admin_refresh=' + encodeURIComponent(refresh));
    }
    return NextResponse.next({ request: { headers } });
  }

  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  if (access && !headers.has('authorization') && headers.get('sec-fetch-site') !== 'cross-site') {
    headers.set('authorization', `Bearer ${access}`);
  }
  // The API reads only the bearer token, so the site's own cookies (refresh token included) stay here.
  headers.delete('cookie');

  // Local demo (next dev only; see lib/demo.ts): answered in memory by app/demo-api.
  const bearer = headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (isDemoPath(path) || isDemoToken(bearer)) {
    return NextResponse.rewrite(new URL(`/demo-api${path}${request.nextUrl.search}`, request.url), { request: { headers } });
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: '/api/v1/:path*' };
