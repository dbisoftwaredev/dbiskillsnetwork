import { NextResponse } from 'next/server';
import { lgasFor, stateFromSlug } from '../../../../../lib/nigeria';

// GET /geo/states/lagos/lgas: the local governments of one state.
export async function GET(_: Request, { params }: { params: Promise<{ state: string }> }) {
  const state = stateFromSlug((await params).state);
  if (!state) return NextResponse.json({ message: 'Unknown state.' }, { status: 404 });
  return NextResponse.json({ state, lgas: lgasFor(state) }, { headers: { 'Cache-Control': 'public, max-age=86400' } });
}
