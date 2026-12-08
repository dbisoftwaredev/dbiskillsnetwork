'use client';

// Browser-side transport for every form. Requests go to the real REST endpoint through the
// same-origin /api rewrite (next.config.mjs) as JSON, so DevTools shows the true path, body and
// status code. Tokens stay in httpOnly cookies: proxy.ts adds the bearer token on the way out, and
// the /session route handler writes the cookies when an auth endpoint returns new tokens.

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ApiResult, Tokens } from './api';
import { describeApiError } from './rules';

export type FormState = {
  error?: string;
  fields?: Record<string, string>;
  values?: Record<string, string>;
  done?: boolean;
  email?: string;
  notice?: string;
};

const UNEXPECTED = 'Something went wrong on our side. Please try again.';
const json = { accept: 'application/json', 'content-type': 'application/json' };

export const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

/** Full-page navigation, so the next page is rendered with the cookies just written. */
export function leave(url: string): void {
  window.location.assign(url);
}

/** Calls /api/v1{path}. With `auth`, a 401 caused by a lapsed session renews it and tries once more;
 *  when it cannot be renewed the visitor is sent to sign in and come back. */
export async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {},
  renewed = false,
): Promise<ApiResult<T>> {
  const { method = 'POST', body, auth = false } = options;
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: body === undefined ? { accept: 'application/json' } : json,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, message: describeApiError(0, null) };
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, status: response.status, data: data as T };
  if (auth && response.status === 401 && !renewed && !(await signedIn())) {
    if (await renewSession()) return request<T>(path, options, true);
    leave(`/auth/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    return new Promise<never>(() => {}); // the page is on its way out
  }
  return { ok: false, status: response.status, message: describeApiError(response.status, data) };
}

async function signedIn(): Promise<boolean> {
  try {
    const response = await fetch('/session', { cache: 'no-store', headers: { accept: 'application/json' } });
    return ((await response.json()) as { signedIn?: boolean }).signedIn === true;
  } catch {
    return true; // can't tell, so show the API's own answer
  }
}

async function renewSession(): Promise<boolean> {
  try {
    return (await fetch('/session', { method: 'PUT', cache: 'no-store', headers: { accept: 'application/json' } })).ok;
  } catch {
    return false;
  }
}

type SessionWrite =
  | (Tokens & { next?: string })
  | { challengeToken: string; expiresIn: number; email?: string }
  | { setupToken: string };

/** Stores tokens an auth endpoint returned in httpOnly cookies. Returns where to go next, or null if it failed. */
export async function saveSession(body: SessionWrite): Promise<{ redirectTo?: string } | null> {
  try {
    const response = await fetch('/session', { method: 'POST', cache: 'no-store', headers: json, body: JSON.stringify(body) });
    return response.ok ? ((await response.json()) as { redirectTo?: string }) : null;
  } catch {
    return null;
  }
}

/** Signs out (no argument), or drops only the named short-lived cookies. */
export async function clearSession(only?: ('challenge' | 'refresh' | 'setup')[]): Promise<void> {
  try {
    await fetch(`/session${only ? `?only=${only.join(',')}` : ''}`, { method: 'DELETE', cache: 'no-store', headers: { accept: 'application/json' } });
  } catch { /* the cookies expire on their own */ }
}

/** Saves a full sign-in and opens the requested page, or the person's home. */
export async function finishSignIn(tokens: Tokens, next = ''): Promise<FormState | void> {
  const saved = await saveSession({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresIn: tokens.expiresIn, next });
  if (!saved?.redirectTo) return { error: UNEXPECTED };
  leave(saved.redirectTo);
}

/** Runs a form's submit handler with fetch. The handler returns what to show, or nothing when it
 *  is navigating away (the button then stays busy until the next page loads). */
export function useSubmit(handler: (form: FormData) => Promise<FormState | void>) {
  const [state, setState] = useState<FormState>({});
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  // A page restored from the back/forward cache must not come back with a busy button.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) { busy.current = false; setPending(false); } };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    let next: FormState | void;
    try {
      next = await handler(new FormData(event.currentTarget));
    } catch {
      next = { error: UNEXPECTED };
    }
    if (!next) return;
    busy.current = false;
    setPending(false);
    setState(next);
  };

  return [state, onSubmit, pending] as const;
}
