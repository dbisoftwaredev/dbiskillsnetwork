'use client';

import { BRAND_INITIALS, BRAND_NAME, BRAND_NAME_UPPERCASE } from '../../lib/brand';
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AuditIcon,
  AwardIcon,
  BookIcon,
  BriefcaseIcon,
  BuildingIcon,
  CloseIcon,
  DashboardIcon,
  HeartIcon,
  KeyIcon,
  LogOutIcon,
  MenuIcon,
  ShieldIcon,
  TagsIcon,
} from './icons';
import { DirectPasswordForm, PasswordField, UserDetail, UserDirectory, UserStatistics } from './portal-users';
import Operations, {
  Overview,
  PageNavigation,
  TableSkeleton,
  useAdminList,
  type AdminCall,
  type OperationsPage,
} from './operations';

type PublicPage = 'login' | 'setup' | 'reset-password';
type Page = 'home' | PublicPage | 'admins' | 'users' | OperationsPage;
type Profile = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'DBI_ADMIN' | 'SUPER_ADMIN' | 'SPONSOR_REPORTER';
  isActive: boolean;
  invitationPending?: boolean; invitationExpired?: boolean; invitationExpiresAt?: string | null;
};
type OverviewCounts = Record<string, number>;

const root = '/platform-admin';
const apiRoot = '/api/v1/admin';

const pageMeta: Record<Exclude<Page, PublicPage>, { title: string; subtitle: string; group: string }> = {
  home: { title: 'Dashboard Overview', subtitle: `Real-time operational metrics across DBI & ${BRAND_NAME}`, group: 'Operations' },
  verifications: { title: 'Organization Verifications', subtitle: 'Review CAC registrations and unlock verified organization workspaces', group: 'Operations' },
  rpl: { title: 'RPL Verifications', subtitle: 'Validate candidate certificates and promote verified Passport skills', group: 'Operations' },
  certificates: { title: 'Certificates', subtitle: 'Issue and view official Digital Bridge Institute course certificates', group: 'Operations' },
  categories: { title: 'Training Categories', subtitle: 'Organize Telecoms, Tech, and ICT skill domains across courses and jobs', group: 'Operations' },
  programs: { title: 'Courses', subtitle: `Manage ${BRAND_NAME} courses, cover photos, and scheduled regional cohorts`, group: 'Operations' },
  sponsorships: { title: 'Direct Sponsorships', subtitle: 'Confirm sponsor payments, manage funded candidates, and track impact', group: 'Operations' },
  'sponsored-talents': { title: 'Sponsored Talents', subtitle: 'Match talents to sponsorships in bulk and manage funded trainee relations', group: 'Operations' },
  opportunities: { title: 'Platform Opportunities', subtitle: 'Post jobs, internships, or sponsored seats and review consenting applicants', group: 'Operations' },
  talents: { title: 'Talents Directory', subtitle: 'View learners, enrolled course counts and codes, and linked sponsors', group: 'Operations' },
  admins: { title: 'Admin Accounts', subtitle: 'Invite DBI operations staff and manage Super Admin permissions', group: 'Governance' },
  users: { title: 'Users', subtitle: 'Manage talent and organization representative accounts', group: 'Governance' },
  audit: { title: 'Audit Log', subtitle: 'Immutable governance history of admin and verification actions', group: 'Governance' },
};

async function request<T>(path: string, options?: { token?: string; body?: object; method?: string }): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options?.token) headers.Authorization = 'Bearer ' + options.token;
  if (options?.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(apiRoot + path, {
    method: options?.method ?? (options?.body ? 'POST' : 'GET'),
    headers,
    body: options?.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(typeof payload.message === 'string' ? payload.message : 'The request could not be completed.');
  }
  if (response.headers.get('content-disposition')?.startsWith('attachment;')) {
    return await response.blob() as T;
  }
  return (response.status === 204 || !response.headers.get('content-type')?.includes('application/json')
    ? undefined
    : await response.json()) as T;
}

let refreshPending: Promise<string> | undefined;
function refreshAccess() {
  if (!refreshPending) {
    const run = () => request<{ accessToken: string }>('/auth/refresh', { body: {} });
    const refresh = navigator.locks ? navigator.locks.request('dbi-admin-refresh', run) : run();
    refreshPending = refresh.then(async (result) => (await result).accessToken).finally(() => {
      refreshPending = undefined;
    });
  }
  return refreshPending;
}

function useAction() {
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  async function run(action: () => Promise<void>) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError('');
    setStatus('');
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request could not be completed.');
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }
  return { pending, status, error, run, setStatus };
}

function Feedback({ error, status }: { error: string; status: string }) {
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {status && <p role="status" className="pa-status-banner">{status}</p>}
    </>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="pa-auth-page">
      <main className="pa-auth-card">
        <div className="pa-auth-brand">
          <span className="pa-brand-mark" aria-hidden="true">{BRAND_INITIALS}</span>
          <div className="pa-brand-text">
            <strong style={{ fontSize: '1.05rem', color: 'var(--navy)' }}>DBI Platform Admin</strong>
            <span style={{ fontSize: '0.78rem', color: 'var(--teal)', fontWeight: 600 }}>{BRAND_NAME} Operations</span>
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}

function AuthForm({ page }: { page: PublicPage }) {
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

  const title =
    page === 'setup'
      ? 'Set up your admin account'
      : page === 'reset-password' || resetRequest
        ? 'Reset your password'
        : challenge
          ? 'Enter your verification code'
          : 'Admin sign-in';

  const subtitle =
    page === 'setup'
      ? 'Choose a strong password (minimum 12 characters) to activate your DBI admin account.'
      : page === 'reset-password' || resetRequest
        ? 'Recover access to your isolated Platform Admin account.'
        : challenge
          ? 'We sent a 6-digit security code to your admin email address.'
          : 'Sign in with your authorized DBI admin credentials.';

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
        const result = await request<{ challengeToken: string } | { accessToken: string }>('/auth/signin', {
          body: { email: data.get('email'), password: data.get('password') },
        });
        if ('challengeToken' in result) setChallenge(result.challengeToken);
        else location.replace(root);
      }
    });
  }

  return (
    <AuthShell>
      <div>
        <h1>{title}</h1>
        <p className="pa-auth-sub">{subtitle}</p>
      </div>
      {page !== 'login' && !recoveryToken ? (
        <div className="pa-stack">
          <p className="pa-meta">Open the link in your email to continue.</p>
          <a href={root + '/login'}>Back to sign-in</a>
        </div>
      ) : (
        <form method="post" onSubmit={submit} key={title}>
          {page !== 'login' ? (
            <>
              <PasswordField label="New password" name="password" minLength={12} maxLength={128} autoComplete="new-password" />
              <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" />
            </>
          ) : challenge ? (
            <label>
              Email verification code
              <input className="pa-otp-input" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" placeholder="000000" required disabled={action.pending}
                onChange={(event) => {
                  if (/^[0-9]{6}$/.test(event.currentTarget.value)) event.currentTarget.form?.requestSubmit();
                }} />
            </label>
          ) : (
            <>
              <label>Email<input name="email" type="email" autoComplete="username" placeholder="name@dbi.edu.ng" required /></label>
              {!resetRequest && <PasswordField label="Password" name="password" autoComplete="current-password" />}
            </>
          )}
          <button disabled={action.pending}>
            {page !== 'login' ? 'Save password' : resetRequest ? 'Send reset link' : challenge ? 'Verify and sign in' : 'Sign in'}
          </button>
        </form>
      )}
      <Feedback {...action} />
      <div className="pa-auth-foot">
        {page === 'login' && !challenge && !resetRequest && (
          <button type="button" className="pa-link-btn" onClick={() => setResetRequest(true)}>Forgot password</button>
        )}
        {page === 'login' && (challenge || resetRequest) && <a href={root + '/login'}>Back to sign-in</a>}
        <a href="/" style={{ color: 'var(--muted)' }}>{BRAND_NAME} Home</a>
      </div>
    </AuthShell>
  );
}

function AdminAccounts({ call, operatorId }: { call: AdminCall; operatorId: string }) {
  const accounts = useAdminList<Profile>(call, '/admins');
  const action = useAction();
  const [passwordTargetId, setPasswordTargetId] = useState('');

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const nextExpiry = accounts.data?.reduce((next, account) => {
      const expiry = account.invitationExpiresAt ? Date.parse(account.invitationExpiresAt) : 0;
      return expiry > now ? Math.min(next, expiry) : next;
    }, Infinity);
    if (nextExpiry === undefined || !Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [accounts.data, now]);

  function invitationAction(account: Profile, operation: 'resend' | 'delete') {
    if (operation === 'delete' && !window.confirm('Delete the expired invitation for ' + account.email + '?')) return;
    void action.run(async () => {
      const path = '/admins/' + account.id + '/invitation';
      if (operation === 'resend') {
        await call(path + '/resend', {});
      } else {
        await call(path, undefined, 'DELETE');
      }
      await accounts.reload();
      action.setStatus(operation === 'resend' ? 'Invitation resent.' : 'Invitation deleted.');
    });
  }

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

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Admin accounts</h1>
          <p className="pa-page-sub">Manage isolated Platform Admin staff and Super Admin roles.</p>
        </div>
      </div>

      <Feedback {...action} error={action.error || accounts.error} />

      <div className="pa-split">
        <section className="pa-card">
          <div className="pa-card-head">
            <h2>Accounts</h2>
            {accounts.data && <span className="pa-pill pa-pill-navy">{accounts.data.length} shown</span>}
          </div>
          {!accounts.data && !accounts.error ? (
            <TableSkeleton rows={4} />
          ) : !accounts.data?.length ? (
            <div className="pa-empty">No admin accounts found.</div>
          ) : (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Admin</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.data.map((account) => {
                    const expired = account.invitationExpired ||
                      Boolean(account.invitationExpiresAt && Date.parse(account.invitationExpiresAt) <= now);
                    return (
                    <Fragment key={account.id}>
                    <tr>
                      <td>
                        <strong>{account.firstName} {account.lastName}</strong>
                        <div className="pa-meta">{account.email}</div>
                      </td>
                      <td>
                        <span className={account.role === 'SUPER_ADMIN' ? 'pa-pill pa-pill-teal' : 'pa-pill pa-pill-navy'}>
                          {account.role === 'SUPER_ADMIN' ? 'Super admin' : 'DBI admin'}
                        </span>
                      </td>
                      <td>
                        {account.invitationPending ? (
                          <span className={expired ? 'pa-pill pa-pill-danger' : 'pa-pill pa-pill-gold'}>
                            {expired ? 'Invitation expired' : 'Invitation pending'}
                          </span>
                        ) : (
                          <span className={account.isActive ? 'pa-pill pa-pill-mint' : 'pa-pill pa-pill-danger'}>
                            {account.isActive ? 'Active' : 'Inactive'}
                          </span>
                        )}
                      </td>
                      <td>
                        {account.invitationPending && expired && (
                          <div className="actions">
                            <button type="button" className="pa-btn-secondary pa-btn-sm" disabled={action.pending}
                              onClick={() => invitationAction(account, 'resend')}>Resend invitation</button>
                            <button type="button" className="pa-btn-danger pa-btn-sm" disabled={action.pending}
                              onClick={() => invitationAction(account, 'delete')}>Delete invitation</button>
                          </div>
                        )}
                        {!account.invitationPending && (
                          <div className="actions">
                            <button
                              type="button"
                              className="pa-btn-secondary pa-btn-sm"
                              disabled={action.pending}
                              aria-label={'Change role for ' + account.email}
                              onClick={() => {
                                const role = account.role === 'SUPER_ADMIN' ? 'DBI_ADMIN' : 'SUPER_ADMIN';
                                if (window.confirm('Change the role for ' + account.email + '?')) updateAccount(account.id, { role });
                              }}
                            >
                              Change role
                            </button>
                            <button
                              type="button"
                              className={account.isActive ? 'pa-btn-danger pa-btn-sm' : 'pa-btn-sm'}
                              disabled={action.pending}
                              aria-label={(account.isActive ? 'Deactivate ' : 'Reactivate ') + account.email}
                              onClick={() => {
                                const verb = account.isActive ? 'Deactivate' : 'Reactivate';
                                if (window.confirm(verb + ' ' + account.email + '?')) updateAccount(account.id, { isActive: !account.isActive });
                              }}
                            >
                              {account.isActive ? 'Deactivate' : 'Reactivate'}
                            </button>
                            {account.isActive && (
                              <button
                                type="button"
                                className="pa-btn-secondary pa-btn-sm"
                                disabled={action.pending}
                                onClick={() =>
                                  void action.run(async () => {
                                    await call('/admins/' + account.id + '/password-reset', {});
                                    action.setStatus('Reset link sent to ' + account.email + '.');
                                  })
                                }
                              >
                                Send reset link
                              </button>
                            )}
                            {account.id !== operatorId && (
                              <button
                                type="button"
                                className="pa-btn-secondary pa-btn-sm"
                                disabled={action.pending}
                                aria-label={'Set password for ' + account.email}
                                onClick={() => setPasswordTargetId(passwordTargetId === account.id ? '' : account.id)}
                              >
                                Set password
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                    {!account.invitationPending && account.id !== operatorId && passwordTargetId === account.id && (
                      <tr>
                        <td colSpan={4}>
                          <DirectPasswordForm
                            targetLabel={account.email}
                            pending={action.pending}
                            onCancel={() => setPasswordTargetId('')}
                            onSubmit={(password, reset) =>
                              action.run(async () => {
                                await call('/admins/' + account.id + '/password', { password });
                                reset();
                                setPasswordTargetId('');
                                action.setStatus('Password updated for ' + account.email + '. Existing sessions have been revoked.');
                              })
                            }
                          />
                        </td>
                      </tr>
                    )}
                    </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <PageNavigation {...accounts} />
        </section>

        <section className="pa-card">
          <div className="pa-card-head">
            <h2>Invite an admin</h2>
          </div>
          <form method="post" onSubmit={invite}>
            <label>First name<input name="firstName" maxLength={80} required /></label>
            <label>Last name<input name="lastName" maxLength={80} required /></label>
            <label>Email<input name="email" type="email" required /></label>
            <label>
              Role
              <select name="role">
                <option value="DBI_ADMIN">DBI admin</option>
                <option value="SPONSOR_REPORTER">Sponsor reporter (Read-only)</option>
                <option value="SUPER_ADMIN">Super admin</option>
              </select>
            </label>
            <button disabled={action.pending}>Send invitation</button>
          </form>
        </section>
      </div>
    </div>
  );
}

function SponsoredTalentsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <polyline points="17 11 19 13 23 9" />
    </svg>
  );
}

function TalentsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function ConsoleNav({
  page,
  superAdmin,
  sponsorReporter = false,
  counts,
  onNavigate,
}: {
  page: Exclude<Page, PublicPage>;
  superAdmin: boolean;
  sponsorReporter?: boolean;
  counts?: OverviewCounts;
  onNavigate?: () => void;
}) {
  const allOpsItems: Array<{ id: Exclude<Page, PublicPage>; href: string; label: string; icon: ReactNode; badge?: number | string }> = [
    { id: 'home', href: root, label: 'Overview', icon: <DashboardIcon /> },
    { id: 'verifications', href: root + '/verifications', label: 'Organization verifications', icon: <BuildingIcon />, badge: counts?.organizationVerifications },
    { id: 'rpl', href: root + '/rpl', label: 'RPL verifications', icon: <AwardIcon />, badge: counts?.rplVerifications },
    { id: 'certificates', href: root + '/certificates', label: 'Certificates', icon: <AwardIcon /> },
    { id: 'categories', href: root + '/categories', label: 'Categories', icon: <TagsIcon /> },
    { id: 'programs', href: root + '/courses', label: 'Courses', icon: <BookIcon /> },
    { id: 'sponsorships', href: root + '/sponsorships', label: 'Sponsorships', icon: <HeartIcon />, badge: counts?.pledgedSponsorships },
    { id: 'sponsored-talents', href: root + '/sponsored-talents', label: 'Sponsored talents', icon: <SponsoredTalentsIcon /> },
    { id: 'opportunities', href: root + '/opportunities', label: 'Opportunities', icon: <BriefcaseIcon />, badge: 'Soon' },
    { id: 'talents', href: root + '/talents', label: 'Talents', icon: <TalentsIcon /> },
  ];
  const opsItems = sponsorReporter
    ? allOpsItems.filter((item) => ['home', 'programs', 'sponsorships', 'sponsored-talents', 'certificates', 'opportunities', 'talents'].includes(item.id))
    : allOpsItems;

  const govItems: Array<{ id: Exclude<Page, PublicPage>; href: string; label: string; icon: ReactNode }> = [
    { id: 'admins', href: root + '/admins', label: 'Admin accounts', icon: <ShieldIcon /> },
    { id: 'users', href: root + '/users', label: 'Users', icon: <KeyIcon /> },
    { id: 'audit', href: root + '/audit', label: 'Audit log', icon: <AuditIcon /> },
  ];

  return (
    <div className="pa-nav-scroll">
      <nav aria-label="Operations" className="pa-nav-group">
        <span className="pa-nav-heading">Operations</span>
        {opsItems.map((item) => (
          <a
            key={item.id}
            href={item.href}
            className={page === item.id ? 'pa-nav-item active' : 'pa-nav-item'}
            onClick={onNavigate}
          >
            <span className="pa-nav-item-main">
              {item.icon}
              <span>{item.label}</span>
            </span>
            {(typeof item.badge === 'string' || (typeof item.badge === 'number' && item.badge > 0)) && (
              <span className="pa-nav-badge">{item.badge}</span>
            )}
          </a>
        ))}
      </nav>

      {superAdmin && (
        <nav aria-label="Account management" className="pa-nav-group">
          <span className="pa-nav-heading">Governance</span>
          {govItems.map((item) => (
            <a
              key={item.id}
              href={item.href}
              className={page === item.id ? 'pa-nav-item active' : 'pa-nav-item'}
              onClick={onNavigate}
            >
              <span className="pa-nav-item-main">
                {item.icon}
                <span>{item.label}</span>
              </span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

function ConsoleSkeleton({ page }: { page: Exclude<Page, PublicPage> }) {
  const meta = pageMeta[page];
  return (
    <div className="pa-layout" aria-busy="true">
      <aside className="pa-sidebar">
        <div className="pa-brand">
          <a className="pa-brand-link" href={root}>
            <span className="pa-brand-mark" aria-hidden="true">{BRAND_INITIALS}</span>
            <span className="pa-brand-text">
              <span className="pa-brand-title">{BRAND_NAME_UPPERCASE}</span>
              <span className="pa-brand-sub">DBI Platform Admin</span>
            </span>
          </a>
        </div>
        <ConsoleNav page={page} superAdmin={false} />
      </aside>
      <div className="pa-main-wrap">
        <header className="pa-topbar">
          <div className="pa-topbar-left">
            <div className="pa-crumb">
              <span>{meta.group}</span>
              <span aria-hidden="true">/</span>
              <strong>{meta.title}</strong>
            </div>
          </div>
          <div className="pa-topbar-right">
            <div className="pa-skeleton" style={{ width: '130px', height: '32px', borderRadius: '999px' }} />
          </div>
        </header>
        <main className="pa-content">
          <div className="pa-skeleton pa-skel-title" />
          <div className="pa-kpi-grid">
            <div className="pa-skeleton pa-skel-card" />
            <div className="pa-skeleton pa-skel-card" />
            <div className="pa-skeleton pa-skel-card" />
            <div className="pa-skeleton pa-skel-card" />
          </div>
          <div className="pa-card">
            <TableSkeleton rows={5} />
          </div>
        </main>
      </div>
    </div>
  );
}

function Console({ page, sponsorshipId, courseId, userId }: { page: Exclude<Page, PublicPage>; sponsorshipId?: string; courseId?: string; userId?: string }) {
  const [profile, setProfile] = useState<Profile>();
  const [call, setCall] = useState<AdminCall>();
  const [counts, setCounts] = useState<OverviewCounts>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const action = useAction();

  useEffect(() => {
    let active = true;
    void refreshAccess()
      .then(async (accessToken) => {
        let token = accessToken;
        const authenticatedCall: AdminCall = async (path, body, method) => {
          if (expiresSoon(token)) token = await refreshAccess();
          return request(path, { token, body, method });
        };
        const admin = await authenticatedCall<Profile>('/auth/me');
        if (active) {
          setCall(() => authenticatedCall);
          setProfile(admin);
          void authenticatedCall<OverviewCounts>('/overview')
            .then((summary) => {
              if (active) setCounts(summary);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (active) location.replace(root + '/login');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  if (!profile || !call) {
    return <ConsoleSkeleton page={page} />;
  }

  const superAdmin = profile.role === 'SUPER_ADMIN';
  const meta = pageMeta[page];
  const initials = `${profile.firstName?.[0] ?? ''}${profile.lastName?.[0] ?? ''}`.toUpperCase() || 'DA';

  return (
    <div className="pa-layout">
      <div className={drawerOpen ? 'pa-backdrop open' : 'pa-backdrop'} onClick={() => setDrawerOpen(false)} />
      <aside className={drawerOpen ? 'pa-sidebar open' : 'pa-sidebar'}>
        <div className="pa-brand">
          <a className="pa-brand-link" href={root} onClick={() => setDrawerOpen(false)}>
            <span className="pa-brand-mark" aria-hidden="true">{BRAND_INITIALS}</span>
            <span className="pa-brand-text">
              <span className="pa-brand-title">{BRAND_NAME_UPPERCASE}</span>
              <span className="pa-brand-sub">DBI Platform Admin</span>
            </span>
          </a>
          <button
            type="button"
            className="pa-sidebar-close"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>
        <ConsoleNav page={page} superAdmin={superAdmin} sponsorReporter={profile.role === 'SPONSOR_REPORTER'} counts={counts} onNavigate={() => setDrawerOpen(false)} />
      </aside>

      <div className="pa-main-wrap">
        <header className="pa-topbar">
          <div className="pa-topbar-left">
            <button
              type="button"
              className="pa-menu-btn"
              aria-label="Open navigation"
              onClick={() => setDrawerOpen(true)}
            >
              <MenuIcon />
            </button>
            <div className="pa-crumb">
              <span>{meta.group}</span>
              <span aria-hidden="true">/</span>
              <strong>{meta.title}</strong>
            </div>
          </div>

          <div className="pa-topbar-right">
            <div className="pa-user-chip">
              <span className="pa-avatar" aria-hidden="true">{initials}</span>
              <div className="pa-user-meta">
                <span className="pa-user-name">{profile.firstName} {profile.lastName}</span>
                <span className="pa-user-role">{superAdmin ? 'Super Admin' : profile.role === 'SPONSOR_REPORTER' ? 'Sponsor Reporter' : 'DBI Admin'}</span>
              </div>
            </div>
            <button
              type="button"
              className="pa-btn-secondary pa-btn-sm"
              disabled={action.pending}
              onClick={() =>
                void action.run(async () => {
                  await request('/auth/signout', { body: {} });
                  location.replace(root + '/login');
                })
              }
            >
              <LogOutIcon width={15} height={15} />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        <main className="pa-content">
          <Feedback {...action} />
          {page === 'home' ? (
            <div className="pa-stack">
              <Overview call={call} name={profile.firstName + ' ' + profile.lastName} />
              {superAdmin && <UserStatistics call={call} />}
            </div>
          ) : !superAdmin && (page === 'admins' || page === 'users' || page === 'audit') ? (
            <section className="pa-card">
              <h1>Access restricted</h1>
              <p className="pa-meta">This page requires the super admin role.</p>
            </section>
          ) : profile.role === 'SPONSOR_REPORTER' && !['programs', 'sponsorships', 'sponsored-talents', 'certificates', 'opportunities', 'talents'].includes(page) ? (
            <section className="pa-card">
              <h1>Access restricted</h1>
              <p className="pa-meta">Sponsor reporter accounts can only access Overview, Courses, Sponsorships, Sponsored Talents, Certificates, Opportunities, and Talents.</p>
            </section>
          ) : page === 'admins' ? (
            <AdminAccounts call={call} operatorId={profile.id} />
          ) : page === 'users' ? (
            userId ? <UserDetail call={call} id={userId} /> : <UserDirectory call={call} />
          ) : (
            <Operations
              page={page}
              call={call}
              sponsorshipId={sponsorshipId}
              courseId={courseId}
              readOnly={profile.role === 'SPONSOR_REPORTER'}
              superAdmin={superAdmin}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function expiresSoon(token: string) {
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const claims = JSON.parse(atob(payload)) as { exp: number };
  return claims.exp * 1000 < Date.now() + 15_000;
}

export default function AdminPage({ page, sponsorshipId, courseId, userId }: { page: Page; sponsorshipId?: string; courseId?: string; userId?: string }) {
  return page === 'login' || page === 'setup' || page === 'reset-password' ? (
    <AuthForm page={page} />
  ) : (
    <Console page={page} sponsorshipId={sponsorshipId} courseId={courseId} userId={userId} />
  );
}
