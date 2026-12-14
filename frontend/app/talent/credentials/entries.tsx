'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Icon } from '../../../components/ui';
import { request } from '../../../lib/client';
import { ENTRY_KIND_LABELS, type PrivateEntry, type PrivateEntryKind } from '../../../lib/entries';

const KINDS = Object.keys(ENTRY_KIND_LABELS) as PrivateEntryKind[];

export function PrivateEntries({ entries }: { entries: PrivateEntry[] }) {
  const router = useRouter();
  const uid = useId();
  const [refreshing, startRefresh] = useTransition();
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(form: FormData) {
    const title = String(form.get('title') ?? '').trim();
    if (title.length < 2) { setError('Give this entry a title.'); return; }
    const organization = String(form.get('organization') ?? '').trim();
    const description = String(form.get('description') ?? '').trim();
    setPending(true);
    setError(null);
    const result = await request('/talent/profile/me/entries', {
      method: 'POST',
      auth: true,
      body: {
        kind: String(form.get('kind')),
        title,
        ...(organization ? { organization } : {}),
        ...(description ? { description } : {}),
      },
    });
    setPending(false);
    if (!result.ok) { setError(result.message); return; }
    setAdding(false);
    startRefresh(() => router.refresh());
  }

  async function remove(id: string) {
    setRemoving(id);
    setError(null);
    const result = await request(`/talent/profile/me/entries/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true });
    setRemoving(null);
    if (!result.ok) { setError(result.message); return; }
    startRefresh(() => router.refresh());
  }

  return (
    <section className="dw-card" aria-labelledby="private-entries-heading" aria-busy={refreshing}>
      <div className="dw-head">
        <h2 id="private-entries-heading">Private profile</h2>
        {adding ? null : (
          <button type="button" className="ui-link-button" onClick={() => { setAdding(true); setError(null); }}>
            Add private entry
          </button>
        )}
      </div>
      <p className="dw-meta">Qualifications, certifications and experience you record here stay private. Submit a certificate for DBI review to put something on your public profile.</p>
      {error ? <Alert>{error}</Alert> : null}

      {adding ? (
        <form method="post" className="ui-form" noValidate onSubmit={(event) => { event.preventDefault(); void save(new FormData(event.currentTarget)); }}>
          <div className="ui-field">
            <div className="ui-label-row"><label htmlFor={`${uid}-kind`}>Type</label></div>
            <select id={`${uid}-kind`} name="kind" className="ui-input ui-select" defaultValue="EXPERIENCE">
              {KINDS.map((kind) => <option key={kind} value={kind}>{ENTRY_KIND_LABELS[kind]}</option>)}
            </select>
          </div>
          <div className="ui-field">
            <div className="ui-label-row"><label htmlFor={`${uid}-title`}>Title</label></div>
            <input id={`${uid}-title`} name="title" className="ui-input" required maxLength={160} />
          </div>
          <div className="ui-field">
            <div className="ui-label-row"><label htmlFor={`${uid}-org`}>Organisation (optional)</label></div>
            <input id={`${uid}-org`} name="organization" className="ui-input" maxLength={160} />
          </div>
          <div className="ui-field">
            <div className="ui-label-row"><label htmlFor={`${uid}-notes`}>Notes (optional)</label></div>
            <textarea id={`${uid}-notes`} name="description" className="ui-input" rows={3} maxLength={1000} />
          </div>
          <div className="dw-actions">
            <button type="submit" className="ui-button ui-button-primary" disabled={pending || refreshing} aria-busy={pending || refreshing}>
              {pending || refreshing ? 'Saving…' : 'Save entry'} <Icon name="arrow" size={16} />
            </button>
            <button type="button" className="ui-button ui-button-ghost" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      ) : null}

      {entries.length ? (
        <ul className="ui-members">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span className="ui-member-main">
                <span className="ui-member-email">{entry.title}</span>
                <span className="ui-muted">{[ENTRY_KIND_LABELS[entry.kind], entry.organization].filter(Boolean).join(' · ')}</span>
              </span>
              <button type="button" className="ui-link-button" onClick={() => remove(entry.id)} disabled={removing === entry.id} aria-label={`Remove ${entry.title}`}>
                {removing === entry.id ? 'Removing…' : 'Remove'}
              </button>
            </li>
          ))}
        </ul>
      ) : adding ? null : (
        <p className="dw-meta">Nothing recorded yet.</p>
      )}
    </section>
  );
}
