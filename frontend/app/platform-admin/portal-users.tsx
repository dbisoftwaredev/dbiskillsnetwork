'use client';

import { useState, type FormEvent } from 'react';
import { useResource, type AdminCall } from './operations';

const root = '/platform-admin/users';
const pageSize = 25;

type PortalUser = {
  id: string;
  email: string;
  displayName: string | null;
  accountType: 'TALENT' | 'ORGANIZATION_REPRESENTATIVE';
  createdAt: string;
  emailVerifiedAt: string | null;
  suspendedAt: string | null;
};
type DirectoryPage = { items: PortalUser[]; hasMore: boolean };
type UserStats = {
  total: number; talent: number; organizationRepresentatives: number;
  verified: number; pendingVerification: number; suspended: number;
  registrations: number; from: string; through: string; daily: { date: string; count: number }[];
};

function accountType(user: PortalUser) {
  return user.accountType === 'TALENT' ? 'Talent' : 'Organization representative';
}

function searchParams(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(event.currentTarget)) {
    if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
  }
  return params;
}

export function UserDirectory({ call }: { call: AdminCall }) {
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams(query);
  params.set('limit', String(pageSize));
  params.set('offset', String(offset));
  const result = useResource<DirectoryPage>(call, '/users/directory?' + params);

  return (
    <div className="pa-stack">
      <h1>Users</h1>
      <section className="pa-card">
        <form method="post" className="pa-filter-row" onSubmit={(event) => { setQuery(searchParams(event).toString()); setOffset(0); }}>
          <label>Name or email<input name="q" type="search" maxLength={254} /></label>
          <label>Account type<select name="accountType"><option value="">All types</option>
            <option value="TALENT">Talent</option><option value="ORGANIZATION_REPRESENTATIVE">Organization representative</option>
          </select></label>
          <label>Email verification<select name="verification"><option value="">All verification states</option>
            <option value="verified">Verified</option><option value="pending">Awaiting verification</option>
          </select></label>
          <label>Account status<select name="status"><option value="">All statuses</option>
            <option value="active">Active</option><option value="suspended">Suspended</option>
          </select></label>
          <button>Apply filters</button>
        </form>
        {result.loading && <p role="status">Loading users…</p>}
        {result.error && <p role="alert">{result.error} <button onClick={result.retry}>Retry</button></p>}
        {!result.loading && !result.error && result.data && (
          result.data.items.length === 0 ? <p>No users match your filters.</p> : (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <caption>Portal user accounts</caption>
                <thead><tr><th scope="col">User</th><th scope="col">Account type</th><th scope="col">Email verification</th><th scope="col">Status</th></tr></thead>
                <tbody>{result.data.items.map((user) => (
                  <tr key={user.id}>
                    <td><a href={root + '/' + user.id}>{user.displayName || user.email}</a>{user.displayName && <div>{user.email}</div>}</td>
                    <td>{accountType(user)}</td>
                    <td>{user.emailVerifiedAt ? 'Verified' : 'Awaiting verification'}</td>
                    <td>{user.suspendedAt ? 'Suspended' : 'Active'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )
        )}
        <nav aria-label="User directory pages" className="pa-pagination">
          <button disabled={offset === 0 || result.loading} onClick={() => setOffset(offset - pageSize)}>Previous</button>
          <span> Page {offset / pageSize + 1} </span>
          <button disabled={!result.data?.hasMore || result.loading || !!result.error} onClick={() => setOffset(offset + pageSize)}>Next</button>
        </nav>
      </section>
    </div>
  );
}

export function PasswordField({
  label,
  name,
  minLength,
  maxLength,
  autoComplete,
  required = true,
}: {
  label: string;
  name: string;
  minLength?: number;
  maxLength?: number;
  autoComplete: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label>
      {label}
      <span className="pa-password-wrap">
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          minLength={minLength}
          maxLength={maxLength}
          autoComplete={autoComplete}
          required={required}
        />
        <button
          type="button"
          className="pa-password-toggle"
          aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </span>
    </label>
  );
}

export function DirectPasswordForm({
  targetLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  targetLabel: string;
  pending: boolean;
  onSubmit: (password: string, reset: () => void) => Promise<void>;
  onCancel?: () => void;
}) {
  const [mismatch, setMismatch] = useState('');
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    const confirmPassword = String(data.get('confirmPassword') ?? '');
    if (password !== confirmPassword) {
      setMismatch('Passwords do not match.');
      return;
    }
    setMismatch('');
    void onSubmit(password, () => form.reset());
  }
  return (
    <form method="post" onSubmit={handleSubmit} aria-label={'Set password for ' + targetLabel}>
      <PasswordField label="New password" name="password" minLength={12} maxLength={128} autoComplete="new-password" />
      <PasswordField label="Confirm password" name="confirmPassword" minLength={12} maxLength={128} autoComplete="new-password" />
      {mismatch && <p role="alert">{mismatch}</p>}
      <button disabled={pending}>Save new password</button>
      {onCancel && <button type="button" disabled={pending} onClick={onCancel}>Cancel</button>}
    </form>
  );
}

export function UserDetail({ call, id }: { call: AdminCall; id: string }) {
  const path = '/users/' + encodeURIComponent(id);
  const detail = useResource<PortalUser>(call, path);
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const user = detail.data;
  const suspended = Boolean(user?.suspendedAt);
  const action = suspended ? 'Restore' : 'Suspend';

  async function run(body: () => Promise<void>) {
    setPending(true);
    setError('');
    setMessage('');
    try { await body(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The request failed.'); }
    finally { setPending(false); }
  }

  return (
    <div className="pa-stack">
      <a href={root}>Back to users</a>
      <h1>User account</h1>
      {detail.loading && <p role="status">Loading account…</p>}
      {detail.error && <p role="alert">{detail.error} <button onClick={detail.retry}>Retry</button></p>}
      {!detail.loading && !detail.error && user && (
        <section className="pa-card">
          <h2>{user.displayName || user.email}</h2>
          <dl>
            <dt>Account ID</dt><dd>{user.id}</dd>
            <dt>Email</dt><dd>{user.email}</dd>
            <dt>Account type</dt><dd>{accountType(user)}</dd>
            <dt>Created</dt><dd>{new Date(user.createdAt).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos' })}</dd>
            <dt>Email verification</dt><dd>{user.emailVerifiedAt ? 'Verified' : 'Awaiting verification'}</dd>
            <dt>Status</dt><dd>{suspended ? 'Suspended' : 'Active'}</dd>
          </dl>
          <button disabled={pending} onClick={() => void run(async () => {
            await call(path + '/password-reset', {});
            setMessage('Password reset requested for ' + user.email + '.');
          })}>Send reset link</button>
          {' '}
          <button type="button" disabled={pending || emailOpen} onClick={() => { setEmailOpen(true); setPasswordOpen(false); setConfirmation(false); }}>
            Edit email
          </button>
          {' '}
          <button type="button" disabled={pending || passwordOpen} onClick={() => { setPasswordOpen(true); setEmailOpen(false); setConfirmation(false); }}>
            Set password
          </button>
          {' '}
          <button disabled={pending || confirmation} onClick={() => { setConfirmation(true); setPasswordOpen(false); setEmailOpen(false); }}>{action} account</button>
          {emailOpen && (
            <form method="post" aria-label={'Edit email for ' + user.email} onSubmit={(event) => {
              event.preventDefault();
              const email = String(new FormData(event.currentTarget).get('email') ?? '').trim().toLowerCase();
              if (!email) { setError('Enter an email address.'); return; }
              void run(async () => {
                const updated = await call<{ id: string; email: string }>(path + '/email', { email }, 'PATCH');
                setEmailOpen(false);
                setMessage('Email updated to ' + updated.email + '. Existing sessions have been revoked.');
                detail.retry();
              });
            }}>
              <label>Email<input name="email" type="email" defaultValue={user.email} maxLength={254} required /></label>
              <button disabled={pending}>Save email</button>
              <button type="button" disabled={pending} onClick={() => setEmailOpen(false)}>Cancel</button>
            </form>
          )}
          {passwordOpen && (
            <DirectPasswordForm
              targetLabel={user.email}
              pending={pending}
              onCancel={() => setPasswordOpen(false)}
              onSubmit={(password, reset) => run(async () => {
                await call(path + '/password', { password });
                reset();
                setPasswordOpen(false);
                setMessage('Password updated for ' + user.email + '. Existing sessions have been revoked.');
              })}
            />
          )}
          {confirmation && (
            <form method="post" onSubmit={(event) => {
              event.preventDefault();
              const reason = String(new FormData(event.currentTarget).get('reason')).trim();
              if (!reason) { setError('Enter a reason.'); return; }
              void run(async () => {
                await call(path + '/status', { suspended: !suspended, reason }, 'PATCH');
                setConfirmation(false);
                setMessage(suspended ? 'Account restored.' : 'Account suspended.');
                detail.retry();
              });
            }}>
              <p>{suspended ? 'The user will need to sign in again.' : 'This ends existing sessions and blocks sign-in.'}</p>
              <label>Reason<textarea name="reason" required maxLength={500} /></label>
              <button disabled={pending}>Confirm {action.toLowerCase()}</button>
              <button type="button" disabled={pending} onClick={() => setConfirmation(false)}>Cancel</button>
            </form>
          )}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export function UserStatistics({ call }: { call: AdminCall }) {
  const [query, setQuery] = useState('');
  const result = useResource<UserStats>(call, '/user-stats' + (query ? '?' + query : ''));
  const data = result.data;
  return (
    <section className="pa-card">
      <h2>User statistics</h2>
      <a href={root}>Manage users</a>
      {data && (
        <dl className="pa-kpi-grid">
          {([
            ['Total accounts', data.total],
            ['Talent accounts', data.talent],
            ['Organization representatives', data.organizationRepresentatives],
            ['Email verified', data.verified],
            ['Awaiting email verification', data.pendingVerification],
            ['Suspended accounts', data.suspended],
          ] as const).map(([label, value]) => (
            <div className="pa-kpi-card" key={label}>
              <dt className="pa-kpi-label">{label}</dt>
              <dd className="pa-kpi-val">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <form method="post" className="pa-filter-row" onSubmit={(event) => setQuery(searchParams(event).toString())}>
        <label>Registration start date<input type="date" name="from" /></label>
        <label>Registration end date<input type="date" name="through" /></label>
        <button>Update registration period</button>
      </form>
      {result.loading && <p role="status">Loading user statistics…</p>}
      {result.error && <p role="alert">{result.error} <button onClick={result.retry}>Retry</button></p>}
      {!result.loading && !result.error && data && (
        <>
          <h3>New registrations</h3>
          <p>{data.registrations} from {data.from} through {data.through} (Lagos time)</p>
          {data.registrations ? (
            <details>
              <summary>Daily registrations</summary>
              <div className="pa-table-wrap">
                <table className="pa-table">
                  <thead><tr><th scope="col">Date</th><th scope="col">Registrations</th></tr></thead>
                  <tbody>{data.daily.map((day) => <tr key={day.date}><th scope="row">{day.date}</th><td>{day.count}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
          ) : <p>No registrations in this period.</p>}
        </>
      )}
    </section>
  );
}
