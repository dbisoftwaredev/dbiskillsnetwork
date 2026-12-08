import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_ENABLED, demoResponse } from '../../../lib/demo';

// Local demo only (next dev): proxy.ts sends a demo session's /api/v1/* calls here, so the browser
// still sees the real endpoint, JSON bodies and status codes. Production builds answer 404.
async function handle(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (!DEMO_ENABLED) return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  const path = `/${(await params).path.map(encodeURIComponent).join('/')}`;
  const body: unknown = await request.json().catch(() => undefined);
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const result = demoResponse(path, request.method, body, token);
  return NextResponse.json(result.ok ? result.data : { message: result.message }, { status: result.status });
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
