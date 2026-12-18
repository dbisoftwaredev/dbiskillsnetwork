'use client';

/**
 * PLAN-0029 — Controlled certificate workflow (frontend).
 *
 * API contract (backend built separately):
 *   GET    /admin/certificate-templates?programId=        -> CertificateTemplate (auto-created on first read)
 *   PATCH  /admin/certificate-templates/:id               -> CertificateTemplate
 *   GET    /admin/certificates?status=&programId=&q=&offset=&limit= -> AdminCertificate[]
 *   GET    /admin/certificates/counts?programId=          -> Record<CertificateStatus | 'ALL', number>
 *   POST   /admin/certificates/drafts                     { programId, cohortId? , userIds? } -> { createdCount, skippedCount }
 *   PATCH  /admin/certificates/:id                        { recipientName?, locationLabel?, dateRangeLabel? }
 *   POST   /admin/certificates/status                     { ids, status, reason?, emailTalents? } -> { updatedCount, skippedCount, emailedCount? }
 *   DELETE /admin/certificates/:id                        (drafts only)
 */

import { useEffect, useMemo, useState } from 'react';
import { DbiCertificateModal, type DbiCertificateData } from '../../components/dbi-certificate';
import { PageNavigation, TableSkeleton, useAdminList, useResource, type AdminCall } from './operations';
import { UserAutocomplete, type AdminUserOption } from './user-autocomplete';

export type CertificateStatus = 'DRAFT' | 'PENDING' | 'ISSUED' | 'CANCELLED';
type Tab = 'ALL' | CertificateStatus;

export type CertificateTemplate = {
  id: string;
  programId: string;
  courseTitle: string;
  heading: string;
  bodyLine: string;
  locationLabel: string | null;
  dateRangeLabel: string | null;
  issueDate: string | null;
  signatoryTitle: string;
  certificateCount?: number;
  updatedAt?: string;
};

export type AdminCertificate = {
  id: string;
  userId: string;
  email: string;
  displayName: string | null;
  recipientName: string | null;
  handle: string | null;
  programId: string | null;
  courseTitle: string;
  certificateNumber: string | null;
  certificateStatus: CertificateStatus;
  locationLabel: string | null;
  dateRangeLabel: string | null;
  issueDate: string | null;
  issuedAt: string | null;
  cancelledReason: string | null;
  updatedAt: string;
};

type ProgramOption = {
  id: string;
  title: string;
  cohorts: Array<{ id: string; startDate: string; endDate: string | null; venue?: string | null; state?: string | null; lga?: string | null }>;
};

const tabs: Array<{ key: Tab; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'ISSUED', label: 'Issued' },
  { key: 'DRAFT', label: 'Drafts' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

const statusMeta: Record<CertificateStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Draft', className: 'pa-pill pa-pill-navy' },
  PENDING: { label: 'Pending', className: 'pa-pill pa-pill-gold' },
  ISSUED: { label: 'Issued', className: 'pa-pill pa-pill-teal' },
  CANCELLED: { label: 'Cancelled', className: 'pa-pill pa-pill-danger' },
};

export function formatDateRangeForCert(startDate?: string, endDate?: string | null): string {
  if (!startDate) return '';
  const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const s = new Date(`${startDate.slice(0, 10)}T00:00:00Z`);
  if (!endDate) return Number.isNaN(s.getTime()) ? startDate : fmt.format(s);
  const e = new Date(`${endDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return `${startDate} – ${endDate}`;
  if (s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth()) {
    const monthYear = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(e);
    return `${s.getUTCDate()} – ${e.getUTCDate()} ${monthYear}`;
  }
  return `${fmt.format(s)} – ${fmt.format(e)}`;
}

function toCertificateData(template: CertificateTemplate | undefined, row?: AdminCertificate): DbiCertificateData {
  return {
    recipientName: row ? row.recipientName || row.displayName || row.email : 'Recipient Name',
    courseTitle: template?.courseTitle || row?.courseTitle || 'Course title',
    certificateTitle: template?.heading,
    bodyLine: template?.bodyLine,
    signatoryTitle: template?.signatoryTitle,
    locationLabel: row?.locationLabel || template?.locationLabel,
    dateRangeLabel: row?.dateRangeLabel || template?.dateRangeLabel,
    issueDate: row?.issueDate || template?.issueDate,
    certificateNumber: row?.certificateNumber ?? 'DBI-CERT-0000-SAMPLE',
    handle: row?.handle ?? null,
    issuer: 'Digital Bridge Institute',
  };
}

export function CertificatesWorkspace({
  call,
  readOnly = false,
  superAdmin = false,
}: {
  call: AdminCall;
  readOnly?: boolean;
  superAdmin?: boolean;
}) {
  const [programId, setProgramId] = useState('');
  const [tab, setTab] = useState<Tab>('ALL');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [emailTalents, setEmailTalents] = useState(true);
  const [preview, setPreview] = useState<{ data: DbiCertificateData; sample: boolean } | null>(null);
  const [drawer, setDrawer] = useState<AdminCertificate | null>(null);
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [confirm, setConfirm] = useState<{ status: CertificateStatus; ids: string[] } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const programs = useResource<ProgramOption[]>(call, '/programs');
  useEffect(() => {
    if (!programId && programs.data?.length) setProgramId(programs.data[0].id);
  }, [programs.data, programId]);
  const program = programs.data?.find((p) => p.id === programId);

  const template = useResource<CertificateTemplate>(call, programId ? '/certificate-templates?programId=' + programId : null);

  const params = new URLSearchParams();
  if (programId) params.set('programId', programId);
  if (tab !== 'ALL') params.set('status', tab);
  if (query.trim()) params.set('q', query.trim());
  const list = useAdminList<AdminCertificate>(call, programId ? '/certificates?' + params.toString() : null);
  const counts = useResource<Partial<Record<Tab, number>>>(call, programId ? '/certificates/counts?programId=' + programId : null);

  useEffect(() => setSelected(new Set()), [tab, programId, query, list.offset]);

  const rows = useMemo(() => list.data ?? [], [list.data]);
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someChecked = selected.size > 0 && !allChecked;

  async function refresh() {
    await Promise.all([list.reload(), counts.reload()]);
  }

  async function act(task: () => Promise<string>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setNotice(await task());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete the request.');
    } finally {
      setBusy(false);
    }
  }

  function changeStatus(status: CertificateStatus, ids: string[], reason?: string) {
    return act(async () => {
      const res = await call<{ updatedCount: number; skippedCount?: number; emailedCount?: number }>('/certificates/status', {
        ids,
        status,
        ...(reason ? { reason } : {}),
        ...(status === 'ISSUED' ? { emailTalents } : {}),
      });
      setSelected(new Set());
      setConfirm(null);
      await refresh();
      const label = statusMeta[status].label.toLowerCase();
      const emailed = status === 'ISSUED' && res.emailedCount ? `, ${res.emailedCount} emailed` : '';
      const skipped = res.skippedCount ? ` (${res.skippedCount} skipped)` : '';
      return `${res.updatedCount} certificate(s) set to ${label}${emailed}${skipped}.`;
    });
  }

  function deleteDrafts(ids: string[]) {
    if (!window.confirm(`Delete ${ids.length} draft certificate(s)?`)) return;
    void act(async () => {
      for (const id of ids) await call('/certificates/' + id, undefined, 'DELETE');
      setSelected(new Set());
      await refresh();
      return `${ids.length} draft(s) deleted.`;
    });
  }

  // Which bulk actions apply to the current selection.
  const selStatuses = new Set(selectedRows.map((r) => r.certificateStatus));
  const only = (s: CertificateStatus) => selStatuses.size === 1 && selStatuses.has(s);
  const canWrite = !readOnly;

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Certificates</h1>
          <p className="pa-page-sub">
            Every course has one certificate template. Certificates start as drafts and reach trainees only after a Super Admin issues them.
          </p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="pa-btn-secondary"
            disabled={!template.data}
            onClick={() =>
              template.data &&
              setPreview({
                data: {
                  ...toCertificateData(template.data),
                  dateRangeLabel: 'December 14 - 18, 2026',
                  issueDate: '2026-12-18',
                },
                sample: true,
              })
            }
          >
            View sample
          </button>
          {canWrite && (
            <button type="button" className="pa-btn" disabled={!programId} onClick={() => setPreparing(true)}>
              Prepare certificates
            </button>
          )}
        </div>
      </div>

      {(error || programs.error || template.error || list.error) && (
        <p role="alert" className="pa-error">{error || programs.error || template.error || list.error}</p>
      )}
      {notice && <p role="status" className="pa-status-banner">{notice}</p>}

      {/* Course + template card */}
      <section className="pa-card pa-cert-template">
        <div className="pa-cert-template-head">
          <label className="pa-cert-course-pick">
            Course
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} disabled={!programs.data}>
              {!programs.data && <option>Loading courses…</option>}
              {programs.data?.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </label>
          {canWrite && template.data && (
            <button type="button" className="pa-btn-secondary pa-btn-sm" onClick={() => setEditingTemplate(true)}>
              Edit template
            </button>
          )}
        </div>
        {!template.data ? (
          <div className="pa-skeleton" style={{ height: 64 }} />
        ) : (
          <dl className="pa-cert-template-grid">
            <div><dt>Printed title</dt><dd>{template.data.courseTitle}</dd></div>
            <div><dt>Heading</dt><dd>{template.data.heading}</dd></div>
            <div><dt>Held at</dt><dd>{template.data.locationLabel || '—'}</dd></div>
            <div><dt>Training dates</dt><dd>{template.data.dateRangeLabel || '—'}</dd></div>
            <div><dt>Issue date</dt><dd>{template.data.issueDate || '—'}</dd></div>
            <div><dt>Signatory</dt><dd>{template.data.signatoryTitle}</dd></div>
          </dl>
        )}
      </section>

      {/* Tabs + table */}
      <section className="pa-card">
        <div className="pa-cert-toolbar">
          <div className="pa-tabs" role="tablist" aria-label="Certificate status">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className={'pa-tab' + (tab === t.key ? ' active' : '')}
                onClick={() => {
                  setTab(t.key);
                  list.setOffset(0);
                }}
              >
                {t.label}
                <span className="pa-tab-count">{counts.data?.[t.key] ?? '·'}</span>
              </button>
            ))}
          </div>
          <input
            type="search"
            className="pa-cert-search"
            aria-label="Search certificates"
            placeholder="Search name, email or certificate ID"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              list.setOffset(0);
            }}
          />
        </div>

        {canWrite && selected.size > 0 && (
          <div className="pa-bulk-bar" role="toolbar" aria-label="Bulk actions">
            <strong>{selected.size} selected</strong>
            <div className="actions">
              {only('DRAFT') && (
                <>
                  <button type="button" className="pa-btn pa-btn-sm" disabled={busy} onClick={() => void changeStatus('PENDING', [...selected])}>
                    Submit for approval
                  </button>
                  <button type="button" className="pa-btn-danger pa-btn-sm" disabled={busy} onClick={() => deleteDrafts([...selected])}>
                    Delete
                  </button>
                </>
              )}
              {only('PENDING') && (
                <>
                  {superAdmin && (
                    <button type="button" className="pa-btn pa-btn-sm" disabled={busy} onClick={() => setConfirm({ status: 'ISSUED', ids: [...selected] })}>
                      Set as issued
                    </button>
                  )}
                  <button type="button" className="pa-btn-secondary pa-btn-sm" disabled={busy} onClick={() => void changeStatus('DRAFT', [...selected])}>
                    Back to draft
                  </button>
                </>
              )}
              {(superAdmin ? !selStatuses.has('CANCELLED') : !selStatuses.has('CANCELLED') && !selStatuses.has('ISSUED')) && (
                <button type="button" className="pa-btn-danger pa-btn-sm" disabled={busy} onClick={() => setConfirm({ status: 'CANCELLED', ids: [...selected] })}>
                  Cancel
                </button>
              )}
              {selStatuses.size > 1 && <span className="pa-meta">Mixed statuses — pick one tab for more actions.</span>}
              {only('PENDING') && !superAdmin && <span className="pa-meta">Only a Super Admin can issue.</span>}
              <button type="button" className="pa-btn-secondary pa-btn-sm" onClick={() => setSelected(new Set())}>
                Clear
              </button>
            </div>
          </div>
        )}

        {!list.data && !list.error ? (
          <TableSkeleton rows={6} />
        ) : !rows.length ? (
          <div className="pa-empty">
            {tab === 'ALL' ? 'No certificates for this course yet. Use Prepare certificates to create drafts.' : `No ${tabs.find((t) => t.key === tab)?.label.toLowerCase()} certificates.`}
          </div>
        ) : (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  {canWrite && (
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        aria-label="Select all on this page"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = someChecked;
                        }}
                        onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)))}
                      />
                    </th>
                  )}
                  <th>Trainee</th>
                  <th>Certificate ID</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={selected.has(row.id) ? 'selected' : undefined}>
                    {canWrite && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={'Select ' + (row.recipientName || row.email)}
                          checked={selected.has(row.id)}
                          onChange={() =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(row.id)) next.delete(row.id);
                              else next.add(row.id);
                              return next;
                            })
                          }
                        />
                      </td>
                    )}
                    <td>
                      <button type="button" className="pa-link-button" onClick={() => setDrawer(row)}>
                        <strong>{row.recipientName || row.displayName || row.email}</strong>
                      </button>
                      <div className="pa-meta">{row.email}</div>
                    </td>
                    <td><code className="pa-cert-id">{row.certificateNumber || '—'}</code></td>
                    <td>
                      <span className={statusMeta[row.certificateStatus].className}>{statusMeta[row.certificateStatus].label}</span>
                    </td>
                    <td className="pa-meta">{new Date(row.updatedAt).toLocaleDateString('en-GB')}</td>
                    <td>
                      <button
                        type="button"
                        className="pa-btn-secondary pa-btn-sm"
                        onClick={() => setPreview({ data: toCertificateData(template.data, row), sample: row.certificateStatus !== 'ISSUED' })}
                      >
                        Preview
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PageNavigation {...list} />
      </section>

      {preview && <DbiCertificateModal certificate={preview.data} sample={preview.sample} onClose={() => setPreview(null)} />}

      {editingTemplate && template.data && (
        <TemplateEditor
          call={call}
          template={template.data}
          onClose={() => setEditingTemplate(false)}
          onSaved={async () => {
            setEditingTemplate(false);
            await template.reload();
            setNotice('Template saved. All certificates for this course now use it.');
          }}
        />
      )}

      {preparing && program && (
        <PrepareDialog
          call={call}
          program={program}
          onClose={() => setPreparing(false)}
          onDone={async (msg) => {
            setPreparing(false);
            setTab('DRAFT');
            await refresh();
            setNotice(msg);
          }}
        />
      )}

      {confirm && (
        <ConfirmDialog
          status={confirm.status}
          count={confirm.ids.length}
          busy={busy}
          emailTalents={emailTalents}
          setEmailTalents={setEmailTalents}
          onCancel={() => setConfirm(null)}
          onConfirm={(reason) => void changeStatus(confirm.status, confirm.ids, reason)}
        />
      )}

      {drawer && (
        <CertificateDrawer
          call={call}
          row={drawer}
          template={template.data}
          canEdit={canWrite && (drawer.certificateStatus === 'DRAFT' || drawer.certificateStatus === 'PENDING' || (superAdmin && drawer.certificateStatus === 'ISSUED'))}
          onPreview={() => setPreview({ data: toCertificateData(template.data, drawer), sample: drawer.certificateStatus !== 'ISSUED' })}
          onClose={() => setDrawer(null)}
          onSaved={async () => {
            setDrawer(null);
            await refresh();
            setNotice('Certificate updated.');
          }}
        />
      )}
    </div>
  );
}

function TemplateEditor({
  call,
  template,
  onClose,
  onSaved,
}: {
  call: AdminCall;
  template: CertificateTemplate;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(template);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: keyof CertificateTemplate) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <div className="pa-modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit certificate template">
      <form
        method="post"
        className="pa-modal pa-modal-wide"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          void call('/certificate-templates/' + template.id, {
            courseTitle: draft.courseTitle,
            heading: draft.heading,
            bodyLine: draft.bodyLine,
            locationLabel: draft.locationLabel,
            dateRangeLabel: draft.dateRangeLabel,
            issueDate: draft.issueDate,
            signatoryTitle: draft.signatoryTitle,
          }, 'PATCH')
            .then(onSaved)
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false));
        }}
      >
        <div className="pa-card-head">
          <h2>Edit certificate template</h2>
        </div>
        {typeof template.certificateCount === 'number' && (
          <p className="pa-callout">Changes apply to all {template.certificateCount} certificate(s) for this course, including issued ones.</p>
        )}
        <div className="pa-cert-editor">
          <div className="pa-stack">
            <label>Printed course title<input required maxLength={160} value={draft.courseTitle} onChange={set('courseTitle')} /></label>
            <label>
              Heading
              <select value={draft.heading} onChange={set('heading')}>
                <option>Certificate of Attendance</option>
                <option>Certificate of Completion</option>
              </select>
            </label>
            <label>Body line<input maxLength={160} value={draft.bodyLine} onChange={set('bodyLine')} /></label>
            <label>Held at<input maxLength={200} value={draft.locationLabel ?? ''} onChange={set('locationLabel')} placeholder="Oboghoro, Delta State" /></label>
            <label>Training dates<input maxLength={120} value={draft.dateRangeLabel ?? ''} onChange={set('dateRangeLabel')} placeholder="4 – 8 January 2027" /></label>
            <label>Issue date<input type="date" value={draft.issueDate?.slice(0, 10) ?? ''} onChange={set('issueDate')} /></label>
            <label>Signatory<input maxLength={80} value={draft.signatoryTitle} onChange={set('signatoryTitle')} /></label>
          </div>
          <MiniCertificate data={toCertificateData(draft)} />
        </div>
        {error && <p role="alert" className="pa-error">{error}</p>}
        <div className="actions">
          <button type="submit" className="pa-btn" disabled={busy}>{busy ? 'Saving…' : 'Save template'}</button>
          <button type="button" className="pa-btn-secondary" onClick={onClose}>Close</button>
        </div>
      </form>
    </div>
  );
}

/** Compact live preview used inside the template editor. */
function MiniCertificate({ data }: { data: DbiCertificateData }) {
  return (
    <div className="pa-mini-cert" aria-label="Live preview">
      <div className="pa-mini-cert-inner">
        <span className="pa-mini-cert-sample">SAMPLE</span>
        <strong className="pa-mini-cert-org">Digital Bridge Institute</strong>
        <em className="pa-mini-cert-type">{data.certificateTitle}</em>
        <span className="pa-mini-cert-lead">This is to certify that</span>
        <span className="pa-mini-cert-name">{data.recipientName}</span>
        <span className="pa-mini-cert-lead">{data.bodyLine}</span>
        <strong className="pa-mini-cert-course">{data.courseTitle}</strong>
        <span className="pa-mini-cert-lead">
          {data.locationLabel ? `held at ${data.locationLabel}` : ''}
          {data.dateRangeLabel ? `, from ${data.dateRangeLabel}` : ''}
        </span>
        <div className="pa-mini-cert-foot">
          <span>{data.signatoryTitle}</span>
          <span>{data.issueDate || 'Date'}</span>
        </div>
      </div>
    </div>
  );
}

function PrepareDialog({
  call,
  program,
  onClose,
  onDone,
}: {
  call: AdminCall;
  program: ProgramOption;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<'cohort' | 'people'>('cohort');
  const [cohortId, setCohortId] = useState(program.cohorts[0]?.id ?? '');
  const [people, setPeople] = useState<AdminUserOption[]>([]);
  const [picker, setPicker] = useState<AdminUserOption | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (picker && !people.some((p) => p.id === picker.id)) setPeople((prev) => [...prev, picker]);
    if (picker) setPicker(null);
  }, [picker, people]);

  const ready = mode === 'cohort' ? !!cohortId : people.length > 0;

  return (
    <div className="pa-modal-backdrop" role="dialog" aria-modal="true" aria-label="Prepare certificates">
      <form
        method="post"
        className="pa-modal"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          void call<{ createdCount: number; skippedCount: number }>('/certificates/drafts', {
            programId: program.id,
            ...(mode === 'cohort' ? { cohortId } : { userIds: people.map((p) => p.id) }),
          })
            .then((res) => onDone(`${res.createdCount} draft(s) created${res.skippedCount ? `, ${res.skippedCount} already had a certificate` : ''}. Nothing is visible to trainees yet.`))
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false));
        }}
      >
        <div className="pa-card-head">
          <h2>Prepare certificates</h2>
        </div>
        <p className="pa-meta">
          Creates <strong>drafts</strong> for <strong>{program.title}</strong> from the course template. Trainees won’t see them until a Super Admin issues them.
        </p>
        <div className="pa-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'cohort'} className={'pa-tab' + (mode === 'cohort' ? ' active' : '')} onClick={() => setMode('cohort')}>
            Whole training session
          </button>
          <button type="button" role="tab" aria-selected={mode === 'people'} className={'pa-tab' + (mode === 'people' ? ' active' : '')} onClick={() => setMode('people')}>
            Selected trainees
          </button>
        </div>
        {mode === 'cohort' ? (
          <label>
            Training session (all approved trainees)
            <select value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
              {!program.cohorts.length && <option value="">No sessions for this course</option>}
              {program.cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatDateRangeForCert(c.startDate, c.endDate)}
                  {c.venue || c.state ? ` · ${c.venue || [c.lga, c.state].filter(Boolean).join(', ')}` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="pa-stack">
            <UserAutocomplete call={call} selected={null} onSelect={(u) => setPicker(u)} />
            {people.length > 0 && (
              <ul className="pa-chip-list">
                {people.map((p) => (
                  <li key={p.id} className="pa-chip">
                    {p.displayName || p.email}
                    <button type="button" aria-label={'Remove ' + p.email} onClick={() => setPeople((prev) => prev.filter((x) => x.id !== p.id))}>×</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {error && <p role="alert" className="pa-error">{error}</p>}
        <div className="actions">
          <button type="submit" className="pa-btn" disabled={busy || !ready}>{busy ? 'Creating…' : 'Create drafts'}</button>
          <button type="button" className="pa-btn-secondary" onClick={onClose}>Close</button>
        </div>
      </form>
    </div>
  );
}

function ConfirmDialog({
  status,
  count,
  busy,
  emailTalents,
  setEmailTalents,
  onCancel,
  onConfirm,
}: {
  status: CertificateStatus;
  count: number;
  busy: boolean;
  emailTalents: boolean;
  setEmailTalents: (value: boolean) => void;
  onCancel: () => void;
  onConfirm: (reason?: string) => void;
}) {
  const [reason, setReason] = useState('');
  const issuing = status === 'ISSUED';
  return (
    <div className="pa-modal-backdrop" role="dialog" aria-modal="true" aria-label={issuing ? 'Issue certificates' : 'Cancel certificates'}>
      <form
        method="post"
        className="pa-modal pa-modal-narrow"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(issuing ? undefined : reason.trim());
        }}
      >
        <h2>{issuing ? `Issue ${count} certificate(s)?` : `Cancel ${count} certificate(s)?`}</h2>
        {issuing ? (
          <>
            <p className="pa-meta">Trainees will see their certificate on their credentials page and the QR code will verify publicly.</p>
            <label className="pa-check">
              <input type="checkbox" checked={emailTalents} onChange={(e) => setEmailTalents(e.target.checked)} />
              Email trainees that their certificate is ready
            </label>
          </>
        ) : (
          <label>
            Reason (required)
            <textarea required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Name misspelled, re-drafting" />
          </label>
        )}
        <div className="actions">
          <button type="submit" className={issuing ? 'pa-btn' : 'pa-btn-danger'} disabled={busy || (!issuing && reason.trim().length < 3)}>
            {busy ? 'Working…' : issuing ? (emailTalents ? 'Issue & email' : 'Issue') : 'Cancel certificates'}
          </button>
          <button type="button" className="pa-btn-secondary" onClick={onCancel}>Back</button>
        </div>
      </form>
    </div>
  );
}

function CertificateDrawer({
  call,
  row,
  template,
  canEdit,
  onPreview,
  onClose,
  onSaved,
}: {
  call: AdminCall;
  row: AdminCertificate;
  template?: CertificateTemplate;
  canEdit: boolean;
  onPreview: () => void;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(row.recipientName || row.displayName || '');
  const [location, setLocation] = useState(row.locationLabel ?? '');
  const [dates, setDates] = useState(row.dateRangeLabel ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const meta = statusMeta[row.certificateStatus];

  return (
    <div className="pa-drawer-backdrop" onClick={onClose}>
      <aside className="pa-drawer" role="dialog" aria-modal="true" aria-label="Certificate details" onClick={(e) => e.stopPropagation()}>
        <div className="pa-drawer-head">
          <div>
            <h2>{row.recipientName || row.displayName || row.email}</h2>
            <div className="pa-meta">{row.email}</div>
          </div>
          <button type="button" className="pa-btn-secondary pa-btn-sm" onClick={onClose} aria-label="Close">×</button>
        </div>
        <dl className="pa-cert-template-grid">
          <div><dt>Status</dt><dd><span className={meta.className}>{meta.label}</span></dd></div>
          <div><dt>Certificate ID</dt><dd><code className="pa-cert-id">{row.certificateNumber || '—'}</code></dd></div>
          {row.issuedAt && <div><dt>Issued</dt><dd>{new Date(row.issuedAt).toLocaleDateString('en-GB')}</dd></div>}
          {row.cancelledReason && <div><dt>Cancel reason</dt><dd>{row.cancelledReason}</dd></div>}
        </dl>
        <button type="button" className="pa-btn-secondary" onClick={onPreview}>Preview certificate</button>

        {canEdit ? (
          <form
            method="post"
            className="pa-stack"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              void call('/certificates/' + row.id, {
                recipientName: name.trim(),
                locationLabel: location.trim() || null,
                dateRangeLabel: dates.trim() || null,
              }, 'PATCH')
                .then(onSaved)
                .catch((err: Error) => setError(err.message))
                .finally(() => setBusy(false));
            }}
          >
            {row.certificateStatus === 'ISSUED' && <p className="pa-callout">This certificate is issued. Changes show to the trainee immediately.</p>}
            <label>Name on certificate<input required minLength={2} maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label>
              Held at <span className="pa-meta">(blank = template: {template?.locationLabel || '—'})</span>
              <input maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} />
            </label>
            <label>
              Training dates <span className="pa-meta">(blank = template: {template?.dateRangeLabel || '—'})</span>
              <input maxLength={120} value={dates} onChange={(e) => setDates(e.target.value)} />
            </label>
            {error && <p role="alert" className="pa-error">{error}</p>}
            <button type="submit" className="pa-btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </form>
        ) : (
          <p className="pa-meta">
            {row.certificateStatus === 'ISSUED' ? 'Only a Super Admin can edit issued certificates.' : 'View only.'}
          </p>
        )}
      </aside>
    </div>
  );
}
