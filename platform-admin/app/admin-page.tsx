'use client';

import Operations, { Overview, PageNavigation, useAdminList, type OperationsPage, type AdminCall } from './operations';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

type PublicPage = 'login' | 'setup' | 'reset-password';
type Page = 'home' | PublicPage | 'admins' | 'users' | OperationsPage;
type Profile = { id: string; email: string; firstName: string; lastName: string; role: 'DBI_ADMIN' | 'SUPER_ADMIN'; isActive: boolean; invitationPending?: boolean };
type PublicUser = { id: string; email: string; accountType: string };
const root = '/platform-admin';
const apiRoot = '/api/v1/admin';

async function request<T>(path: string, options?: { token?: string; body?: object; method?: string }): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options?.token) headers.Authorization = 'Bearer ' + options.token;
  if (options?.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(apiRoot + path, {
    method: options?.method ?? (options?.body ? 'POST' : 'GET'), headers,
    body: options?.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(typeof payload.message === 'string' ? payload.message : 'The request could not be completed.');
  }
  return (response.status === 204 || !response.headers.get('content-type')?.includes('application/json')
    ? undefined : await response.json()) as T;
}

let refreshPending: Promise<string> | undefined;
function refreshAccess() {
  if (!refreshPending) {
    const run = () => request<{ accessToken: string }>('/auth/refresh', { body: {} });
    const refresh = navigator.locks ? navigator.locks.request('dbi-admin-refresh', run) : run();
    refreshPending = refresh.then(async (result) => (await result).accessToken).finally(() => { refreshPending = undefined; });
  }
  return refreshPending;
}

function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  async function run(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError('');
    setStatus('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'The request could not be completed.'); }
    finally { setPending(false); }
  }
  return { pending, status, error, run, setStatus };
}

function Feedback({ error, status }: { error: string; status: string }) {
  return <>{error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}</>;
}

function AuthShell({ children }: { children: ReactNode }) {
  return <><header><strong>DBI Platform Admin</strong></header><main className="auth"><section>{children}</section></main></>;
}

function AuthForm({ page }: { page: 'login' | 'setup' | 'reset-password' }) {
  const action = useAction();
  const [challenge, setChallenge] = useState('');
  const [resetRequest, setResetRequest] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState('');
  useEffect(() => {
    const value = new URLSearchParams(location.hash.slice(1)).get('token');
    if (value) {
      setRecoveryToken(value);
      history.replaceState(null, '', location.pathname);
    }
  }, []);
  const title = page === 'setup' ? 'Set up your admin account' : page === 'reset-password' || resetRequest
    ? 'Reset your password' : challenge ? 'Enter your verification code' : 'Admin sign-in';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void action.run(async () => {
      if (page !== 'login') {
        const password = data.get('password');
        if (password !== data.get('confirmPassword')) throw new Error('The passwords do not match.');
        await request(page === 'setup' ? '/auth/setup' : '/auth/password-reset/confirm', {
          body: { token: recoveryToken, password },
        });
        location.replace(root + '/login');
      } else if (resetRequest) {
        await request('/auth/password-reset/request', { body: { email: data.get('email') } });
        action.setStatus('If an eligible account exists, a reset link will be sent.');
      } else if (challenge) {
        await request('/auth/mfa/challenge', { body: { challengeToken: challenge, code: data.get('code') } });
        location.replace(root);
      } else {
        const result = await request<{ challengeToken: string }>('/auth/signin', {
          body: { email: data.get('email'), password: data.get('password') },
        });
        setChallenge(result.challengeToken);
      }
    });
  }

  return <AuthShell>
    <h1>{title}</h1>
    {page !== 'login' && !recoveryToken ? <><p>Open the link in your email to continue.</p><a href={root + '/login'}>Back to sign-in</a></> :
      <form method="post" onSubmit={submit} key={title}>
        {page !== 'login' ? <>
          <label>New password<input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required /></label>
          <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>
        </> : challenge ? <label>Email verification code<input name="code" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required /></label> : <>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          {!resetRequest && <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>}
        </>}
        <button disabled={action.pending}>{page !== 'login' ? 'Save password' : resetRequest ? 'Send reset link' : challenge ? 'Verify and sign in' : 'Sign in'}</button>
      </form>}
    <Feedback {...action} />
    {page === 'login' && !challenge && !resetRequest && <p><button type="button" onClick={() => setResetRequest(true)}>Forgot password</button></p>}
    {page === 'login' && (challenge || resetRequest) && <p><a href={root + '/login'}>Back to sign-in</a></p>}
  </AuthShell>;
}

function AdminAccounts({ call, operatorId }: { call: AdminCall; operatorId: string }) {
  const accounts = useAdminList<Profile>(call, '/admins');
  const action = useAction();
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    void action.run(async () => {
      await call<Profile>('/admins', body);
      await accounts.reload();
      form.reset();
      action.setStatus('Invitation sent.');
    });
  }
  function updateAccount(id: string, input: Partial<Pick<Profile, 'role' | 'isActive'>>) {
    void action.run(async () => {
      await call<Profile>('/admins/' + id, input, 'PATCH');
      if (id === operatorId) {
        location.replace(root + '/login');
        return;
      }
      await accounts.reload();
      action.setStatus('Account updated.');
    });
  }
  return <>
    <h1>Admin accounts</h1>
    <section><h2>Invite an admin</h2><form method="post" onSubmit={invite}>
      <label>First name<input name="firstName" maxLength={80} required /></label>
      <label>Last name<input name="lastName" maxLength={80} required /></label>
      <label>Email<input name="email" type="email" required /></label>
      <label>Role<select name="role"><option value="DBI_ADMIN">DBI admin</option><option value="SUPER_ADMIN">Super admin</option></select></label>
      <button disabled={action.pending}>Send invitation</button>
    </form></section>
    <section><h2>Accounts</h2><ul>{accounts.data?.map((account) => <li key={account.id}>
      {account.firstName} {account.lastName} · {account.email} · {account.role === 'SUPER_ADMIN' ? 'Super admin' : 'DBI admin'}
      {account.invitationPending ? ' · Invitation pending' : <>
        {' · '}{account.isActive ? 'Active' : 'Inactive'}
        <button type="button" disabled={action.pending} aria-label={'Change role for ' + account.email} onClick={() => {
          const role = account.role === 'SUPER_ADMIN' ? 'DBI_ADMIN' : 'SUPER_ADMIN';
          if (window.confirm('Change the role for ' + account.email + '?')) updateAccount(account.id, { role });
        }}>Change role</button>
        <button type="button" disabled={action.pending} aria-label={(account.isActive ? 'Deactivate ' : 'Reactivate ') + account.email} onClick={() => {
          const verb = account.isActive ? 'Deactivate' : 'Reactivate';
          if (window.confirm(verb + ' ' + account.email + '?')) updateAccount(account.id, { isActive: !account.isActive });
        }}>{account.isActive ? 'Deactivate' : 'Reactivate'}</button>
        {account.isActive && <button type="button" disabled={action.pending} onClick={() => void action.run(async () => {
          await call('/admins/' + account.id + '/password-reset', {});
          action.setStatus('Reset link sent to ' + account.email + '.');
        })}>Send reset link</button>}
      </>}
    </li>)}</ul><PageNavigation {...accounts} /></section>
    <Feedback {...action} error={action.error || accounts.error} />
  </>;
}


function UserResets({ call }: { call: AdminCall }) {
  const [user, setUser] = useState<PublicUser>();
  const action = useAction();
  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setUser(undefined);
    void action.run(async () => {
      const [match] = await call<PublicUser[]>('/users?' + new URLSearchParams({ email: String(data.get('email')) }));
      setUser(match);
      if (!match) action.setStatus('No public account has that email.');
    });
  }
  return <><h1>User password resets</h1><section>
    <form method="post" onSubmit={find}><label>Account email<input type="email" name="email" required /></label><button disabled={action.pending}>Find account</button></form>
    {user && <p>{user.email} <button type="button" disabled={action.pending} onClick={() => void action.run(async () => {
      await call('/users/' + user.id + '/password-reset', {});
      action.setStatus('Reset link sent to ' + user.email + '.');
    })}>Send reset link</button></p>}
    <Feedback {...action} />
  </section></>;
}

function Console({ page, sponsorshipId }: { page: Exclude<Page, PublicPage>; sponsorshipId?: string }) {
  const [profile, setProfile] = useState<Profile>();
  const [call, setCall] = useState<AdminCall>();
  const action = useAction();
  useEffect(() => {
    let active = true;
    void refreshAccess().then(async (accessToken) => {
      let token = accessToken;
      const authenticatedCall: AdminCall = async (path, body, method) => {
        if (expiresSoon(token)) token = await refreshAccess();
        return request(path, { token, body, method });
      };
      const admin = await authenticatedCall<Profile>('/auth/me');
      if (active) {
        setCall(() => authenticatedCall);
        setProfile(admin);
      }
    }).catch(() => { if (active) location.replace(root + '/login'); });
    return () => { active = false; };
  }, []);
  if (!profile || !call) return <AuthShell><p role="status">Checking your session…</p></AuthShell>;
  const superAdmin = profile.role === 'SUPER_ADMIN';
  return <>
    <header><a href={root}><strong>DBI Platform Admin</strong></a>
      <nav aria-label="Operations">
        <a href={root + '/verifications'}>Organization verifications</a><a href={root + '/rpl'}>RPL</a>
        <a href={root + '/categories'}>Categories</a><a href={root + '/programs'}>Programs</a>
        <a href={root + '/sponsorships'}>Sponsorships</a><a href={root + '/opportunities'}>Opportunities</a>
      </nav>
      {superAdmin && <nav aria-label="Account management"><a href={root + '/admins'}>Admin accounts</a><a href={root + '/users'}>User password resets</a><a href={root + '/audit'}>Audit log</a></nav>}
      <button type="button" disabled={action.pending} onClick={() => void action.run(async () => {
        await request('/auth/signout', { body: {} });
        location.replace(root + '/login');
      })}>Sign out</button>
    </header>
    <main><Feedback {...action} />
      {page === 'home' ? <Overview call={call} name={profile.firstName + ' ' + profile.lastName} />
        : !superAdmin && (page === 'admins' || page === 'users' || page === 'audit') ? <><h1>Access restricted</h1><p>This page requires the super admin role.</p></>
        : page === 'admins' ? <AdminAccounts call={call} operatorId={profile.id} />
        : page === 'users' ? <UserResets call={call} /> : <Operations page={page} call={call} sponsorshipId={sponsorshipId} />}
    </main>
  </>;
}

function expiresSoon(token: string) {
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const claims = JSON.parse(atob(payload)) as { exp: number };
  return claims.exp * 1000 < Date.now() + 15_000;
}

export default function AdminPage({ page, sponsorshipId }: { page: Page; sponsorshipId?: string }) {
  return page === 'login' || page === 'setup' || page === 'reset-password'
    ? <AuthForm page={page} />
    : <Console page={page} sponsorshipId={sponsorshipId} />;
}
