// The small part of the local demo that proxy.ts needs on every /api request: whether a call
// belongs to a demo session. Kept apart from lib/demo.ts so the demo's data stays out of the proxy.

export const DEMO_ENABLED = process.env.NODE_ENV !== 'production';

export type DemoClaims = { sub: string; email: string; accountType: 'TALENT' | 'ORGANIZATION_REPRESENTATIVE'; demo?: boolean };

export function demoClaims(token: unknown): DemoClaims | null {
  if (typeof token !== 'string') return null;
  try { return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')); } catch { return null; }
}

/** True for a token issued by the demo. Always false in production builds. */
export function isDemoToken(token: unknown): boolean {
  return DEMO_ENABLED && Boolean(demoClaims(token)?.demo);
}

// Without a configured backend there is nobody to check a password or send a confirmation email,
// so under `next dev` these three calls are always answered by the demo.
const DEMO_PATHS = ['/auth/signin', '/auth/signup', '/auth/complete-account-setup'];
export function isDemoPath(path: string): boolean {
  return DEMO_ENABLED && DEMO_PATHS.includes(path);
}
