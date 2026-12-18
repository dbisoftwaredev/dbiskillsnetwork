'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DbiCertificateModal, type DbiCertificateData } from '../../components/dbi-certificate';
import { AwardIcon, BookIcon, BriefcaseIcon, BuildingIcon, HeartIcon, UsersIcon } from './icons';
import { ImagePickerWithCrop } from './image-picker';
import { UserAutocomplete, type AdminUserOption } from './user-autocomplete';

export type OperationsPage = 'verifications' | 'rpl' | 'certificates' | 'categories' | 'programs' | 'sponsorships' | 'sponsored-talents' | 'opportunities' | 'talents' | 'audit';
export type AdminCall = <T>(path: string, body?: object, method?: string) => Promise<T>;
type Status = { error: string; busy: boolean; notice: string };
const statesUrl = '/api/v1/locations/states';
const adminRoot = '/platform-admin';

function useWork() {
  const [status, setStatus] = useState<Status>({ error: '', busy: false, notice: '' });
  async function run(task: () => Promise<void>, notice = 'Saved.') {
    setStatus({ error: '', busy: true, notice: '' });
    try {
      await task();
      setStatus({ error: '', busy: false, notice });
    } catch (error) {
      setStatus({ error: error instanceof Error ? error.message : 'Unable to complete the request.', busy: false, notice: '' });
    }
  }
  return { ...status, run };
}

export function useResource<T>(call: AdminCall, path: string | null) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((value) => value + 1);
  const reload = useCallback(async () => {
    if (path) setData(await call<T>(path));
  }, [call, path]);
  useEffect(() => {
    let current = true;
    setData(undefined);
    setError('');
    if (path) {
      void call<T>(path)
        .then((value) => {
          if (current) setData(value);
        })
        .catch((reason: Error) => {
          if (current) setError(reason.message);
        });
    }
    return () => {
      current = false;
    };
  }, [call, path, attempt]);
  return { data, error, reload, retry, loading: !!path && data === undefined && !error };
}

const pageSize = 25;

export function useAdminList<T>(call: AdminCall, path: string | null) {
  const [offset, setOffset] = useState(0);
  const separator = path?.includes('?') ? '&' : '?';
  const { data, error, reload } = useResource<T[]>(
    call,
    path ? path + separator + 'offset=' + offset + '&limit=' + (pageSize + 1) : null,
  );
  return {
    data: data?.slice(0, pageSize),
    error,
    reload,
    offset,
    setOffset,
    hasNext: (data?.length ?? 0) > pageSize,
  };
}

export function PageNavigation({
  offset,
  hasNext,
  setOffset,
}: {
  offset: number;
  hasNext: boolean;
  setOffset: (offset: number) => void;
}) {
  return (
    <nav className="pa-pagination" aria-label="List pages">
      <span className="pa-meta" aria-live="polite">
        Page {offset / pageSize + 1}
      </span>
      <div className="actions">
        <button type="button" className="pa-btn-secondary pa-btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>
          Previous page
        </button>
        <button type="button" className="pa-btn-secondary pa-btn-sm" disabled={!hasNext} onClick={() => setOffset(offset + pageSize)}>
          Next page
        </button>
      </div>
    </nav>
  );
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="pa-skel-stack" aria-busy="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="pa-skeleton pa-skel-row" />
      ))}
    </div>
  );
}

function StateMessage({ error, busy, notice }: Partial<Status>) {
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status" className="pa-status-banner">Working…</p>}
      {notice && <p role="status" className="pa-status-banner">{notice}</p>}
    </>
  );
}

function submit(
  event: FormEvent<HTMLFormElement>,
  work: ReturnType<typeof useWork>,
  task: (data: FormData) => Promise<void>,
  notice?: string,
) {
  event.preventDefault();
  const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter ?? undefined);
  void work.run(() => task(data), notice);
}

function text(data: FormData, field: string) {
  return String(data.get(field) ?? '').trim();
}

function Empty({ loading, message }: { loading: boolean; message: string }) {
  if (loading) return <TableSkeleton rows={4} />;
  return <div className="pa-empty" role="status">{message}</div>;
}

function statusPillClass(status: string) {
  if (['ACTIVE', 'APPROVED', 'VERIFIED', 'COMPLETED', 'SUBMITTED'].includes(status)) return 'pa-pill pa-pill-teal';
  if (['PENDING', 'PLEDGED', 'IN_PROGRESS', 'CONFIRMED_BY_DBI'].includes(status)) return 'pa-pill pa-pill-gold';
  if (['REJECTED', 'INACTIVE'].includes(status)) return 'pa-pill pa-pill-danger';
  return 'pa-pill pa-pill-navy';
}

type Review = {
  organizationId?: string;
  submissionId?: string;
  credentialId?: string;
  organizationName?: string;
  title?: string;
  cacRegistrationNumber?: string;
  documentName?: string;
  documentSha256?: string;
  issuer?: string;
  qualificationCode?: string;
  notes?: string;
  submittedAt: string;
  competencies?: { id: string; name: string }[];
  rplStatus?: string;
};

function ReviewQueue({ call, rpl }: { call: AdminCall; rpl: boolean }) {
  const endpoint = rpl ? '/passport/rpl-verifications' : '/organizations/verifications';
  const [reviewStatus, setReviewStatus] = useState('PENDING');
  const records = useAdminList<Review>(call, endpoint + (rpl ? '?status=' + reviewStatus : ''));
  const work = useWork();
  const [selection, setSelection] = useState<Review>();
  const [evidence, setEvidence] = useState('');
  const id = selection?.credentialId ?? selection?.organizationId;

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>{rpl ? 'RPL verifications' : 'Organization verifications'}</h1>
          <p className="pa-page-sub">
            {rpl
              ? 'Verify candidate certifications and promote mapped Passport skills.'
              : 'Review submitted CAC details and verify employer/sponsor organizations.'}
          </p>
        </div>
        {records.data && <span className="pa-pill pa-pill-gold">{records.data.length} pending on page</span>}
      </div>

      <StateMessage error={records.error} />
      <StateMessage {...work} />

      <div className="pa-split">
        <section className="pa-card">
          <div className="pa-card-head">
                        <h2>Review queue</h2>
            {rpl && <label>Status<select value={reviewStatus} onChange={event => {
              setReviewStatus(event.target.value); setSelection(undefined); setEvidence(''); records.setOffset(0);
            }}><option value="PENDING">Pending</option><option value="EVIDENCE_REQUIRED">Evidence requested</option><option value="APPROVED">Approved</option></select></label>}
          </div>
          {!records.data?.length && !records.error ? (
            <Empty loading={!records.data} message="No pending submissions." />
          ) : (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>{rpl ? 'Credential' : 'Organization'}</th>
                    <th>{rpl ? 'Issuer' : 'CAC Number'}</th>
                    <th>Submitted</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {records.data?.map((row) => {
                    const rowId = row.credentialId ?? row.organizationId;
                    const isSelected = Boolean(rowId && id === rowId);
                    return (
                      <tr key={rowId} className={isSelected ? 'selected' : undefined}>
                        <td>
                          <strong>{row.title ?? row.organizationName}</strong>
                          {row.qualificationCode && <div className="pa-meta">{row.qualificationCode}</div>}
                        </td>
                        <td>{rpl ? row.issuer ?? '—' : row.cacRegistrationNumber ?? '—'}</td>
                        <td className="pa-meta">{new Date(row.submittedAt).toLocaleDateString()}</td>
                        <td>
                          <button
                            type="button"
                            className={isSelected ? 'pa-btn-navy pa-btn-sm' : 'pa-btn-secondary pa-btn-sm'}
                            aria-label={'Review ' + (row.title ?? row.organizationName)}
                            onClick={() => {
                              setSelection(row);
                              setEvidence('');
                            }}
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <PageNavigation
            {...records}
            setOffset={(offset) => {
              setSelection(undefined);
              setEvidence('');
              records.setOffset(offset);
            }}
          />
        </section>

        <section className="pa-card" aria-label="Review submission">
          <div className="pa-card-head">
            <h2>{selection ? selection.title ?? selection.organizationName : 'Submission details'}</h2>
            {selection && <span className="pa-pill pa-pill-gold">Pending review</span>}
          </div>
          {!selection || !id ? (
            <div className="pa-empty">Select a submission from the queue to inspect documents and approve or reject.</div>
          ) : (
            <>
              <dl className="pa-dl">
                {selection.cacRegistrationNumber && (
                  <div className="pa-dl-row">
                    <dt>CAC number</dt>
                    <dd>{selection.cacRegistrationNumber}</dd>
                  </div>
                )}
                {selection.issuer && (
                  <div className="pa-dl-row">
                    <dt>Issuer</dt>
                    <dd>{selection.issuer}</dd>
                  </div>
                )}
                {selection.qualificationCode && (
                  <div className="pa-dl-row">
                    <dt>Qualification</dt>
                    <dd>{selection.qualificationCode}</dd>
                  </div>
                )}
                {selection.documentName && (
                  <div className="pa-dl-row">
                    <dt>Document</dt>
                    <dd>{selection.documentName}</dd>
                  </div>
                )}
                {selection.documentSha256 && !rpl && (
                  <div className="pa-dl-row">
                    <dt>SHA-256</dt>
                    <dd className="break-word">{selection.documentSha256}</dd>
                  </div>
                )}
                {selection.notes && (
                  <div className="pa-dl-row">
                    <dt>Notes</dt>
                    <dd>{selection.notes}</dd>
                  </div>
                )}
              </dl>

              {rpl && (
                <div className="actions">
                  <button
                    disabled={work.busy}
                    type="button"
                    className="pa-btn-secondary"
                    onClick={() =>
                      void work.run(async () => {
                        const signed = await call<{ downloadUrl: string }>(endpoint + '/' + id + '/evidence');
                        setEvidence(signed.downloadUrl);
                      }, 'Evidence link ready.')
                    }
                  >
                    Get evidence link
                  </button>
                  {evidence && (
                    <a href={evidence} target="_blank" rel="noopener noreferrer" className="pa-btn pa-btn-navy pa-btn-sm">
                      Open signed evidence in a new tab
                    </a>
                  )}
                </div>
              )}

              <form
                method="post"
                onSubmit={(event) =>
                  submit(
                    event,
                    work,
                    async (data) => {
                      const decision = text(data, 'decision');
                      const reason = text(data, 'reason');
                      if ((rpl || decision === 'REJECT') && !reason) {
                        throw new Error(rpl ? 'Enter a reason for this decision.' : 'Enter a reason before rejecting.');
                      }
                      const reviewConfirmed = ['authentic', 'ownership', 'validity', 'coverage'].every(check => data.has(check));
                      if (rpl && decision === 'APPROVE' && !reviewConfirmed) {
                        throw new Error('Confirm authenticity, ownership, validity and competency coverage before approving.');
                      }
                      const path = rpl ? endpoint + '/' + id + '/decide' : '/organizations/' + id + '/verification/decide';
                      await call(path, { decision, reason: reason || undefined, ...(rpl ? { verifiedSkillIds: data.getAll('verifiedSkillIds').map(String), reviewConfirmed: decision === 'APPROVE' ? reviewConfirmed : undefined, internalNotes: text(data, 'internalNotes') || undefined } : { submissionId: selection.submissionId }) }, 'PATCH');
                      setSelection(undefined);
                      setEvidence('');
                      await records.reload();
                    },
                    'Decision saved.',
                  )
                }
              >
                                {rpl && <>
                  {selection.rplStatus === 'PENDING' && <fieldset><legend>Approval checks</legend>
                    <label className="choice"><input type="checkbox" name="authentic" />Evidence is authentic</label>
                    <label className="choice"><input type="checkbox" name="ownership" />Evidence belongs to this trainee</label>
                    <label className="choice"><input type="checkbox" name="validity" />Credential is currently valid</label>
                    <label className="choice"><input type="checkbox" name="coverage" />I reviewed the credential’s competency coverage</label>
                  </fieldset>}
                  {Boolean(selection.competencies?.length) && <fieldset><legend>Verified competencies</legend>
                    {selection.competencies?.map(skill => <label key={skill.id} className="choice">
                      <input type="checkbox" name="verifiedSkillIds" value={skill.id} />{skill.name}
                    </label>)}
                  </fieldset>}
                  <label>Internal notes<textarea name="internalNotes" maxLength={1000} /></label>
                </>}
                <label>
                  {rpl ? 'Reason shared with applicant' : 'Decision notes'}
                  <textarea name="reason" maxLength={1000} placeholder="Required if rejecting; optional notes when approving." />
                </label>
                <div className="actions">
                                    {(!rpl || selection.rplStatus === 'PENDING') && <button disabled={work.busy} name="decision" value="APPROVE">Approve</button>}
                  {rpl && selection.rplStatus === 'PENDING' && <button disabled={work.busy} className="pa-btn-secondary" name="decision" value="REQUEST_EVIDENCE">Request evidence</button>}
                                    {(!rpl || selection.rplStatus === 'PENDING') && <button disabled={work.busy} className="pa-btn-danger" name="decision" value="REJECT">Reject</button>}
                  {rpl && selection.rplStatus === 'APPROVED' && <button disabled={work.busy} className="pa-btn-danger" name="decision" value="REVOKE">Revoke</button>}
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

type Category = { id: string; name: string; description: string; sector: string; isActive: boolean };

function CategoryFields({ row }: { row?: Category }) {
  return (
    <>
      <label>Name<input name="name" defaultValue={row?.name} required minLength={2} maxLength={120} /></label>
      <label>
        Sector
        <select name="sector" defaultValue={row?.sector ?? 'ICT'}>
          <option value="TELECOMMS">Telecoms</option>
          <option value="TECH">Technology</option>
          <option value="ICT">ICT</option>
        </select>
      </label>
      <label>Description<textarea name="description" defaultValue={row?.description} required minLength={5} maxLength={500} /></label>
    </>
  );
}

function Categories({ call }: { call: AdminCall }) {
  const rows = useResource<Category[]>(call, '/categories');
  const work = useWork();
  const [editing, setEditing] = useState<Category>();
  const [sector, setSector] = useState('');
  const filtered = rows.data?.filter((row) => !sector || row.sector === sector) ?? [];

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Categories</h1>
          <p className="pa-page-sub">Manage Telecoms, Tech, and ICT skill categories used across courses and opportunities.</p>
        </div>
      </div>

      <StateMessage error={rows.error} />
      <StateMessage {...work} />

      <div className="pa-split">
        <section className="pa-card">
          <div className="pa-card-head">
            <h2>All categories ({filtered.length})</h2>
            <label style={{ minWidth: '180px' }}>
              Filter by sector
              <select value={sector} onChange={(event) => setSector(event.target.value)}>
                <option value="">All sectors</option>
                <option value="TELECOMMS">Telecoms</option>
                <option value="TECH">Technology</option>
                <option>ICT</option>
              </select>
            </label>
          </div>
          {!rows.data && !rows.error ? (
            <TableSkeleton rows={5} />
          ) : !filtered.length ? (
            <div className="pa-empty">No categories match the selected sector.</div>
          ) : (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Sector</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.name}</strong>
                        <div className="pa-meta">{row.description}</div>
                      </td>
                      <td><span className="pa-pill pa-pill-navy">{row.sector === 'TELECOMMS' ? 'Telecoms' : row.sector}</span></td>
                      <td>
                        <span className={row.isActive ? 'pa-pill pa-pill-teal' : 'pa-pill pa-pill-danger'}>
                          {row.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <div className="actions">
                          <button
                            type="button"
                            className="pa-btn-secondary pa-btn-sm"
                            aria-label={'Edit ' + row.name}
                            onClick={() => setEditing(row)}
                          >
                            Edit
                          </button>
                          <button
                            disabled={work.busy}
                            type="button"
                            className={row.isActive ? 'pa-btn-danger pa-btn-sm' : 'pa-btn-sm'}
                            title={
                              row.isActive
                                ? 'Suspends this category for new programs/opportunities without breaking existing linked items.'
                                : 'Re-enable this category for new programs and opportunities.'
                            }
                            onClick={() =>
                              void work.run(async () => {
                                await call('/categories/' + row.id, { isActive: !row.isActive }, 'PATCH');
                                await rows.reload();
                              })
                            }
                          >
                            {row.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="pa-card">
          <div className="pa-card-head">
            <h2>{editing ? 'Edit category' : 'Add category'}</h2>
          </div>
          <form
            method="post"
            key={editing?.id ?? 'new'}
            onSubmit={(event) => {
              const form = event.currentTarget;
              submit(event, work, async (data) => {
                const payload = { name: text(data, 'name'), sector: text(data, 'sector'), description: text(data, 'description') };
                await call(editing ? '/categories/' + editing.id : '/categories', payload, editing ? 'PATCH' : 'POST');
                setEditing(undefined);
                form.reset();
                await rows.reload();
              });
            }}
          >
            <CategoryFields row={editing} />
            <div className="actions">
              <button disabled={work.busy}>Save category</button>
              {editing && (
                <button type="button" className="pa-btn-secondary" onClick={() => setEditing(undefined)}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

function CategoryChoices({ rows }: { rows: Category[] }) {
  return (
    <fieldset>
      <legend>Categories</legend>
      {rows
        .filter((row) => row.isActive)
        .map((row) => (
          <label className="choice" key={row.id}>
            <input type="checkbox" name="categoryIds" value={row.id} />
            <span>{row.name}</span>
          </label>
        ))}
    </fieldset>
  );
}

function LocationFields({
  required = false,
  defaultState,
  defaultLga,
}: {
  required?: boolean;
  defaultState?: string | null;
  defaultLga?: string | null;
}) {
  const [states, setStates] = useState<{ code: string; name: string }[]>([]);
  const [state, setState] = useState(defaultState ?? '');
  const [lgas, setLgas] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetch(statesUrl, { signal: controller.signal })
      .then(async (result) => {
        if (!result.ok) throw new Error();
        const body = (await result.json()) as { states: { code: string; name: string }[] };
        setStates(body.states);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('States could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLgas([]);
    if (state) {
      void fetch(statesUrl + '/' + encodeURIComponent(state) + '/lgas', { signal: controller.signal })
        .then(async (result) => {
          if (!result.ok) throw new Error();
          const body = (await result.json()) as { lgas: string[] };
          setLgas(body.lgas);
        })
        .catch(() => {
          if (!controller.signal.aborted) setError('Local government areas could not be loaded.');
        });
    }
    return () => controller.abort();
  }, [state]);

  return (
    <>
      <label>
        State
        <select required={required} name="state" value={state} onChange={(event) => { setError(''); setState(event.target.value); }}>
          <option value="">Select a state</option>
          {states.map((item) => (
            <option key={item.code} value={item.name}>{item.name}</option>
          ))}
        </select>
      </label>
      <label>
        Local government area
        <select key={`${state}-${lgas.length}`} name="lga" required={required} disabled={!lgas.length} defaultValue={defaultLga ?? ''}>
          <option value="">Select an LGA</option>
          {lgas.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <StateMessage error={error} />
    </>
  );
}

type Program = {
  id: string;
  slug?: string;
  title: string;
  description?: string;
  level?: string;
  imageUrl?: string | null;
  isActive?: boolean;
  categories?: { id: string; name: string }[];
  cohorts: { id: string; title: string; startDate: string; endDate?: string | null; state?: string; lga?: string; venue?: string | null; status: string; capacity?: number; eligibility?: string }[];
};

type CourseRequest = { id: string; status: string; cohort: string; name?: string; email: string; eligibility?: string; capacity: number };

function CourseRequests({ call, programs, reloadPrograms }: { call: AdminCall; programs: Program[]; reloadPrograms: () => Promise<void> }) {
  const endpoint = '/programs/enrollment-requests';
  const [cohortId, setCohortId] = useState('');
  const [current, setCurrent] = useState<CourseRequest>();
  const [approvedOnly, setApprovedOnly] = useState(false);
  const rows = useAdminList<CourseRequest>(call, endpoint + (cohortId ? '?cohortId=' + cohortId : ''));
  const selectedCohort = programs.flatMap(program => program.cohorts).find(cohort => cohort.id === cohortId);
  const seatInfo = useResource<{ capacity: number; available: number }>(call, cohortId ? '/programs/cohorts/' + cohortId + '/seats' : null);
  const work = useWork();

  async function download(format: 'csv' | 'xlsx') {
    const file = await call<Blob>(endpoint + '/export/' + cohortId + '?format=' + format + '&approvedOnly=' + approvedOnly);
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'participants.' + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="pa-card pa-stack">
      <h2>Enrollment requests and participants</h2>
      <label>Cohort<select aria-label="Filter enrollment requests by cohort" value={cohortId} onChange={event => {
        setCohortId(event.target.value); rows.setOffset(0); setCurrent(undefined);
      }}>
        <option value="">All cohorts</option>
        {programs.flatMap(program => program.cohorts.map(cohort =>
          <option key={cohort.id} value={cohort.id}>{program.title} — {cohort.title}</option>))}
      </select></label>
      <div className="actions">
        <label className="choice"><input type="checkbox" checked={approvedOnly}
          onChange={event => setApprovedOnly(event.target.checked)} />Export approved participants only</label>
        <button type="button" className="pa-btn-secondary" disabled={!cohortId || work.busy}
          onClick={() => void work.run(() => download('csv'), 'CSV downloaded.')}>Export CSV</button>
        <button type="button" className="pa-btn-secondary" disabled={!cohortId || work.busy}
          onClick={() => void work.run(() => download('xlsx'), 'XLSX downloaded.')}>Export XLSX</button>
      </div>
      <StateMessage error={rows.error} /><StateMessage {...work} />
      {!rows.data?.length && !rows.error && <Empty loading={!rows.data} message="No enrollment requests." />}
      {Boolean(rows.data?.length) && <div className="pa-table-wrap"><table className="pa-table">
        <thead><tr><th>Trainee</th><th>Cohort</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{rows.data?.map(row => <tr key={row.id}>
          <td>{row.name || row.email}</td><td>{row.cohort}</td>
          <td><span className={statusPillClass(row.status)}>{row.status === 'ENROLLED' ? 'Approved / Seat reserved' : row.status.replaceAll('_', ' ')}</span></td>
          <td>{!['COMPLETED', 'CANCELLED', 'REJECTED', 'WITHDRAWN'].includes(row.status)
            && <button type="button" className="pa-btn-secondary pa-btn-sm" onClick={() => setCurrent(row)}>Review</button>}</td>
        </tr>)}</tbody>
      </table></div>}
      <PageNavigation {...rows} />
      {cohortId && selectedCohort && (
        <form key={cohortId} method="post" onSubmit={event => submit(event, work, async data => {
          const opens = text(data, 'opens');
          const closes = text(data, 'closes');
          await call('/programs/cohorts/' + cohortId, {
            capacity: Number(text(data, 'capacity')), eligibility: text(data, 'eligibility'),
            enrollmentOpensAt: opens ? new Date(opens).toISOString() : undefined,
            enrollmentClosesAt: closes ? new Date(closes).toISOString() : undefined,
          }, 'PATCH');
          await Promise.all([seatInfo.reload(), reloadPrograms()]);
        }, 'Cohort settings saved.')}>
          <h3>Configure cohort</h3>
          {seatInfo.data && <p>{seatInfo.data.available} of {seatInfo.data.capacity} seats available.</p>}
          <label>Seat capacity<input name="capacity" type="number" min={1} max={5000}
            required defaultValue={selectedCohort.capacity ?? 50} /></label>
          <label>Eligibility requirements<textarea name="eligibility" maxLength={1000} defaultValue={selectedCohort.eligibility ?? ''} /></label>
          <label>Enrollment opens<input name="opens" type="datetime-local" /></label>
          <label>Enrollment closes<input name="closes" type="datetime-local" /></label>
          <button disabled={work.busy}>Save cohort settings</button>
        </form>
      )}
      {current && <form key={current.id} method="post" onSubmit={event => submit(event, work, async data => {
        await call(endpoint + '/' + current.id, {
          status: text(data, 'status'), reason: text(data, 'reason') || undefined,
          attendanceInstructions: text(data, 'attendanceInstructions') || undefined,
          externalLink: text(data, 'externalLink') || undefined,
          internalNotes: text(data, 'internalNotes') || undefined,
        }, 'PATCH');
        setCurrent(undefined);
        await rows.reload();
      }, 'Enrollment decision recorded.')}>
        <h3>{current.name || current.email} · {current.cohort}</h3>
        <p>Cohort capacity {current.capacity}. {current.eligibility || 'See the programme requirements.'}</p>
        <label>Decision<select name="status" required>
          <option value="">Select decision</option>
          {['ENROLLED', 'IN_PROGRESS'].includes(current.status) ? <>
            {current.status === 'ENROLLED' && <option value="IN_PROGRESS">Mark in progress</option>}
            <option value="COMPLETED">Record completion</option><option value="CANCELLED">Cancel enrollment</option>
          </> : <>
            {current.status !== 'UNDER_REVIEW' && <option value="UNDER_REVIEW">Under review</option>}
            {current.status !== 'WAITLISTED' && <option value="WAITLISTED">Waitlist</option>}
            <option value="ENROLLED">Approve and reserve seat</option><option value="REJECTED">Reject</option>
          </>}
        </select></label>
        <label>Reason shared with trainee<textarea name="reason" maxLength={1000} /></label>
        <label>Internal notes<textarea name="internalNotes" maxLength={1000} /></label>
        <label>Attendance instructions<textarea name="attendanceInstructions" maxLength={1000} /></label>
        <label>External course link<input name="externalLink" type="url" maxLength={500} /></label>
        <button disabled={work.busy}>Save decision</button>
      </form>}
    </section>
  );
}

function CourseDetail({
  call,
  courseId,
  readOnly = false,
}: {
  call: AdminCall;
  courseId: string;
  readOnly?: boolean;
}) {
  const programs = useResource<Program[]>(call, '/programs');
  const categories = useResource<Category[]>(call, readOnly ? null : '/categories');
  const work = useWork();
  const [editing, setEditing] = useState(false);
  const [editPhotoUrl, setEditPhotoUrl] = useState('');

  const course = programs.data?.find((item) => item.id === courseId);

  if (!programs.data && !programs.error) {
    return (
      <div className="pa-stack">
        <a href={adminRoot + '/courses'}>&larr; Back to courses</a>
        <TableSkeleton rows={4} />
      </div>
    );
  }

  if (programs.error || !course) {
    return (
      <div className="pa-stack">
        <a href={adminRoot + '/courses'}>&larr; Back to courses</a>
        <StateMessage error={programs.error || 'Course not found.'} />
      </div>
    );
  }

  const active = course.isActive !== false;
  const activeCohorts = course.cohorts.filter((c) => c.status === 'ACTIVE').length;
  const totalCapacity = course.cohorts.reduce((sum, c) => sum + (c.capacity ?? 0), 0);

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <a href={adminRoot + '/courses'}>&larr; Back to courses</a>
          <h1 style={{ marginTop: '0.35rem' }}>{course.title}</h1>
          <p className="pa-page-sub">Course overview, cover photo, taxonomy tags, and scheduled cohorts.</p>
        </div>
        {!readOnly && (
          <div className="actions">
            <button
              type="button"
              className="pa-btn-secondary pa-btn-sm"
              onClick={() => {
                if (editing) {
                  setEditing(false);
                } else {
                  setEditing(true);
                  setEditPhotoUrl(course.imageUrl ?? '');
                }
              }}
            >
              {editing ? 'Close editor' : 'Edit course'}
            </button>
          </div>
        )}
      </div>

      <StateMessage {...work} />

      <section className="pa-card">
        <div className="pa-course-hero">
          <div className="pa-course-media">
            {course.imageUrl ? (
              <img src={course.imageUrl} alt={course.title} className="pa-course-cover" />
            ) : (
              <div className="pa-course-cover-empty">
                <BookIcon />
                <strong>No cover photo uploaded</strong>
                <span className="pa-meta" style={{ color: 'rgba(242, 245, 250, 0.8)' }}>
                  Add a cover photo from the course editor.
                </span>
              </div>
            )}
          </div>
          <div className="pa-course-summary">
            <div className="pa-course-chips">
              <span className={active ? 'pa-pill pa-pill-teal' : 'pa-pill'}>{active ? 'Active' : 'Archived'}</span>
              {course.level && <span className="pa-pill pa-pill-navy">{course.level}</span>}
              {course.slug && <span className="pa-meta">{course.slug}</span>}
              {course.categories?.map((cat) => (
                <span key={cat.id} className="pa-pill">{cat.name}</span>
              ))}
            </div>
            <p className="pa-course-desc">
              {course.description || 'No description provided for this course yet.'}
            </p>
            <div className="pa-course-metrics">
              <div className="pa-course-metric">
                <div className="pa-course-metric-label">Scheduled cohorts</div>
                <div className="pa-course-metric-val">{course.cohorts.length}</div>
              </div>
              <div className="pa-course-metric">
                <div className="pa-course-metric-label">Active cohorts</div>
                <div className="pa-course-metric-val">{activeCohorts}</div>
              </div>
              <div className="pa-course-metric">
                <div className="pa-course-metric-label">Total seat capacity</div>
                <div className="pa-course-metric-val">{totalCapacity}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {!readOnly && editing && (
        <section className="pa-card">
          <div className="pa-card-head">
            <h2>Edit course details</h2>
          </div>
          <form
            method="post"
            onSubmit={(event) =>
              submit(
                event,
                work,
                async (data) => {
                  const categoryIds = data.getAll('categoryIds').map(String);
                  if (!categoryIds.length) throw new Error('Select at least one category.');
                  await call(
                    '/programs/' + course.id,
                    {
                      title: text(data, 'title'),
                      description: text(data, 'description'),
                      level: text(data, 'level'),
                      imageUrl: text(data, 'imageUrl'),
                      categoryIds,
                      isActive: data.has('isActive'),
                    },
                    'PATCH',
                  );
                  setEditing(false);
                  await programs.reload();
                },
                'Course updated.',
              )
            }
            key={course.id + '-' + course.title + '-' + (course.imageUrl ?? '')}
          >
            <label>Course title<input name="title" required minLength={3} maxLength={160} defaultValue={course.title} /></label>
            <label>Description<textarea name="description" required minLength={10} maxLength={1000} defaultValue={course.description ?? ''} /></label>
            <label>
              Level
              <select name="level" defaultValue={course.level ?? 'FOUNDATION'}>
                <option value="FOUNDATION">FOUNDATION</option>
                <option value="INTERMEDIATE">INTERMEDIATE</option>
                <option value="ADVANCED">ADVANCED</option>
              </select>
            </label>
            <ImagePickerWithCrop
              call={call}
              folder="courses"
              label="Course cover photo"
              value={editPhotoUrl}
              onChange={setEditPhotoUrl}
            />
            <fieldset>
              <legend>Categories</legend>
              <div className="checks">
                {(categories.data ?? []).map((cat) => (
                  <label key={cat.id} className="choice">
                    <input
                      type="checkbox"
                      name="categoryIds"
                      value={cat.id}
                      defaultChecked={course.categories?.some((item) => item.id === cat.id)}
                    />
                    <span>{cat.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="choice">
              <input type="checkbox" name="isActive" defaultChecked={active} />
              <span>Course active in catalogue</span>
            </label>
            <button disabled={work.busy}>Save course changes</button>
          </form>
        </section>
      )}

      <section className="pa-card">
        <div className="pa-card-head">
          <h2>Course details</h2>
        </div>
        <dl className="pa-dl">
          <div className="pa-dl-row"><dt>Course ID</dt><dd>{course.id}</dd></div>
          <div className="pa-dl-row"><dt>Code / Slug</dt><dd>{course.slug || '—'}</dd></div>
          <div className="pa-dl-row"><dt>Level</dt><dd>{course.level || '—'}</dd></div>
          <div className="pa-dl-row"><dt>Catalogue status</dt><dd>{active ? 'Active' : 'Archived'}</dd></div>
          <div className="pa-dl-row">
            <dt>Categories</dt>
            <dd>{course.categories?.length ? course.categories.map((c) => c.name).join(', ') : '—'}</dd>
          </div>
          <div className="pa-dl-row">
            <dt>Cover photo</dt>
            <dd>{course.imageUrl ? 'Uploaded' : 'None'}</dd>
          </div>
        </dl>
      </section>

      <section className="pa-card">
        <div className="pa-card-head">
          <h2>Scheduled cohorts ({course.cohorts.length})</h2>
        </div>
        {course.cohorts.length ? (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Cohort</th>
                  <th>Location</th>
                  <th>Start date</th>
                  <th>End date</th>
                  <th>Capacity</th>
                  <th>Eligibility</th>
                  <th>Status</th>
                  {!readOnly && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {course.cohorts.map((cohort) => (
                  <tr key={cohort.id}>
                    <td><strong>{cohort.title}</strong></td>
                    <td>{cohort.lga && cohort.state ? `${cohort.lga}, ${cohort.state}` : cohort.state || '—'}</td>
                    <td>{cohort.startDate}</td>
                    <td>{cohort.endDate || '—'}</td>
                    <td>{cohort.capacity ?? '—'}</td>
                    <td>{cohort.eligibility || '—'}</td>
                    <td><span className={statusPillClass(cohort.status)}>{cohort.status}</span></td>
                    {!readOnly && (
                      <td>
                        <button
                          type="button"
                          className="pa-btn-secondary pa-btn-sm"
                          disabled={work.busy}
                          onClick={() => {
                            if (!window.confirm('Delete cohort "' + cohort.title + '"?')) return;
                            void work.run(async () => {
                              await call('/programs/cohorts/' + cohort.id, undefined, 'DELETE');
                              await programs.reload();
                            }, 'Cohort deleted.');
                          }}
                        >
                          Delete
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty loading={false} message="No cohorts scheduled for this course yet." />
        )}
      </section>
    </div>
  );
}

function Programs({ call, courseId, readOnly = false }: { call: AdminCall; courseId?: string; readOnly?: boolean }) {
  if (courseId) return <CourseDetail call={call} courseId={courseId} readOnly={readOnly} />;
  const programs = useResource<Program[]>(call, '/programs');
  const categories = useResource<Category[]>(call, '/categories');
  const work = useWork();
  const [selected, setSelected] = useState('');
  const [editingId, setEditingId] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');

  const filteredPrograms = (programs.data ?? []).filter((row) => {
    const active = row.isActive !== false;
    if (statusFilter === 'active' && !active) return false;
    if (statusFilter === 'archived' && active) return false;
    if (categoryFilter && !row.categories?.some((c) => c.id === categoryFilter)) return false;
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      const hit = row.title.toLowerCase().includes(needle) || (row.slug?.toLowerCase().includes(needle) ?? false);
      if (!hit) return false;
    }
    return true;
  });

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Courses</h1>
          <p className="pa-page-sub">Manage courses, cover photos, categories, and scheduled regional cohorts.</p>
        </div>
      </div>

      <StateMessage error={programs.error || categories.error} />
      <StateMessage {...work} />

      {!readOnly && <CourseRequests call={call} programs={programs.data ?? []} reloadPrograms={programs.reload} />}

      <div className={readOnly ? 'pa-stack' : 'pa-split'}>
        <section className="pa-card">
          <div className="pa-card-head">
            <h2>Course catalogue ({filteredPrograms.length})</h2>
          </div>
          <div className="pa-filter-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <label style={{ flex: '1 1 200px', marginBottom: 0 }}>
              Search courses
              <input
                type="search"
                value={query}
                placeholder="Title or code"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label style={{ flex: '0 1 180px', marginBottom: 0 }}>
              Category
              <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="">All categories</option>
                {(categories.data ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </label>
            <label style={{ flex: '0 1 150px', marginBottom: 0 }}>
              Status
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | 'active' | 'archived')}>
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
            </label>
          </div>
          {!programs.data && !programs.error ? (
            <TableSkeleton rows={4} />
          ) : !filteredPrograms.length ? (
            <div className="pa-empty">No courses match your filters.</div>
          ) : (
            <div className="pa-stack">
              {filteredPrograms.map((row) => {
                const editing = editingId === row.id;
                const active = row.isActive !== false;
                return (
                  <div key={row.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: '1rem' }}>
                    <div className="pa-card-head" style={{ alignItems: 'flex-start', gap: '0.75rem', paddingBottom: '0.5rem' }}>
                      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                        {row.imageUrl && (
                          <img
                            src={row.imageUrl}
                            alt={row.title}
                            style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)', flexShrink: 0 }}
                          />
                        )}
                        <div>
                          <h3 style={{ marginBottom: '0.25rem' }}>
                            <a href={adminRoot + '/courses/' + row.id}>{row.title}</a>
                          </h3>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                            {row.slug && <span className="pa-meta">{row.slug}</span>}
                            {row.level && <span className="pa-pill pa-pill-navy">{row.level}</span>}
                            <span className={active ? 'pa-pill pa-pill-teal' : 'pa-pill'}>{active ? 'Active' : 'Archived'}</span>
                            {row.categories?.map((cat) => (
                              <span key={cat.id} className="pa-pill">{cat.name}</span>
                            ))}
                          </div>
                          {row.description && <p className="pa-meta" style={{ marginTop: '0.35rem' }}>{row.description}</p>}
                        </div>
                      </div>
                      <div className="actions" style={{ flexShrink: 0 }}>
                        <a className="pa-btn-secondary pa-btn-sm" href={adminRoot + '/courses/' + row.id}>
                          View details
                        </a>
                        {!readOnly && (
                          <>
                            <button
                              type="button"
                              className="pa-btn-secondary pa-btn-sm"
                              onClick={() => {
                                if (editing) {
                                  setEditingId('');
                                } else {
                                  setEditingId(row.id);
                                  setEditPhotoUrl(row.imageUrl ?? '');
                                }
                              }}
                            >
                              {editing ? 'Close' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              className="pa-btn-secondary pa-btn-sm"
                              disabled={work.busy}
                              onClick={() => {
                                if (!window.confirm('Remove or archive "' + row.title + '"? Unused courses are deleted; courses with enrollments or sponsorships are archived.')) return;
                                void work.run(async () => {
                                  const res = await call<{ deleted: boolean; archived: boolean }>('/programs/' + row.id, undefined, 'DELETE');
                                  if (editingId === row.id) setEditingId('');
                                  await programs.reload();
                                  if (res.archived) {
                                    window.alert('Course archived because it has existing enrollments or sponsorships.');
                                  }
                                }, 'Course updated.');
                              }}
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {!readOnly && editing && (
                      <form
                        method="post"
                        onSubmit={(event) =>
                          submit(
                            event,
                            work,
                            async (data) => {
                              const categoryIds = data.getAll('categoryIds').map(String);
                              if (!categoryIds.length) throw new Error('Select at least one category.');
                              await call(
                                '/programs/' + row.id,
                                {
                                  title: text(data, 'title'),
                                  description: text(data, 'description'),
                                  level: text(data, 'level'),
                                  imageUrl: text(data, 'imageUrl'),
                                  categoryIds,
                                  isActive: data.has('isActive'),
                                },
                                'PATCH',
                              );
                              setEditingId('');
                              await programs.reload();
                            },
                            'Course updated.',
                          )
                        }
                        key={row.id + '-' + row.title + '-' + (row.imageUrl ?? '')}
                        className="pa-card"
                        style={{ marginBottom: '0.75rem', padding: '1rem', boxShadow: 'none' }}
                      >
                        <label>Course title<input name="title" required minLength={3} maxLength={160} defaultValue={row.title} /></label>
                        <label>Description<textarea name="description" required minLength={10} maxLength={1000} defaultValue={row.description ?? ''} /></label>
                        <label>
                          Level
                          <select name="level" defaultValue={row.level ?? 'FOUNDATION'}>
                            <option value="FOUNDATION">FOUNDATION</option>
                            <option value="INTERMEDIATE">INTERMEDIATE</option>
                            <option value="ADVANCED">ADVANCED</option>
                          </select>
                        </label>
                        <ImagePickerWithCrop
                          call={call}
                          folder="courses"
                          label="Course cover photo"
                          value={editPhotoUrl}
                          onChange={setEditPhotoUrl}
                        />
                        <fieldset>
                          <legend>Categories</legend>
                          <div className="checks">
                            {(categories.data ?? []).map((cat) => (
                              <label key={cat.id} className="choice">
                                <input
                                  type="checkbox"
                                  name="categoryIds"
                                  value={cat.id}
                                  defaultChecked={row.categories?.some((item) => item.id === cat.id)}
                                />
                                <span>{cat.name}</span>
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        <label className="choice">
                          <input type="checkbox" name="isActive" defaultChecked={active} />
                          <span>Course active in catalogue</span>
                        </label>
                        <button disabled={work.busy}>Save course changes</button>
                      </form>
                    )}

                    {row.cohorts.length ? (
                      <div className="pa-table-wrap">
                        <table className="pa-table">
                          <thead>
                            <tr>
                              <th>Cohort</th>
                              <th>Location</th>
                              <th>Start date</th>
                              <th>Status</th>
                              {!readOnly && <th>Actions</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {row.cohorts.map((cohort) => (
                              <tr key={cohort.id}>
                                <td><strong>{cohort.title}</strong></td>
                                <td>{cohort.lga && cohort.state ? `${cohort.lga}, ${cohort.state}` : cohort.state || '—'}</td>
                                <td>{cohort.startDate}</td>
                                <td><span className={statusPillClass(cohort.status)}>{cohort.status}</span></td>
                                {!readOnly && (
                                  <td>
                                    <button
                                      type="button"
                                      className="pa-btn-secondary pa-btn-sm"
                                      disabled={work.busy}
                                      onClick={() => {
                                        if (!window.confirm('Delete cohort "' + cohort.title + '"?')) return;
                                        void work.run(async () => {
                                          await call('/programs/cohorts/' + cohort.id, undefined, 'DELETE');
                                          await programs.reload();
                                        }, 'Cohort deleted.');
                                      }}
                                    >
                                      Delete
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="pa-meta">No cohorts scheduled.</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {!readOnly && (
          <div className="pa-stack">
            <section className="pa-card">
              <div className="pa-card-head">
                <h2>Add a course</h2>
              </div>
              <form
                method="post"
                onSubmit={(event) =>
                  submit(event, work, async (data) => {
                    const categoryIds = data.getAll('categoryIds');
                    if (!categoryIds.length) throw new Error('Select at least one category.');
                    await call('/programs', {
                      title: text(data, 'title'),
                      description: text(data, 'description'),
                      level: text(data, 'level'),
                      imageUrl: text(data, 'imageUrl') || undefined,
                      categoryIds,
                    });
                    setNewPhotoUrl('');
                    await programs.reload();
                  }, 'Course created.')
                }
              >
                <label>Course title<input name="title" required minLength={3} maxLength={160} /></label>
                <label>Description<textarea name="description" required minLength={10} maxLength={1000} /></label>
                <label>
                  Level
                  <select name="level">
                    <option>FOUNDATION</option>
                    <option>INTERMEDIATE</option>
                    <option>ADVANCED</option>
                  </select>
                </label>
                <ImagePickerWithCrop
                  call={call}
                  folder="courses"
                  label="Course cover photo"
                  value={newPhotoUrl}
                  onChange={setNewPhotoUrl}
                />
                <CategoryChoices rows={categories.data ?? []} />
                <button disabled={work.busy}>Create course</button>
              </form>
            </section>

            <section className="pa-card">
              <div className="pa-card-head">
                <h2>Schedule a cohort</h2>
              </div>
              <form
                method="post"
                onSubmit={(event) =>
                  submit(event, work, async (data) => {
                    await call('/programs/' + selected + '/cohorts', {
                      title: text(data, 'title'),
                      startDate: text(data, 'startDate'),
                      endDate: text(data, 'endDate') || undefined,
                      state: text(data, 'state'),
                      lga: text(data, 'lga'),
                      venue: text(data, 'venue') || undefined,
                      capacity: Number(data.get('capacity')),
                      eligibility: text(data, 'eligibility') || undefined,
                      enrollmentOpensAt: text(data, 'opens') ? new Date(text(data, 'opens')).toISOString() : undefined,
                      enrollmentClosesAt: text(data, 'closes') ? new Date(text(data, 'closes')).toISOString() : undefined,
                    });
                    await programs.reload();
                  })
                }
              >
                <label>
                  Course
                  <select required value={selected} onChange={(event) => setSelected(event.target.value)}>
                    <option value="">Select a course</option>
                    {programs.data?.map((row) => (
                      <option key={row.id} value={row.id}>{row.title}</option>
                    ))}
                  </select>
                </label>
                <label>Cohort title<input name="title" required minLength={3} maxLength={160} /></label>
                <div className="pa-filter-row">
                  <label>Start date<input name="startDate" type="date" required /></label>
                  <label>End date<input name="endDate" type="date" /></label>
                </div>
                <LocationFields required />
                <div className="pa-filter-row">
                  <label>Venue<input name="venue" maxLength={200} /></label>
                  <label>Capacity<input name="capacity" type="number" defaultValue={50} min={1} max={5000} required /></label>
                  <label>Eligibility requirements<textarea name="eligibility" maxLength={1000} /></label>
                  <label>Enrollment opens<input name="opens" type="datetime-local" /></label>
                  <label>Enrollment closes<input name="closes" type="datetime-local" /></label>
                </div>
                <button disabled={work.busy}>Schedule cohort</button>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

type Shortlist = { applicants: { applicationId: string; displayName: string | null; status: string; skills: { skillId: string; name: string }[] }[] };

function Opportunities({ call, readOnly = false }: { call: AdminCall; readOnly?: boolean }) {
  const rows = useAdminList<{ id: string; title: string; type: string }>(call, '/opportunities');
  const categories = useResource<Category[]>(call, '/categories');
  const work = useWork();
  const [selection, setSelection] = useState('');
  const shortlist = useResource<Shortlist>(call, !readOnly && selection ? '/opportunities/' + selection + '/applicants' : null);

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <h1>Platform opportunities</h1>
            <span className="pa-pill pa-pill-gold">Coming soon</span>
          </div>
          <p className="pa-page-sub">Publish multi-category roles and inspect consenting applicants with verified Passport skills.</p>
        </div>
      </div>

      <StateMessage error={rows.error || categories.error || shortlist.error} />
      <StateMessage {...work} />

      <div className={readOnly ? 'pa-stack' : 'pa-split'}>
        <div className="pa-stack">
          <section className="pa-card">
            <div className="pa-card-head">
              <h2>Active opportunities</h2>
            </div>
            {!rows.data && !rows.error ? (
              <TableSkeleton rows={4} />
            ) : !rows.data?.length ? (
              <div className="pa-empty">No opportunities posted yet.</div>
            ) : (
              <div className="pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Opportunity</th>
                      <th>Type</th>
                      {!readOnly && <th>Applicants</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.data.map((row) => (
                      <tr key={row.id} className={selection === row.id ? 'selected' : undefined}>
                        <td><strong>{row.title}</strong></td>
                        <td><span className="pa-pill pa-pill-navy">{row.type}</span></td>
                        {!readOnly && (
                          <td>
                            <button
                              type="button"
                              className="pa-btn-secondary pa-btn-sm"
                              aria-label={'View applicants for ' + row.title}
                              onClick={() => setSelection(row.id)}
                            >
                              Applicants
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PageNavigation {...rows} setOffset={(offset) => { setSelection(''); rows.setOffset(offset); }} />
          </section>

          {!readOnly && (
            <section className="pa-card">
            <div className="pa-card-head">
              <h2>Applicants</h2>
            </div>
            <label>
              Opportunity
              <select value={selection} onChange={(event) => setSelection(event.target.value)}>
                <option value="">Select an opportunity</option>
                {rows.data?.map((row) => (
                  <option key={row.id} value={row.id}>{row.title}</option>
                ))}
              </select>
            </label>
            {selection && !shortlist.data && !shortlist.error ? (
              <TableSkeleton rows={3} />
            ) : selection && shortlist.data ? (
              shortlist.data.applicants.length ? (
                <div className="pa-table-wrap">
                  <table className="pa-table">
                    <thead>
                      <tr>
                        <th>Applicant</th>
                        <th>Status</th>
                        <th>Verified skills</th><th>Review</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shortlist.data.applicants.map((item) => (
                        <tr key={item.applicationId}>
                          <td><strong>{item.displayName ?? 'Applicant'}</strong></td>
                          <td><span className={statusPillClass(item.status)}>{item.status}</span></td>
                          <td>{item.skills.length > 0 ? item.skills.map((s) => s.name).join(', ') : '—'}</td>
                          <td>{!['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(item.status) && (
                            <form method="post" aria-label={'Review ' + (item.displayName ?? 'applicant')}
                              onSubmit={event => submit(event, work, async data => {
                                await call('/opportunities/' + selection + '/applicants/' + item.applicationId, {
                                  status: text(data, 'status') || undefined, response: text(data, 'response') || undefined,
                                  internalNotes: text(data, 'internalNotes') || undefined,
                                }, 'PATCH');
                                await shortlist.reload();
                              }, 'Application review saved.')}>
                              <label>Decision<select name="status"><option value="">Send response only</option>
                                <option value="UNDER_REVIEW">Under review</option>
                                <option value="ADDITIONAL_INFORMATION_REQUIRED">Request more information</option>
                                <option value="SHORTLISTED">Shortlist</option>
                                <option value="ACCEPTED">Accept</option><option value="REJECTED">Reject</option>
                              </select></label>
                              <label>Message to applicant<textarea name="response" maxLength={1000} /></label>
                              <label>Internal notes<textarea name="internalNotes" maxLength={1000} /></label>
                              <button disabled={work.busy}>Save review</button>
                            </form>
                          )}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="pa-empty">No consenting applicants.</div>
              )
            ) : null}
          </section>
          )}
        </div>

        {!readOnly && (
          <section className="pa-card">
            <div className="pa-card-head">
              <h2>Post an opportunity</h2>
            </div>
          <form
            method="post"
            onSubmit={(event) =>
              submit(event, work, async (data) => {
                const categoryIds = data.getAll('categoryIds');
                if (!categoryIds.length) throw new Error('Select at least one category.');
                await call('/opportunities', {
                  title: text(data, 'title'),
                  description: text(data, 'description'),
                  type: text(data, 'type'),
                  categoryIds,
                  state: text(data, 'state') || undefined,
                  lga: text(data, 'lga') || undefined,
                  remote: data.has('remote'),
                  eligibility: text(data, 'eligibility') || undefined,
                  allowReapplication: data.has('allowReapplication'),
                });
                await rows.reload();
              })
            }
          >
            <label>Title<input name="title" required minLength={3} maxLength={180} /></label>
                        <label>Description<textarea name="description" required minLength={10} maxLength={1500} /></label>
            <label>Eligibility<textarea name="eligibility" maxLength={1000} /></label>
            <label className="choice"><input type="checkbox" name="allowReapplication" />Allow reapplication after rejection or withdrawal</label>
            <label>
              Type
              <select name="type">
                <option>JOB</option>
                <option>INTERNSHIP</option>
                <option>APPRENTICESHIP</option>
                <option value="SPONSORED_SEAT">Sponsored seat</option>
              </select>
            </label>
            <CategoryChoices rows={categories.data ?? []} />
            <LocationFields />
            <label className="choice"><input type="checkbox" name="remote" /><span>Remote</span></label>
            <button disabled={work.busy}>Post opportunity</button>
          </form>
        </section>
        )}
      </div>
    </div>
  );
}

type Sponsor = { id: string; sponsorName: string; sponsorType?: string; status: string; amountNgn: number; isShowcase: boolean };
type Impact = Sponsor & {
  sponsorVisibilityEnabled: boolean;
  targetBeneficiaries?: number;
  targetState?: string | null;
  targetLga?: string | null;
  targetLocationLabel?: string | null;
  ageRangeLabel?: string | null;
  notes?: string | null;
  paymentReference?: string | null;
  invoiceNumber?: string | null;
  receiptNumber?: string | null;
  programs: { id: string }[];
  metrics: { enrolledCount: number | null; completedCount: number | null };
};
type Candidate = { enrollmentId: string; email: string; displayName?: string; status: string; cohortTitle: string; notes?: string | null };

function Sponsorships({
  call,
  sponsorshipId,
  readOnly = false,
  superAdmin = false,
}: {
  call: AdminCall;
  sponsorshipId?: string;
  readOnly?: boolean;
  superAdmin?: boolean;
}) {
  const [status, setStatus] = useState('');
  const rows = useAdminList<Sponsor>(call, sponsorshipId ? null : '/sponsorships' + (status ? '?status=' + status : ''));
  const path = sponsorshipId ? '/sponsorships/' + sponsorshipId : null;
  const impact = useResource<Impact>(call, path);
  const candidates = useResource<{ candidates: Candidate[] }>(call, path && path + '/candidates');
  const programs = useResource<Program[]>(call, '/programs');
  const work = useWork();
  const [selectedCandidate, setSelectedCandidate] = useState<AdminUserOption | null>(null);
  const [candidateEmail, setCandidateEmail] = useState<string | undefined>();
  const sponsor = impact.data;

  if (!path) {
    return (
      <div className="pa-stack">
        <div className="pa-page-head">
          <div>
            <h1>Sponsorships</h1>
            <p className="pa-page-sub">Confirm pledges, manage funded candidates, and monitor Legacy of Traditions and partner cohorts.</p>
          </div>
          <label style={{ minWidth: '200px' }}>
            Status
            <select value={status} onChange={(event) => { rows.setOffset(0); setStatus(event.target.value); }}>
              <option value="">All statuses</option>
              <option value="PLEDGED">Pledged</option>
              <option value="CONFIRMED_BY_DBI">Confirmed by DBI</option>
              <option value="ACTIVE">Active</option>
              <option value="COMPLETED">Completed</option>
            </select>
          </label>
        </div>

        {!readOnly && (
          <section className="pa-card">
            <h2>Create sponsorship</h2>
            <p>Record a pledge on behalf of the named sponsor.</p>
            <StateMessage {...work} />
            <form method="post" onSubmit={event => submit(event, work, async data => {
              const programIds = data.getAll('programIds').map(String);
              if (!programIds.length) throw new Error('Select at least one programme.');
              await call('/sponsorships', {
                sponsorName: text(data, 'sponsorName'), sponsorType: text(data, 'sponsorType'),
                amountNgn: Number(text(data, 'amountNgn')), targetBeneficiaries: Number(text(data, 'targetBeneficiaries')),
                targetState: text(data, 'state') || undefined, targetLga: text(data, 'lga') || undefined,
                targetLocationLabel: text(data, 'location') || undefined, ageRangeLabel: text(data, 'ageRange') || undefined,
                sponsorVisibilityEnabled: data.has('sponsorVisibilityEnabled'), programIds,
              });
              rows.setOffset(0);
              await rows.reload();
            }, 'Sponsorship pledge recorded.')}>
              <label>Sponsor name<input name="sponsorName" required minLength={2} maxLength={160} /></label>
              <label>Sponsor type<select name="sponsorType"><option>ORGANIZATION</option><option>INDIVIDUAL</option></select></label>
              <label>Pledged amount (NGN)<input name="amountNgn" type="number" min={1000} max={2147483647} required /></label>
              <label>Target beneficiaries<input name="targetBeneficiaries" type="number" min={1} max={2147483647} required /></label>
              <LocationFields />
              <label>Target location<input name="location" maxLength={160} /></label>
              <label>Target age range<input name="ageRange" maxLength={40} /></label>
              <label>Programmes<select name="programIds" multiple required>{programs.data?.map(program =>
                <option key={program.id} value={program.id}>{program.title}</option>)}</select></label>
              <label className="choice"><input type="checkbox" name="sponsorVisibilityEnabled" defaultChecked />Show sponsor name to trainees</label>
              <button disabled={work.busy}>Record pledge</button>
            </form>
          </section>
        )}

        <StateMessage error={rows.error} />

        <section className="pa-card">
          {!rows.data?.length && !rows.error ? (
            <Empty loading={!rows.data} message="No sponsorships match." />
          ) : (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Sponsor</th>
                    <th>Amount (NGN)</th>
                    <th>Status</th>
                    <th>Badge</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.data?.map((row) => (
                    <tr key={row.id}>
                      <td><strong><a href={adminRoot + '/sponsorships/' + row.id}>{row.sponsorName}</a></strong></td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(row.amountNgn)}
                      </td>
                      <td><span className={statusPillClass(row.status)}>{row.status}</span></td>
                      <td>{row.isShowcase ? <span className="pa-pill pa-pill-gold">Showcase</span> : '—'}</td>
                      <td><a className="pa-btn pa-btn-secondary pa-btn-sm" href={adminRoot + '/sponsorships/' + row.id}>Manage</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PageNavigation {...rows} />
        </section>
      </div>
    );
  }

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <p><a href={adminRoot + '/sponsorships'}>&larr; All sponsorships</a></p>
          <h1 style={{ marginTop: '0.25rem' }}>{sponsor?.sponsorName ?? 'Sponsorship'}</h1>
        </div>
        {sponsor && (
          <div className="actions">
            <span className={statusPillClass(sponsor.status)}>{sponsor.status}</span>
            <span className="pa-pill pa-pill-navy">
              {new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(sponsor.amountNgn)}
            </span>
          </div>
        )}
      </div>

      <StateMessage error={impact.error || candidates.error || programs.error} />
      <StateMessage {...work} />

      {!sponsor && !impact.error ? (
        <div className="pa-card"><TableSkeleton rows={4} /></div>
      ) : sponsor ? (
        <>
          <div className="pa-kpi-grid">
            <div className="pa-kpi-card">
              <span className="pa-kpi-label">Enrolled trainees</span>
              <span className="pa-kpi-val">{sponsor.metrics.enrolledCount ?? 'Withheld'}</span>
              <span className="pa-meta">k-anonymity threshold: 10+</span>
            </div>
            <div className="pa-kpi-card">
              <span className="pa-kpi-label">Completed trainees</span>
              <span className="pa-kpi-val">{sponsor.metrics.completedCount ?? 'Withheld'}</span>
              <span className="pa-meta">Verified cohort completions</span>
            </div>
            <div className="pa-kpi-card">
              <span className="pa-kpi-label">Candidate visibility</span>
              <span className="pa-kpi-val" style={{ fontSize: '1.25rem' }}>
                {sponsor.sponsorVisibilityEnabled ? 'Public to trainee' : 'Private'}
              </span>
              {!readOnly && (
                <button
                  type="button"
                  className="pa-btn-secondary pa-btn-sm"
                  disabled={work.busy}
                  onClick={() =>
                    void work.run(async () => {
                      await call(path + '/visibility', { sponsorVisibilityEnabled: !sponsor.sponsorVisibilityEnabled }, 'PATCH');
                      await impact.reload();
                    })
                  }
                >
                  {sponsor.sponsorVisibilityEnabled ? 'Hide sponsor name' : 'Show sponsor name'}
                </button>
              )}
            </div>
          </div>

          <div className="pa-split">
            <section className="pa-card">
              <div className="pa-card-head">
                <h2>Candidates</h2>
                {candidates.data && <span className="pa-pill pa-pill-navy">{candidates.data.candidates.length} linked</span>}
              </div>
              {!candidates.data && !candidates.error ? (
                <TableSkeleton rows={3} />
              ) : !candidates.data?.candidates.length ? (
                <Empty loading={false} message="No candidates." />
              ) : (
                <div className="pa-stack">
                  {candidates.data.candidates.map((row) => (
                    <form
                      method="post"
                      className="pa-card"
                      style={{ padding: '1rem', boxShadow: 'none' }}
                      key={row.enrollmentId}
                      onSubmit={(event) =>
                        submit(event, work, async (data) => {
                          await call(path + '/candidates/' + row.enrollmentId, { status: text(data, 'status') }, 'PATCH');
                          await Promise.all([candidates.reload(), impact.reload()]);
                        })
                      }
                    >
                      <div className="pa-card-head" style={{ paddingBottom: '0.5rem' }}>
                        <div>
                          <strong>{row.displayName ?? row.email}</strong>
                          <div className="pa-meta">{row.email} · {row.cohortTitle}</div>
                        </div>
                        <span className={statusPillClass(row.status)}>{row.status}</span>
                      </div>
                      {row.notes && <p className="pa-pill pa-pill-gold" style={{ whiteSpace: 'normal', borderRadius: '8px' }}>{row.notes}</p>}
                      {!readOnly && (
                        <div className="pa-filter-row">
                          <label>
                            Status
                            <select name="status" key={row.status} defaultValue={row.status}>
                              <option>ENROLLED</option>
                              <option>IN_PROGRESS</option>
                              <option>COMPLETED</option>
                            </select>
                          </label>
                          <button
                            disabled={work.busy}
                            className="pa-btn-secondary pa-btn-sm"
                            aria-label={'Save status for ' + (row.displayName ?? row.email)}
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </form>
                  ))}
                </div>
              )}
            </section>

            <div className="pa-stack">
              {!readOnly && superAdmin && (
                <section className="pa-card">
                  <div className="pa-card-head">
                    <h2>Edit sponsorship details</h2>
                  </div>
                  <form
                    method="post"
                    onSubmit={(event) =>
                      submit(
                        event,
                        work,
                        async (data) => {
                          const programIds = data.getAll('programIds').map(String);
                          if (!programIds.length) throw new Error('Select at least one programme.');
                          await call(
                            path,
                            {
                              sponsorName: text(data, 'sponsorName'),
                              sponsorType: text(data, 'sponsorType'),
                              amountNgn: Number(text(data, 'amountNgn')),
                              targetBeneficiaries: Number(text(data, 'targetBeneficiaries')),
                              status: text(data, 'status'),
                              targetState: text(data, 'state'),
                              targetLga: text(data, 'lga'),
                              targetLocationLabel: text(data, 'targetLocationLabel'),
                              ageRangeLabel: text(data, 'ageRangeLabel'),
                              paymentReference: text(data, 'paymentReference'),
                              notes: text(data, 'notes'),
                              sponsorVisibilityEnabled: data.has('sponsorVisibilityEnabled'),
                              isShowcase: data.has('isShowcase'),
                              programIds,
                            },
                            'PATCH',
                          );
                          await impact.reload();
                        },
                        'Sponsorship details updated.',
                      )
                    }
                    key={`${sponsor.id}-${sponsor.sponsorName}-${sponsor.amountNgn}-${sponsor.status}-${sponsor.programs.map((p) => p.id).join(',')}`}
                  >
                    <label>
                      Sponsor / title
                      <input name="sponsorName" required minLength={2} maxLength={160} defaultValue={sponsor.sponsorName} />
                    </label>
                    <label>
                      Sponsor type
                      <select name="sponsorType" defaultValue={sponsor.sponsorType ?? 'ORGANIZATION'}>
                        <option value="ORGANIZATION">ORGANIZATION</option>
                        <option value="INDIVIDUAL">INDIVIDUAL</option>
                      </select>
                    </label>
                    <label>
                      Amount (NGN)
                      <input name="amountNgn" type="number" min={1000} max={2147483647} required defaultValue={sponsor.amountNgn} />
                    </label>
                    <label>
                      Target beneficiaries
                      <input
                        name="targetBeneficiaries"
                        type="number"
                        min={1}
                        max={2147483647}
                        required
                        defaultValue={sponsor.targetBeneficiaries ?? 1}
                      />
                    </label>
                    <label>
                      Status
                      <select name="status" defaultValue={sponsor.status}>
                        <option value="PLEDGED">PLEDGED</option>
                        <option value="CONFIRMED_BY_DBI">CONFIRMED_BY_DBI</option>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="COMPLETED">COMPLETED</option>
                      </select>
                    </label>
                    <LocationFields defaultState={sponsor.targetState} defaultLga={sponsor.targetLga} />
                    <label>
                      Target location label
                      <input name="targetLocationLabel" maxLength={160} defaultValue={sponsor.targetLocationLabel ?? ''} />
                    </label>
                    <label>
                      Target age range
                      <input name="ageRangeLabel" maxLength={40} defaultValue={sponsor.ageRangeLabel ?? ''} />
                    </label>
                    <label>
                      Payment reference
                      <input name="paymentReference" maxLength={120} defaultValue={sponsor.paymentReference ?? ''} />
                    </label>
                    <label>
                      Notes
                      <textarea name="notes" maxLength={1000} defaultValue={sponsor.notes ?? ''} />
                    </label>
                    <fieldset>
                      <legend>Programmes</legend>
                      <div className="checks">
                        {programs.data?.map((program) => (
                          <label key={program.id} className="choice">
                            <input
                              type="checkbox"
                              name="programIds"
                              value={program.id}
                              defaultChecked={sponsor.programs.some((item) => item.id === program.id)}
                            />
                            <span>{program.title}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <label className="choice">
                      <input type="checkbox" name="sponsorVisibilityEnabled" defaultChecked={sponsor.sponsorVisibilityEnabled} />
                      <span>Show sponsor name to trainees</span>
                    </label>
                    <label className="choice">
                      <input type="checkbox" name="isShowcase" defaultChecked={sponsor.isShowcase} />
                      <span>Publish in public showcase</span>
                    </label>
                    <button disabled={work.busy}>Save sponsorship changes</button>
                  </form>
                </section>
              )}

              {!readOnly && sponsor.status === 'ACTIVE' && (
                <section className="pa-card">
                  <h2>Public showcase</h2>
                  <button type="button" disabled={work.busy} onClick={() => void work.run(async () => {
                    await call(path + '/showcase', { published: !sponsor.isShowcase }, 'PATCH');
                    await impact.reload();
                  })}>{sponsor.isShowcase ? 'Unpublish showcase' : 'Publish showcase'}</button>
                </section>
              )}
              {(sponsor.invoiceNumber || sponsor.receiptNumber) && (
                <section className="pa-card">
                  <h2>Billing documents</h2>
                  <dl>
                    {sponsor.invoiceNumber && <><dt>Invoice number</dt><dd>{sponsor.invoiceNumber}</dd></>}
                    {sponsor.receiptNumber && <><dt>Receipt number</dt><dd>{sponsor.receiptNumber}</dd></>}
                    {sponsor.paymentReference && <><dt>Payment reference</dt><dd>{sponsor.paymentReference}</dd></>}
                  </dl>
                </section>
              )}
              {!readOnly && sponsor.status === 'PLEDGED' && !sponsor.isShowcase && (
                <section className="pa-card">
                  <div className="pa-card-head">
                    <h2>Confirm payment received</h2>
                  </div>
                  <form
                    method="post"
                    onSubmit={(event) =>
                      submit(event, work, async (data) => {
                        await call(
                          path + '/confirm-payment',
                          { paymentReference: text(data, 'paymentReference'), notes: text(data, 'notes') || undefined },
                          'PATCH',
                        );
                        await impact.reload();
                      })
                    }
                  >
                    <label>Payment reference<input name="paymentReference" required maxLength={120} placeholder="DBI-PAY-2026-..." /></label>
                    <label>Notes<textarea name="notes" maxLength={1000} /></label>
                    <button disabled={work.busy}>Confirm payment</button>
                  </form>
                </section>
              )}

              {!readOnly && sponsor.status === 'ACTIVE' && (
                <section className="pa-card">
                  <div className="pa-card-head">
                    <h2>Nominate a candidate</h2>
                  </div>
                  <form
                    method="post"
                    onSubmit={(event) =>
                      submit(event, work, async (data) => {
                        const fallbackValue = candidateEmail?.trim();
                        const isFallbackUuid = Boolean(
                          fallbackValue && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fallbackValue),
                        );
                        const userId = selectedCandidate?.id || text(data, 'userId') || (isFallbackUuid ? fallbackValue : '');
                        if (!userId && !fallbackValue) throw new Error('Select a candidate from search or enter their email or user ID.');
                        await call(path + '/candidates', {
                          cohortId: text(data, 'cohortId'),
                          ...(userId ? { userId } : { email: fallbackValue }),
                        });
                        setSelectedCandidate(null);
                        setCandidateEmail(undefined);
                        await Promise.all([candidates.reload(), impact.reload()]);
                      })
                    }
                  >
                    <UserAutocomplete
                      call={call}
                      selected={selectedCandidate}
                      onSelect={(user, rawEmail) => {
                        setSelectedCandidate(user);
                        setCandidateEmail(rawEmail);
                      }}
                    />
                    <label>
                      Cohort
                      <select name="cohortId" required>
                        <option value="">Select a cohort</option>
                        {programs.data
                          ?.filter((row) => sponsor.programs.some((program) => program.id === row.id))
                          .flatMap((row) =>
                            row.cohorts
                              .filter((cohort) => cohort.status !== 'COMPLETED')
                              .map((cohort) => (
                                <option key={cohort.id} value={cohort.id}>
                                  {row.title} · {cohort.title}
                                </option>
                              )),
                          )}
                      </select>
                    </label>
                    <button disabled={work.busy}>Nominate candidate</button>
                  </form>
                </section>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function Overview({ call, name }: { call: AdminCall; name: string }) {
  const counts = useResource<Record<string, number>>(call, '/overview');
  const cards: Array<{ id: string; label: string; href: string; icon: ReactNode; tone?: 'gold' | 'navy' }> = [
    { id: 'signedUpTalents', label: 'Signed-up talents', href: adminRoot + '/talents', icon: <UsersIcon /> },
    { id: 'activePrograms', label: 'Active courses', href: adminRoot + '/courses', icon: <BookIcon />, tone: 'navy' },
    { id: 'pledgedSponsorships', label: 'Pledged sponsorships', href: adminRoot + '/sponsorships', icon: <HeartIcon />, tone: 'gold' },
    { id: 'activeSponsorships', label: 'Active sponsorships', href: adminRoot + '/sponsorships', icon: <HeartIcon /> },
    { id: 'organizationVerifications', label: 'Pending organization verifications', href: adminRoot + '/verifications', icon: <BuildingIcon />, tone: 'gold' },
    { id: 'rplVerifications', label: 'Pending RPL verifications', href: adminRoot + '/rpl', icon: <AwardIcon />, tone: 'gold' },
    { id: 'activeCohorts', label: 'Active cohorts', href: adminRoot + '/courses', icon: <BookIcon /> },
    { id: 'activeOpportunities', label: 'Active opportunities', href: adminRoot + '/opportunities', icon: <BriefcaseIcon />, tone: 'navy' },
  ];

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Platform Admin</h1>
          <p className="pa-page-sub">Signed in as {name}.</p>
        </div>
        <div className="actions">
          <a href={adminRoot + '/verifications'} className="pa-btn pa-btn-secondary pa-btn-sm">Review verifications</a>
          <a href={adminRoot + '/sponsorships'} className="pa-btn pa-btn-sm">Manage sponsorships</a>
        </div>
      </div>

      <StateMessage error={counts.error} />

      {!counts.data && !counts.error ? (
        <div className="pa-kpi-grid" aria-busy="true">
          {cards.map((c) => (
            <div key={c.id} className="pa-skeleton pa-skel-card" />
          ))}
        </div>
      ) : counts.data ? (
        <div className="pa-kpi-grid">
          {cards.map((card) => (
            <a key={card.id} href={card.href} className="pa-kpi-card">
              <div className="pa-kpi-top">
                <span className="pa-kpi-label">{card.label}</span>
                <span className={card.tone ? `pa-kpi-icon ${card.tone}` : 'pa-kpi-icon'}>{card.icon}</span>
              </div>
              <div className="pa-kpi-val">{counts.data?.[card.id] ?? 0}</div>
              <span className="pa-kpi-foot">Open workspace &rarr;</span>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Audit({ call }: { call: AdminCall }) {
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState({ action: '', targetType: '' });
  const filters = new URLSearchParams({ offset: String(offset), ...query });
  const rows = useResource<
    {
      id: string;
      action: string;
      targetType: string;
      targetId?: string;
      actorUserId?: string;
      actorAdminId?: string;
      actorName?: string | null;
      actorEmail?: string | null;
      metadata?: { reason?: string } | null;
      createdAt: string;
    }[]
  >(call, '/audit-logs?' + filters.toString());

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Audit log</h1>
          <p className="pa-page-sub">Traceable administrative actions and verification decisions.</p>
        </div>
      </div>

      <section className="pa-card">
        <form
          method="post"
          className="pa-filter-row"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setOffset(0);
            setQuery({ action: text(data, 'action'), targetType: text(data, 'targetType') });
          }}
        >
          <label>Action<input name="action" placeholder="e.g. SPONSORSHIP_PAYMENT_CONFIRMED" /></label>
          <label>Target type<input name="targetType" placeholder="e.g. SPONSORSHIP" /></label>
          <button>Apply filters</button>
        </form>

        <StateMessage error={rows.error} />

        {!rows.data?.length && !rows.error ? (
          <Empty loading={!rows.data} message="No audit events match." />
        ) : (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Actor</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {rows.data?.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="pa-pill pa-pill-navy">{row.action}</span>
                      {row.metadata?.reason && <div className="pa-meta break-word">{row.metadata.reason}</div>}
                    </td>
                    <td>
                      <strong>{row.targetType}</strong>
                      {row.targetId && <div className="pa-meta break-word">{row.targetId}</div>}
                    </td>
                    <td>
                      {row.actorName
                        ? `${row.actorName}${row.actorEmail ? ` (${row.actorEmail})` : ''}`
                        : row.actorEmail ?? row.actorAdminId ?? row.actorUserId ?? 'System'}
                    </td>
                    <td className="pa-meta">{new Date(row.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pa-pagination">
          <span className="pa-meta">Offset {offset}</span>
          <div className="actions">
            <button className="pa-btn-secondary pa-btn-sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>
              Previous
            </button>
            <button className="pa-btn-secondary pa-btn-sm" disabled={rows.data?.length !== 50 || offset >= 10000} onClick={() => setOffset(offset + 50)}>
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

type TalentDirectoryRow = {
  id: string;
  email: string;
  createdAt: string;
  displayName: string | null;
  state: string | null;
  lga: string | null;
  handle: string | null;
  courseCount: number;
  courses: Array<{ programId: string; programSlug: string; programTitle: string; cohortTitle: string; status: string }>;
  sponsors: Array<{ sponsorshipId: string; sponsorName: string; status: string }>;
};

function Talents({ call }: { call: AdminCall }) {
  const [query, setQuery] = useState('');
  const [sponsored, setSponsored] = useState('');
  const searchParams = new URLSearchParams();
  if (query.trim()) searchParams.set('q', query.trim());
  if (sponsored) searchParams.set('sponsored', sponsored);
  const qs = searchParams.toString();
  const list = useAdminList<TalentDirectoryRow>(call, '/talents' + (qs ? '?' + qs : ''));

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Talents</h1>
          <p>Browse registered learners, their enrolled course counts and codes, and linked sponsors.</p>
        </div>
      </div>

      <section className="pa-card">
        <div className="pa-filter-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <label style={{ flex: '1 1 240px', marginBottom: 0 }}>
            Search by name, email, or handle
            <input
              type="search"
              value={query}
              placeholder="e.g. Amina, amina@example.com, or handle"
              onChange={(event) => {
                setQuery(event.target.value);
                list.setOffset(0);
              }}
            />
          </label>
          <label style={{ flex: '0 1 220px', marginBottom: 0 }}>
            Sponsorship status
            <select
              value={sponsored}
              onChange={(event) => {
                setSponsored(event.target.value);
                list.setOffset(0);
              }}
            >
              <option value="">All talents</option>
              <option value="yes">Sponsored only</option>
              <option value="no">Unsponsored only</option>
            </select>
          </label>
        </div>

        <StateMessage error={list.error} />
        {!list.data && !list.error ? (
          <TableSkeleton rows={5} />
        ) : list.data?.length === 0 ? (
          <p className="pa-meta">No talents match the current filter.</p>
        ) : (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Talent</th>
                  <th>Location</th>
                  <th>Courses</th>
                  <th>Sponsors</th>
                </tr>
              </thead>
              <tbody>
                {list.data?.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.displayName || row.email}</strong>
                      <div className="pa-meta">{row.email}</div>
                      {row.handle && <div className="pa-meta">@{row.handle}</div>}
                    </td>
                    <td>
                      {row.lga && row.state ? `${row.lga}, ${row.state}` : row.state || row.lga || <span className="pa-meta">—</span>}
                    </td>
                    <td>
                      <div className="actions" style={{ marginBottom: row.courses.length ? '0.35rem' : 0 }}>
                        <span className={row.courseCount > 0 ? 'pa-pill pa-pill-teal' : 'pa-pill'}>
                          {row.courseCount} {row.courseCount === 1 ? 'course' : 'courses'}
                        </span>
                      </div>
                      {row.courses.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {row.courses.map((course) => (
                            <span
                              key={`${row.id}-${course.programId}-${course.cohortTitle}`}
                              className="pa-pill pa-pill-navy"
                              title={`${course.programTitle} (${course.cohortTitle} · ${course.status})`}
                            >
                              {course.programSlug}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      {row.sponsors.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {row.sponsors.map((sponsor) => (
                            <a
                              key={`${row.id}-${sponsor.sponsorshipId}`}
                              href={`${adminRoot}/sponsorships/${sponsor.sponsorshipId}`}
                              className={statusPillClass(sponsor.status)}
                              title={`Sponsorship status: ${sponsor.status}`}
                            >
                              {sponsor.sponsorName}
                            </a>
                          ))}
                        </div>
                      ) : (
                        <span className="pa-meta">Unsponsored</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PageNavigation {...list} />
      </section>
    </div>
  );
}

type SponsoredRelationRow = {
  enrollmentId: string;
  userId: string;
  email: string;
  displayName: string | null;
  sponsorshipId: string;
  sponsorName: string;
  sponsorshipStatus: string;
  programId: string;
  programSlug: string;
  programTitle: string;
  cohortId: string;
  cohortTitle: string;
  status: string;
  ageBand: string | null;
  notes: string | null;
  enrolledAt: string;
};

type BulkMatchResponse = {
  linkedCount: number;
  attachedExistingCount: number;
  skippedCount: number;
};

function SponsoredTalents({ call, readOnly = false }: { call: AdminCall; readOnly?: boolean }) {
  const [tab, setTab] = useState<'relations' | 'match'>('relations');
  const work = useWork();

  // Relations tab state
  const [relQuery, setRelQuery] = useState('');
  const [relSponsorshipId, setRelSponsorshipId] = useState('');
  const [relStatus, setRelStatus] = useState('');
  const [editing, setEditing] = useState<SponsoredRelationRow | null>(null);
  const relParams = new URLSearchParams();
  if (relQuery.trim()) relParams.set('q', relQuery.trim());
  if (relSponsorshipId) relParams.set('sponsorshipId', relSponsorshipId);
  if (relStatus) relParams.set('status', relStatus);
  const relQs = relParams.toString();
  const relations = useAdminList<SponsoredRelationRow>(call, '/sponsorships/relations' + (relQs ? '?' + relQs : ''));

  const sponsorships = useResource<Sponsor[]>(call, '/sponsorships?limit=100');
  const programs = useResource<Program[]>(call, '/programs');
  const editingSponsorshipImpact = useResource<Impact>(
    call,
    editing ? '/sponsorships/' + editing.sponsorshipId : null,
  );

  // Bulk Match tab state
  const [talentQuery, setTalentQuery] = useState('');
  const [talentSponsored, setTalentSponsored] = useState('no');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetSponsorshipId, setTargetSponsorshipId] = useState('');
  const [targetCohortId, setTargetCohortId] = useState('');
  const [bulkSummary, setBulkSummary] = useState('');
  const talentParams = new URLSearchParams();
  if (talentQuery.trim()) talentParams.set('q', talentQuery.trim());
  if (talentSponsored) talentParams.set('sponsored', talentSponsored);
  const talentQs = talentParams.toString();
  const talents = useAdminList<TalentDirectoryRow>(call, !readOnly && tab === 'match' ? '/talents' + (talentQs ? '?' + talentQs : '') : null);
  const targetImpact = useResource<Impact>(call, targetSponsorshipId ? '/sponsorships/' + targetSponsorshipId : null);

  const visibleTalentIds = (talents.data ?? []).map((row) => row.id);
  const allVisibleSelected = visibleTalentIds.length > 0 && visibleTalentIds.every((id) => selectedIds.includes(id));

  const targetCohorts = (programs.data ?? [])
    .filter((prog) => targetImpact.data?.programs.some((covered) => covered.id === prog.id))
    .flatMap((prog) =>
      prog.cohorts.map((cohort) => ({
        id: cohort.id,
        label: `${prog.title} · ${cohort.title} (${cohort.status})`,
      })),
    );

  const editingCohorts = (programs.data ?? [])
    .filter((prog) => editingSponsorshipImpact.data?.programs.some((covered) => covered.id === prog.id))
    .flatMap((prog) =>
      prog.cohorts.map((cohort) => ({
        id: cohort.id,
        label: `${prog.title} · ${cohort.title}`,
      })),
    );

  function toggleAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleTalentIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleTalentIds])));
    }
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Sponsored talents</h1>
          <p className="pa-page-sub">
            {readOnly
              ? 'View all funded Talent-to-Sponsorship assignments and enrollment progress.'
              : 'Select multiple talents to match them to a specific sponsorship, or update and unlink existing assignments.'}
          </p>
        </div>
        {!readOnly && (
          <div className="actions">
            <button
              type="button"
              className={tab === 'relations' ? 'pa-btn' : 'pa-btn-secondary'}
              onClick={() => setTab('relations')}
            >
              Manage sponsored talents
            </button>
            <button
              type="button"
              className={tab === 'match' ? 'pa-btn' : 'pa-btn-secondary'}
              onClick={() => setTab('match')}
            >
              Match talents in bulk
            </button>
          </div>
        )}
      </div>

      <StateMessage error={relations.error || talents.error || sponsorships.error || programs.error} />
      <StateMessage {...work} />
      {bulkSummary && <p role="status" className="pa-status-banner">{bulkSummary}</p>}

      {(readOnly || tab === 'relations') ? (
        <div className="pa-stack">
          {editing && !readOnly && (
            <section className="pa-card">
              <div className="pa-card-head">
                <h2>Edit assignment · {editing.displayName || editing.email}</h2>
                <button type="button" className="pa-btn-secondary pa-btn-sm" onClick={() => setEditing(null)}>
                  Close
                </button>
              </div>
              <p className="pa-meta" style={{ marginBottom: '0.75rem' }}>
                Sponsorship: <strong>{editing.sponsorName}</strong>
              </p>
              <form
                method="post"
                onSubmit={(event) =>
                  submit(
                    event,
                    work,
                    async (data) => {
                      await call(
                        '/sponsorships/' + editing.sponsorshipId + '/candidates/' + editing.enrollmentId,
                        {
                          status: text(data, 'status') || undefined,
                          cohortId: text(data, 'cohortId') || undefined,
                          ageBand: text(data, 'ageBand'),
                          notes: text(data, 'notes'),
                        },
                        'PATCH',
                      );
                      setEditing(null);
                      await relations.reload();
                    },
                    'Sponsored talent assignment updated.',
                  )
                }
                key={editing.enrollmentId + '-' + editing.status + '-' + editing.cohortId}
              >
                <div className="pa-filter-row">
                  <label>
                    Enrollment status
                    {['ENROLLED', 'IN_PROGRESS', 'COMPLETED'].includes(editing.status) ? (
                      <select name="status" defaultValue={editing.status}>
                        <option value="ENROLLED">ENROLLED</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="COMPLETED">COMPLETED</option>
                      </select>
                    ) : (
                      <input value={editing.status} disabled />
                    )}
                  </label>
                  <label>
                    Cohort
                    <select name="cohortId" defaultValue={editing.cohortId}>
                      {editingCohorts.length ? (
                        editingCohorts.map((cohort) => (
                          <option key={cohort.id} value={cohort.id}>{cohort.label}</option>
                        ))
                      ) : (
                        <option value={editing.cohortId}>{editing.programTitle} · {editing.cohortTitle}</option>
                      )}
                    </select>
                  </label>
                  <label>
                    Age band
                    <input name="ageBand" maxLength={40} placeholder="e.g. 18-24" defaultValue={editing.ageBand ?? ''} />
                  </label>
                </div>
                <label>
                  Notes
                  <textarea name="notes" maxLength={500} defaultValue={editing.notes ?? ''} />
                </label>
                <button disabled={work.busy}>Save assignment changes</button>
              </form>
            </section>
          )}

          <section className="pa-card">
            <div className="pa-filter-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
              <label style={{ flex: '1 1 220px', marginBottom: 0 }}>
                Search talent, sponsorship, or course
                <input
                  type="search"
                  value={relQuery}
                  placeholder="Name, email, sponsorship, or course"
                  onChange={(event) => {
                    setRelQuery(event.target.value);
                    relations.setOffset(0);
                  }}
                />
              </label>
              <label style={{ flex: '0 1 240px', marginBottom: 0 }}>
                Filter by sponsorship
                <select
                  value={relSponsorshipId}
                  onChange={(event) => {
                    setRelSponsorshipId(event.target.value);
                    relations.setOffset(0);
                  }}
                >
                  <option value="">All sponsorships</option>
                  {(sponsorships.data ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sponsorName} · ₦{item.amountNgn.toLocaleString('en-NG')} ({item.status})
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ flex: '0 1 180px', marginBottom: 0 }}>
                Enrollment status
                <select
                  value={relStatus}
                  onChange={(event) => {
                    setRelStatus(event.target.value);
                    relations.setOffset(0);
                  }}
                >
                  <option value="">All statuses</option>
                  <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                  <option value="ENROLLED">ENROLLED</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="COMPLETED">COMPLETED</option>
                </select>
              </label>
            </div>

            {!relations.data && !relations.error ? (
              <TableSkeleton rows={5} />
            ) : !relations.data?.length ? (
              <div className="pa-empty">No sponsored talent assignments match your filters.</div>
            ) : (
              <div className="pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Talent</th>
                      <th>Sponsorship</th>
                      <th>Course &amp; cohort</th>
                      <th>Status</th>
                      <th>Details</th>
                      {!readOnly && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {relations.data.map((row) => (
                      <tr key={row.enrollmentId}>
                        <td>
                          <strong>{row.displayName || row.email}</strong>
                          <div className="pa-meta">{row.email}</div>
                        </td>
                        <td>
                          <a href={`${adminRoot}/sponsorships/${row.sponsorshipId}`} className={statusPillClass(row.sponsorshipStatus)}>
                            {row.sponsorName}
                          </a>
                        </td>
                        <td>
                          <strong>{row.programTitle}</strong>
                          <div className="pa-meta">{row.cohortTitle}</div>
                        </td>
                        <td><span className={statusPillClass(row.status)}>{row.status}</span></td>
                        <td>
                          {row.ageBand && <span className="pa-pill">{row.ageBand}</span>}
                          {row.notes && <div className="pa-meta" style={{ maxWidth: 260 }}>{row.notes}</div>}
                          {!row.ageBand && !row.notes && <span className="pa-meta">—</span>}
                        </td>
                        {!readOnly && (
                          <td>
                            <div className="actions">
                              <button
                                type="button"
                                className="pa-btn-secondary pa-btn-sm"
                                onClick={() => setEditing(row)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="pa-btn-secondary pa-btn-sm"
                                disabled={work.busy}
                                onClick={() => {
                                  if (!window.confirm('Unlink ' + (row.displayName || row.email) + ' from "' + row.sponsorName + '"? Their course enrollment record will remain intact.')) return;
                                  void work.run(async () => {
                                    await call('/sponsorships/' + row.sponsorshipId + '/candidates/' + row.enrollmentId, undefined, 'DELETE');
                                    if (editing?.enrollmentId === row.enrollmentId) setEditing(null);
                                    await relations.reload();
                                  }, 'Talent unlinked from sponsorship.');
                                }}
                              >
                                Unlink
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PageNavigation {...relations} />
          </section>
        </div>
      ) : (
        <div className="pa-stack">
          {selectedIds.length > 0 && (
            <section className="pa-card" style={{ borderColor: 'var(--teal)', background: 'rgba(18, 143, 138, 0.05)' }}>
              <div className="pa-card-head" style={{ paddingBottom: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <span className="pa-pill pa-pill-teal">{selectedIds.length} talent{selectedIds.length === 1 ? '' : 's'} selected</span>
                  <button type="button" className="pa-btn-secondary pa-btn-sm" onClick={() => setSelectedIds([])}>
                    Clear selection
                  </button>
                </div>
              </div>
              <form
                method="post"
                onSubmit={(event) =>
                  submit(
                    event,
                    work,
                    async (data) => {
                      if (!targetSponsorshipId) throw new Error('Choose a target sponsorship.');
                      if (!targetCohortId) throw new Error('Choose a cohort covered by the selected sponsorship.');
                      const res = await call<BulkMatchResponse>(
                        '/sponsorships/' + targetSponsorshipId + '/candidates/bulk',
                        {
                          cohortId: targetCohortId,
                          userIds: selectedIds,
                          ageBand: text(data, 'ageBand') || undefined,
                          notes: text(data, 'notes') || undefined,
                        },
                      );
                      setSelectedIds([]);
                      setBulkSummary(
                        `Bulk match complete: ${res.linkedCount} newly linked, ${res.attachedExistingCount} attached to existing enrollments, ${res.skippedCount} skipped.`,
                      );
                      await Promise.all([talents.reload(), relations.reload()]);
                    },
                    'Selected talents matched to sponsorship.',
                  )
                }
              >
                <div className="pa-filter-row">
                  <label>
                    Target sponsorship
                    <select
                      required
                      value={targetSponsorshipId}
                      onChange={(event) => {
                        setTargetSponsorshipId(event.target.value);
                        setTargetCohortId('');
                      }}
                    >
                      <option value="">Select a sponsorship</option>
                      {(sponsorships.data ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.sponsorName} · ₦{item.amountNgn.toLocaleString('en-NG')} ({item.status})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Cohort
                    <select
                      required
                      disabled={!targetSponsorshipId || !targetCohorts.length}
                      value={targetCohortId}
                      onChange={(event) => setTargetCohortId(event.target.value)}
                    >
                      <option value="">
                        {!targetSponsorshipId
                          ? 'Select a sponsorship first'
                          : targetCohorts.length
                            ? 'Select a cohort'
                            : 'No cohorts under this sponsorship'}
                      </option>
                      {targetCohorts.map((cohort) => (
                        <option key={cohort.id} value={cohort.id}>{cohort.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Age band (optional)
                    <input name="ageBand" maxLength={40} placeholder="e.g. 18-24" />
                  </label>
                </div>
                <label>
                  Notes (optional)
                  <input name="notes" maxLength={500} placeholder="Batch note for these sponsored seats" />
                </label>
                <button disabled={work.busy || !targetSponsorshipId || !targetCohortId}>
                  Match {selectedIds.length} talent{selectedIds.length === 1 ? '' : 's'} to sponsorship
                </button>
              </form>
            </section>
          )}

          <section className="pa-card">
            <div className="pa-filter-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
              <label style={{ flex: '1 1 240px', marginBottom: 0 }}>
                Search talents to select
                <input
                  type="search"
                  value={talentQuery}
                  placeholder="Name, email, or @handle"
                  onChange={(event) => {
                    setTalentQuery(event.target.value);
                    talents.setOffset(0);
                  }}
                />
              </label>
              <label style={{ flex: '0 1 220px', marginBottom: 0 }}>
                Current sponsorship status
                <select
                  value={talentSponsored}
                  onChange={(event) => {
                    setTalentSponsored(event.target.value);
                    talents.setOffset(0);
                  }}
                >
                  <option value="no">Unsponsored only</option>
                  <option value="">All talents</option>
                  <option value="yes">Already sponsored</option>
                </select>
              </label>
            </div>

            {!talents.data && !talents.error ? (
              <TableSkeleton rows={5} />
            ) : !talents.data?.length ? (
              <div className="pa-empty">No talents match your filter.</div>
            ) : (
              <div className="pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th style={{ width: '2.5rem' }}>
                        <input
                          type="checkbox"
                          aria-label="Select all visible talents"
                          checked={allVisibleSelected}
                          onChange={toggleAllVisible}
                        />
                      </th>
                      <th>Talent</th>
                      <th>Location</th>
                      <th>Courses</th>
                      <th>Existing sponsorships</th>
                    </tr>
                  </thead>
                  <tbody>
                    {talents.data.map((row) => {
                      const checkedRow = selectedIds.includes(row.id);
                      return (
                        <tr key={row.id} className={checkedRow ? 'selected' : undefined}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={'Select ' + (row.displayName || row.email)}
                              checked={checkedRow}
                              onChange={() => toggleOne(row.id)}
                            />
                          </td>
                          <td>
                            <strong>{row.displayName || row.email}</strong>
                            <div className="pa-meta">{row.email}</div>
                            {row.handle && <div className="pa-meta">@{row.handle}</div>}
                          </td>
                          <td>
                            {row.lga && row.state ? `${row.lga}, ${row.state}` : row.state || row.lga || <span className="pa-meta">—</span>}
                          </td>
                          <td>
                            <span className={row.courseCount > 0 ? 'pa-pill pa-pill-teal' : 'pa-pill'}>
                              {row.courseCount} {row.courseCount === 1 ? 'course' : 'courses'}
                            </span>
                          </td>
                          <td>
                            {row.sponsors.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                {row.sponsors.map((sp) => (
                                  <span key={sp.sponsorshipId} className={statusPillClass(sp.status)}>{sp.sponsorName}</span>
                                ))}
                              </div>
                            ) : (
                              <span className="pa-meta">Unsponsored</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <PageNavigation {...talents} />
          </section>
        </div>
      )}
    </div>
  );
}

type AdminCertificateRow = {
  id: string;
  userId: string;
  displayName: string | null;
  email: string;
  handle: string | null;
  title: string;
  certificateNumber: string | null;
  certificateTitle: string | null;
  issuer: string;
  locationLabel: string | null;
  dateRangeLabel: string | null;
  issueDate: string | null;
  rplStatus: string;
  publicVisible: boolean;
  createdAt: string;
};

function formatDateRangeForCert(startDate?: string, endDate?: string | null): string {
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

function Certificates({ call, readOnly = false }: { call: AdminCall; readOnly?: boolean }) {
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState<DbiCertificateData | null>(null);
  const [selectedCohortId, setSelectedCohortId] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [dateRangeLabel, setDateRangeLabel] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedUser, setSelectedUser] = useState<AdminUserOption | null>(null);
  const [issueNotice, setIssueNotice] = useState('');
  const work = useWork();

  const qs = query.trim() ? '?q=' + encodeURIComponent(query.trim()) : '';
  const list = useAdminList<AdminCertificateRow>(call, '/certificates' + qs);
  const programs = useResource<Program[]>(call, !readOnly ? '/programs' : null);

  const cohortOptions = (programs.data ?? []).flatMap((prog) =>
    prog.cohorts.map((cohort) => ({
      cohortId: cohort.id,
      courseTitle: prog.title,
      location: cohort.venue || (cohort.lga && cohort.state ? `${cohort.lga}, ${cohort.state}` : cohort.state || ''),
      dateRange: formatDateRangeForCert(cohort.startDate, cohort.endDate),
      endDate: cohort.endDate || cohort.startDate,
      dropdownLabel: `${prog.title} (${formatDateRangeForCert(cohort.startDate, cohort.endDate)})`,
    })),
  );

  return (
    <div className="pa-stack">
      <div className="pa-page-head">
        <div>
          <h1>Certificates</h1>
          <p className="pa-page-sub">
            {readOnly
              ? 'View auto-generated Digital Bridge Institute certificates issued to learners.'
              : 'Auto-issue official Digital Bridge Institute certificates for completed courses and view or print them.'}
          </p>
        </div>
      </div>

      <StateMessage error={list.error || programs.error} />
      <StateMessage {...work} />
      {issueNotice && <p role="status" className="pa-status-banner">{issueNotice}</p>}

      <div className={readOnly ? 'pa-stack' : 'pa-split'}>
        <section className="pa-card">
          <div className="pa-card-head">
            <h2>Issued certificates</h2>
          </div>
          <label style={{ marginBottom: '1rem' }}>
            Search by trainee, course title, or certificate ID
            <input
              type="search"
              value={query}
              placeholder="e.g. Timi Paul, Digital Entrepreneurship, or DBI-CERT-..."
              onChange={(event) => {
                setQuery(event.target.value);
                list.setOffset(0);
              }}
            />
          </label>

          {!list.data && !list.error ? (
            <TableSkeleton rows={5} />
          ) : !list.data?.length ? (
            <div className="pa-empty">No certificates issued yet.</div>
          ) : (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Trainee</th>
                    <th>Course &amp; training details</th>
                    <th>Certificate ID</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.displayName || row.email}</strong>
                        <div className="pa-meta">{row.email}</div>
                      </td>
                      <td>
                        <strong>{row.title}</strong>
                        {(row.locationLabel || row.dateRangeLabel) && (
                          <div className="pa-meta">
                            {[row.locationLabel, row.dateRangeLabel].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="pa-pill pa-pill-teal">{row.certificateNumber || 'Verified RPL'}</span>
                        {row.issueDate && <div className="pa-meta">Issued {row.issueDate}</div>}
                      </td>
                      <td>
                        <div className="actions">
                          <button
                            type="button"
                            className="pa-btn-secondary pa-btn-sm"
                            onClick={() =>
                              setViewing({
                                certificateNumber: row.certificateNumber,
                                certificateTitle: row.certificateTitle,
                                recipientName: row.displayName || row.email,
                                courseTitle: row.title,
                                locationLabel: row.locationLabel,
                                dateRangeLabel: row.dateRangeLabel,
                                issueDate: row.issueDate,
                                issuer: row.issuer,
                                handle: row.handle,
                              })
                            }
                          >
                            View certificate
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              className="pa-btn-secondary pa-btn-sm"
                              disabled={work.busy}
                              onClick={() => {
                                if (!window.confirm('Revoke certificate for ' + (row.displayName || row.email) + '?')) return;
                                void work.run(async () => {
                                  await call('/certificates/' + row.id, undefined, 'DELETE');
                                  await list.reload();
                                }, 'Certificate revoked.');
                              }}
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PageNavigation {...list} />
        </section>

        {!readOnly && (
          <section className="pa-card">
            <div className="pa-card-head">
              <h2>Issue certificates</h2>
            </div>
            <p className="pa-meta" style={{ marginBottom: '0.75rem' }}>
              Certificates display the course title, location, and training dates (cohort names are never printed).
            </p>
            <form
              method="post"
              onSubmit={(event) =>
                submit(
                  event,
                  work,
                  async (data) => {
                    if (!selectedCohortId && !selectedUser) {
                      throw new Error('Choose an enrolled course cohort or select an individual trainee.');
                    }
                    const res = await call<{ issuedCount: number; skippedCount: number }>('/certificates/issue', {
                      title: courseTitle.trim(),
                      certificateTitle: text(data, 'certificateTitle') || 'Certificate of Attendance',
                      locationLabel: locationLabel.trim(),
                      dateRangeLabel: dateRangeLabel.trim(),
                      issueDate,
                      ...(selectedCohortId ? { cohortId: selectedCohortId } : {}),
                      ...(selectedUser ? { userIds: [selectedUser.id] } : {}),
                    });
                    setIssueNotice(`Issued ${res.issuedCount} certificate(s) (${res.skippedCount} already issued).`);
                    setSelectedUser(null);
                    await list.reload();
                  },
                  'Certificates issued.',
                )
              }
            >
              <label>
                Target enrolled trainees by course (optional)
                <select
                  value={selectedCohortId}
                  onChange={(event) => {
                    const nextId = event.target.value;
                    setSelectedCohortId(nextId);
                    const picked = cohortOptions.find((opt) => opt.cohortId === nextId);
                    if (picked) {
                      setCourseTitle(picked.courseTitle);
                      setLocationLabel(picked.location);
                      setDateRangeLabel(picked.dateRange);
                      if (picked.endDate) setIssueDate(picked.endDate.slice(0, 10));
                    }
                  }}
                >
                  <option value="">Select a course / training session</option>
                  {cohortOptions.map((opt) => (
                    <option key={opt.cohortId} value={opt.cohortId}>{opt.dropdownLabel}</option>
                  ))}
                </select>
              </label>

              <UserAutocomplete
                call={call}
                selected={selectedUser}
                onSelect={(user) => setSelectedUser(user)}
              />

              <label>
                Certificate heading
                <select name="certificateTitle" defaultValue="Certificate of Attendance">
                  <option value="Certificate of Attendance">Certificate of Attendance</option>
                  <option value="Certificate of Completion">Certificate of Completion</option>
                </select>
              </label>
              <label>
                Course title (printed on certificate)
                <input
                  name="title"
                  required
                  minLength={3}
                  maxLength={160}
                  value={courseTitle}
                  onChange={(event) => setCourseTitle(event.target.value)}
                  placeholder="DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY"
                />
              </label>
              <label>
                Training location (printed on certificate)
                <input
                  name="locationLabel"
                  required
                  minLength={2}
                  maxLength={200}
                  value={locationLabel}
                  onChange={(event) => setLocationLabel(event.target.value)}
                  placeholder="Oboghoro, Delta State"
                />
              </label>
              <label>
                Date of training (printed on certificate)
                <input
                  name="dateRangeLabel"
                  required
                  minLength={2}
                  maxLength={120}
                  value={dateRangeLabel}
                  onChange={(event) => setDateRangeLabel(event.target.value)}
                  placeholder="4 – 8 January 2027"
                />
              </label>
              <label>
                Issue date
                <input
                  name="issueDate"
                  type="date"
                  required
                  value={issueDate}
                  onChange={(event) => setIssueDate(event.target.value)}
                />
              </label>
              <button disabled={work.busy}>Issue auto-generated certificate(s)</button>
            </form>
          </section>
        )}
      </div>

      {viewing && <DbiCertificateModal certificate={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

export default function Operations({
  page,
  call,
  sponsorshipId,
  courseId,
  readOnly = false,
  superAdmin = false,
}: {
  page: OperationsPage;
  call: AdminCall;
  sponsorshipId?: string;
  courseId?: string;
  readOnly?: boolean;
  superAdmin?: boolean;
}): ReactNode {
  switch (page) {
    case 'verifications':
      return <ReviewQueue call={call} rpl={false} />;
    case 'rpl':
      return <ReviewQueue call={call} rpl />;
    case 'certificates':
      return <Certificates call={call} readOnly={readOnly} />;
    case 'categories':
      return <Categories call={call} />;
    case 'programs':
      return <Programs call={call} courseId={courseId} readOnly={readOnly} />;
    case 'sponsorships':
      return <Sponsorships call={call} sponsorshipId={sponsorshipId} readOnly={readOnly} superAdmin={superAdmin} />;
    case 'sponsored-talents':
      return <SponsoredTalents call={call} readOnly={readOnly} />;
    case 'opportunities':
      return <Opportunities call={call} readOnly={readOnly} />;
    case 'talents':
      return <Talents call={call} />;
    case 'audit':
      return <Audit call={call} />;
  }
}
