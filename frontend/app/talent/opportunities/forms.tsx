'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Icon } from '../../../components/ui';
import { request } from '../../../lib/client';
import { APPLICATION_STATUS_LABELS, canApply, canWithdraw, type Application, type Opportunity } from '../../../lib/opportunities';

export function ApplyForm({ opportunity, application }: { opportunity: Opportunity; application?: Application }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (application && !canApply(opportunity, application)) {
    return (
      <>
        <p className="dw-state" role="status">{APPLICATION_STATUS_LABELS[application.status]}</p>
        {application.response ? <p>{application.response}</p> : null}
        {application.status === 'ADDITIONAL_INFORMATION_REQUIRED' ? <ReplyForm applicationId={application.id} /> : null}
        {canWithdraw(application.status) ? <WithdrawForm applicationId={application.id} /> : null}
      </>
    );
  }

  async function apply(form: FormData) {
    setPending(true);
    setError(null);
    const result = await request(`/opportunities/${encodeURIComponent(opportunity.id)}/apply`, {
      method: 'POST',
      auth: true,
      body: {
        disclosureConsent: form.get('disclosureConsent') === 'on',
        ...(String(form.get('note') ?? '').trim() ? { note: String(form.get('note')).trim() } : {}),
      },
    });
    setPending(false);
    if (!result.ok) { setError(result.message); return; }
    startRefresh(() => router.refresh());
  }

  return (
    <form method="post" className="ui-form" noValidate onSubmit={(event) => { event.preventDefault(); void apply(new FormData(event.currentTarget)); }}>
      {error ? <Alert>{error}</Alert> : null}
      {application ? <p className="ui-muted">You can apply again for this role.</p> : null}
      <div className="ui-check">
        <input type="checkbox" id={`consent-${opportunity.id}`} name="disclosureConsent" required />
        <span className="ui-check-box" aria-hidden="true"><Icon name="check" size={14} /></span>
        <label htmlFor={`consent-${opportunity.id}`}>
          I agree to share my profile and verified Passport skills with the posting organization
        </label>
      </div>
      <label className="ui-field">
        <span className="ui-label">Note (optional)</span>
        <textarea name="note" className="ui-input" rows={3} maxLength={500} />
      </label>
      <button type="submit" className="ui-button ui-button-primary" disabled={pending || refreshing} aria-busy={pending || refreshing}>
        {pending || refreshing ? 'Submitting…' : 'Apply for free'} <Icon name="arrow" size={16} />
      </button>
    </form>
  );
}

function WithdrawForm({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function withdraw() {
    setPending(true);
    setError(null);
    const result = await request(`/opportunities/applications/me/${encodeURIComponent(applicationId)}/withdraw`, { method: 'PATCH', body: {}, auth: true });
    setPending(false);
    if (!result.ok) { setError(result.message); return; }
    startRefresh(() => router.refresh());
  }
  return (
    <>
      {error ? <Alert>{error}</Alert> : null}
      <button type="button" className="ui-button ui-button-ghost" onClick={withdraw} disabled={pending || refreshing} aria-busy={pending || refreshing}>
        {pending || refreshing ? 'Withdrawing…' : 'Withdraw application'}
      </button>
    </>
  );
}

function ReplyForm({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function reply(form: FormData) {
    const text = String(form.get('reply') ?? '').trim();
    if (!text) { setError('Enter the information they asked for.'); return; }
    setPending(true);
    setError(null);
    const result = await request(`/opportunities/applications/me/${encodeURIComponent(applicationId)}/reply`, {
      method: 'PATCH',
      auth: true,
      body: { reply: text },
    });
    setPending(false);
    if (!result.ok) { setError(result.message); return; }
    startRefresh(() => router.refresh());
  }
  return (
    <form method="post" className="ui-form" noValidate onSubmit={(event) => { event.preventDefault(); void reply(new FormData(event.currentTarget)); }}>
      {error ? <Alert>{error}</Alert> : null}
      <label className="ui-field">
        <span className="ui-label">Your reply</span>
        <textarea name="reply" className="ui-input" rows={3} required maxLength={1000} />
      </label>
      <button type="submit" className="ui-button ui-button-primary" disabled={pending || refreshing} aria-busy={pending || refreshing}>
        {pending || refreshing ? 'Sending…' : 'Send reply'}
      </button>
    </form>
  );
}
