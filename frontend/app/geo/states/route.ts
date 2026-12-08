import { NextResponse } from 'next/server';
import { STATES, stateSlug } from '../../../lib/nigeria';

// GET /geo/states: every state, with the id used to ask for its local governments.
// It lives outside /api/* because that prefix is forwarded to the backend.
export function GET() {
  return NextResponse.json({ states: STATES.map((name) => ({ id: stateSlug(name), name })) }, { headers: { 'Cache-Control': 'public, max-age=86400' } });
}
