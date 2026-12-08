'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { UserAutocomplete, type AdminUserOption } from './user-autocomplete';

export type OperationsPage = 'verifications' | 'rpl' | 'categories' | 'programs' | 'sponsorships' | 'opportunities' | 'audit';
export type AdminCall = <T>(path: string, body?: object, method?: string) => Promise<T>;
type Status = { error: string; busy: boolean; notice: string };
const statesUrl = '/api/v1/locations/states';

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

function useResource<T>(call: AdminCall, path: string | null) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    if (path) setData(await call<T>(path));
  }, [call, path]);
  useEffect(() => {
    let current = true;
    setData(undefined);
    setError('');
    if (path) void call<T>(path).then((value) => { if (current) setData(value); })
      .catch((reason: Error) => { if (current) setError(reason.message); });
    return () => { current = false; };
  }, [call, path]);
  return { data, error, reload };
}

const pageSize = 25;

export function useAdminList<T>(call: AdminCall, path: string | null) {
  const [offset, setOffset] = useState(0);
  const separator = path?.includes('?') ? '&' : '?';
  const { data, error, reload } = useResource<T[]>(call,
    path ? path + separator + 'offset=' + offset + '&limit=' + (pageSize + 1) : null);
  return {
    data: data?.slice(0, pageSize), error, reload, offset, setOffset,
    hasNext: (data?.length ?? 0) > pageSize,
  };
}

export function PageNavigation({ offset, hasNext, setOffset }: {
  offset: number; hasNext: boolean; setOffset: (offset: number) => void;
}) {
  return <nav className="actions" aria-label="List pages">
    <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous page</button>
    <span aria-live="polite">Page {offset / pageSize + 1}</span>
    <button type="button" disabled={!hasNext} onClick={() => setOffset(offset + pageSize)}>Next page</button>
  </nav>;
}

function StateMessage({ error, busy, notice }: Partial<Status>) {
  return <>{error && <p role="alert">{error}</p>}{busy && <p role="status">Working…</p>}{notice && <p role="status">{notice}</p>}</>;
}

function submit(event: FormEvent<HTMLFormElement>, work: ReturnType<typeof useWork>, task: (data: FormData) => Promise<void>, notice?: string) {
  event.preventDefault();
  const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter ?? undefined);
  void work.run(() => task(data), notice);
}

function text(data: FormData, field: string) { return String(data.get(field) ?? '').trim(); }
function Empty({ loading, message }: { loading: boolean; message: string }) {
  return <p role="status">{loading ? 'Loading…' : message}</p>;
}

type Review = {
  organizationId?: string; submissionId?: string; credentialId?: string; organizationName?: string; title?: string;
  cacRegistrationNumber?: string; documentName?: string; documentSha256?: string; issuer?: string;
  qualificationCode?: string; notes?: string; submittedAt: string;
};

function ReviewQueue({ call, rpl }: { call: AdminCall; rpl: boolean }) {
  const endpoint = rpl ? '/passport/rpl-verifications' : '/organizations/verifications';
  const records = useAdminList<Review>(call, endpoint);
  const work = useWork();
  const [selection, setSelection] = useState<Review>();
  const [evidence, setEvidence] = useState('');
  const id = selection?.credentialId ?? selection?.organizationId;
  return <>
    <h1>{rpl ? 'RPL verifications' : 'Organization verifications'}</h1>
    <StateMessage error={records.error} />
    {!records.data?.length && !records.error && <Empty loading={!records.data} message="No pending submissions." />}
    <ul>{records.data?.map((row) => <li key={row.credentialId ?? row.organizationId}>
      <button type="button" onClick={() => { setSelection(row); setEvidence(''); }}>
        {row.title ?? row.organizationName}
      </button>
    </li>)}</ul>
    <PageNavigation {...records} setOffset={(offset) => { setSelection(undefined); setEvidence(''); records.setOffset(offset); }} />
    {selection && id && <section aria-label="Review submission">
      <h2>{selection.title ?? selection.organizationName}</h2>
      {selection.cacRegistrationNumber && <p>CAC number {selection.cacRegistrationNumber}</p>}
      {selection.issuer && <p>Issuer {selection.issuer}</p>}
      {selection.qualificationCode && <p>Qualification {selection.qualificationCode}</p>}
      {selection.documentName && <p>Document {selection.documentName}</p>}
      {selection.documentSha256 && !rpl && <p className="break-word">SHA-256 {selection.documentSha256}</p>}
      {selection.notes && <p>{selection.notes}</p>}
      {rpl && <p><button disabled={work.busy} type="button" onClick={() => void work.run(async () => {
        const signed = await call<{ downloadUrl: string }>(endpoint + '/' + id + '/evidence');
        setEvidence(signed.downloadUrl);
      }, 'Evidence link ready.')}>Get evidence link</button></p>}
      {evidence && <p><a href={evidence} target="_blank" rel="noopener noreferrer">Open signed evidence in a new tab</a></p>}
      <form method="post" onSubmit={(event) => submit(event, work, async (data) => {
        const decision = text(data, 'decision');
        const reason = text(data, 'reason');
        if (decision === 'REJECT' && !reason) throw new Error('Enter a reason before rejecting.');
        const path = rpl ? endpoint + '/' + id + '/decide' : '/organizations/' + id + '/verification/decide';
        await call(path, { decision, reason: reason || undefined, ...(rpl ? {} : { submissionId: selection.submissionId }) }, 'PATCH');
        setSelection(undefined);
        setEvidence('');
        await records.reload();
      }, 'Decision saved.')}>
        <label>Decision notes<textarea name="reason" maxLength={1000} /></label>
        <div className="actions"><button disabled={work.busy} name="decision" value="APPROVE">Approve</button>
          <button disabled={work.busy} name="decision" value="REJECT">Reject</button></div>
      </form>
    </section>}
    <StateMessage {...work} />
  </>;
}

type Category = { id: string; name: string; description: string; sector: string; isActive: boolean };

function CategoryFields({ row }: { row?: Category }) {
  return <>
    <label>Name<input name="name" defaultValue={row?.name} required minLength={2} maxLength={120} /></label>
    <label>Sector<select name="sector" defaultValue={row?.sector ?? 'ICT'}>
      <option value="TELECOMMS">Telecoms</option><option value="TECH">Technology</option><option value="ICT">ICT</option>
    </select></label>
    <label>Description<textarea name="description" defaultValue={row?.description} required minLength={5} maxLength={500} /></label>
  </>;
}

function Categories({ call }: { call: AdminCall }) {
  const rows = useResource<Category[]>(call, '/categories');
  const work = useWork();
  const [editing, setEditing] = useState<Category>();
  const [sector, setSector] = useState('');
  return <>
    <h1>Categories</h1>
    <section><h2>{editing ? 'Edit category' : 'Add category'}</h2>
      <form method="post" key={editing?.id ?? 'new'} onSubmit={(event) => {
        const form = event.currentTarget;
        submit(event, work, async (data) => {
          const payload = { name: text(data, 'name'), sector: text(data, 'sector'), description: text(data, 'description') };
          await call(editing ? '/categories/' + editing.id : '/categories', payload, editing ? 'PATCH' : 'POST');
          setEditing(undefined);
          form.reset();
          await rows.reload();
        });
      }}>
        <CategoryFields row={editing} />
        <div className="actions"><button disabled={work.busy}>Save category</button>
          {editing && <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>}</div>
      </form>
    </section>
    <label>Filter by sector<select value={sector} onChange={(event) => setSector(event.target.value)}><option value="">All sectors</option>
      <option value="TELECOMMS">Telecoms</option><option value="TECH">Technology</option><option>ICT</option></select></label>
    <ul>{rows.data?.filter((row) => !sector || row.sector === sector).map((row) => <li key={row.id}>
      {row.name} · {row.sector} · {row.isActive ? 'Active' : 'Inactive'}
      <button type="button" onClick={() => setEditing(row)}>Edit {row.name}</button>
      <button disabled={work.busy} type="button" onClick={() => void work.run(async () => {
        await call('/categories/' + row.id, { isActive: !row.isActive }, 'PATCH');
        await rows.reload();
      })}>{row.isActive ? 'Deactivate' : 'Activate'}</button>
    </li>)}</ul>
    <StateMessage error={rows.error} /><StateMessage {...work} />
  </>;
}

function CategoryChoices({ rows }: { rows: Category[] }) {
  return <fieldset><legend>Categories</legend>{rows.filter((row) => row.isActive).map((row) =>
    <label className="choice" key={row.id}><input type="checkbox" name="categoryIds" value={row.id} />{row.name}</label>)}</fieldset>;
}

function LocationFields({ required = false }: { required?: boolean }) {
  const [states, setStates] = useState<{ code: string; name: string }[]>([]);
  const [state, setState] = useState('');
  const [lgas, setLgas] = useState<string[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch(statesUrl, { signal: controller.signal }).then(async (result) => {
      if (!result.ok) throw new Error();
      const body = await result.json() as { states: { code: string; name: string }[] };
      setStates(body.states);
    }).catch(() => { if (!controller.signal.aborted) setError('States could not be loaded.'); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLgas([]);
    if (state) void fetch(statesUrl + '/' + encodeURIComponent(state) + '/lgas', { signal: controller.signal })
      .then(async (result) => {
        if (!result.ok) throw new Error();
        const body = await result.json() as { lgas: string[] };
        setLgas(body.lgas);
      }).catch(() => { if (!controller.signal.aborted) setError('Local government areas could not be loaded.'); });
    return () => controller.abort();
  }, [state]);
  return <>
    <label>State<select required={required} name="state" value={state} onChange={(event) => { setError(''); setState(event.target.value); }}>
      <option value="">Select a state</option>{states.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}
    </select></label>
    <label>Local government area<select key={state} name="lga" required={required} disabled={!lgas.length}>
      <option value="">Select an LGA</option>{lgas.map((item) => <option key={item}>{item}</option>)}
    </select></label>
    <StateMessage error={error} />
  </>;
}

type Program = { id: string; title: string; cohorts: { id: string; title: string; startDate: string; status: string }[] };

function Programs({ call }: { call: AdminCall }) {
  const programs = useResource<Program[]>(call, '/programs');
  const categories = useResource<Category[]>(call, '/categories');
  const work = useWork();
  const [selected, setSelected] = useState('');
  return <>
    <h1>Programs and cohorts</h1>
    <section><h2>Add a program</h2><form method="post" onSubmit={(event) => submit(event, work, async (data) => {
      const categoryIds = data.getAll('categoryIds');
      if (!categoryIds.length) throw new Error('Select at least one category.');
      await call('/programs', { title: text(data, 'title'), description: text(data, 'description'), level: text(data, 'level'), categoryIds });
      await programs.reload();
    })}>
      <label>Program title<input name="title" required minLength={3} maxLength={160} /></label>
      <label>Description<textarea name="description" required minLength={10} maxLength={1000} /></label>
      <label>Level<select name="level"><option>FOUNDATION</option><option>INTERMEDIATE</option><option>ADVANCED</option></select></label>
      <CategoryChoices rows={categories.data ?? []} /><button disabled={work.busy}>Create program</button>
    </form></section>
    <section><h2>Schedule a cohort</h2><form method="post" onSubmit={(event) => submit(event, work, async (data) => {
      await call('/programs/' + selected + '/cohorts', {
        title: text(data, 'title'), startDate: text(data, 'startDate'), endDate: text(data, 'endDate') || undefined,
        state: text(data, 'state'), lga: text(data, 'lga'), venue: text(data, 'venue') || undefined, capacity: Number(data.get('capacity')),
      });
      await programs.reload();
    })}>
      <label>Program<select required value={selected} onChange={(event) => setSelected(event.target.value)}>
        <option value="">Select a program</option>{programs.data?.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
      </select></label>
      <label>Cohort title<input name="title" required minLength={3} maxLength={160} /></label>
      <label>Start date<input name="startDate" type="date" required /></label>
      <label>End date<input name="endDate" type="date" /></label>
      <LocationFields required /><label>Venue<input name="venue" maxLength={200} /></label>
      <label>Capacity<input name="capacity" type="number" defaultValue={50} min={1} max={5000} required /></label>
      <button disabled={work.busy}>Schedule cohort</button>
    </form></section>
    <section><h2>Scheduled cohorts</h2>{programs.data?.map((row) => <div key={row.id}><h3>{row.title}</h3>
      {row.cohorts.length ? <ul>{row.cohorts.map((cohort) => <li key={cohort.id}>{cohort.title} · {cohort.startDate} · {cohort.status}</li>)}</ul> : <p>No cohorts scheduled.</p>}
    </div>)}</section>
    <StateMessage error={programs.error || categories.error} /><StateMessage {...work} />
  </>;
}

type Shortlist = { applicants: { applicationId: string; displayName: string | null; status: string; skills: { skillId: string; name: string }[] }[] };
function Opportunities({ call }: { call: AdminCall }) {
  const rows = useAdminList<{ id: string; title: string; type: string }>(call, '/opportunities');
  const categories = useResource<Category[]>(call, '/categories');
  const work = useWork();
  const [selection, setSelection] = useState('');
  const shortlist = useResource<Shortlist>(call, selection ? '/opportunities/' + selection + '/applicants' : null);
  return <>
    <h1>Platform opportunities</h1>
    <section><h2>Post an opportunity</h2><form method="post" onSubmit={(event) => submit(event, work, async (data) => {
      const categoryIds = data.getAll('categoryIds');
      if (!categoryIds.length) throw new Error('Select at least one category.');
      await call('/opportunities', {
        title: text(data, 'title'), description: text(data, 'description'), type: text(data, 'type'), categoryIds,
        state: text(data, 'state') || undefined, lga: text(data, 'lga') || undefined, remote: data.has('remote'),
      });
      await rows.reload();
    })}>
      <label>Title<input name="title" required minLength={3} maxLength={180} /></label>
      <label>Description<textarea name="description" required minLength={10} maxLength={4000} /></label>
      <label>Type<select name="type"><option>JOB</option><option>INTERNSHIP</option><option>APPRENTICESHIP</option><option value="SPONSORED_SEAT">Sponsored seat</option></select></label>
      <CategoryChoices rows={categories.data ?? []} /><LocationFields />
      <label className="choice"><input type="checkbox" name="remote" />Remote</label>
      <button disabled={work.busy}>Post opportunity</button>
    </form></section>
    <section><h2>Applicants</h2><label>Opportunity<select value={selection} onChange={(event) => setSelection(event.target.value)}>
      <option value="">Select an opportunity</option>{rows.data?.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
    </select></label>
      {selection && shortlist.data && (shortlist.data.applicants.length ? <ul>{shortlist.data.applicants.map((item) =>
        <li key={item.applicationId}>{item.displayName ?? 'Applicant'} · {item.status}
          {item.skills.length > 0 && <p>Verified skills {item.skills.map((skill) => skill.name).join(', ')}</p>}</li>)}</ul> : <p>No consenting applicants.</p>)}
    </section>
    <PageNavigation {...rows} setOffset={(offset) => { setSelection(''); rows.setOffset(offset); }} />
    <StateMessage error={rows.error || categories.error || shortlist.error} /><StateMessage {...work} />
  </>;
}

type Sponsor = { id: string; sponsorName: string; status: string; amountNgn: number; isShowcase: boolean };
type Impact = Sponsor & { sponsorVisibilityEnabled: boolean; paymentReference?: string; programs: { id: string }[];
  metrics: { enrolledCount: number | null; completedCount: number | null } };
type Candidate = { enrollmentId: string; email: string; displayName?: string; status: string; cohortTitle: string; notes?: string | null };

function Sponsorships({ call, sponsorshipId }: { call: AdminCall; sponsorshipId?: string }) {
  const [status, setStatus] = useState('');
  const rows = useAdminList<Sponsor>(call, sponsorshipId ? null : '/sponsorships' + (status ? '?status=' + status : ''));
  const path = sponsorshipId ? '/sponsorships/' + sponsorshipId : null;
  const impact = useResource<Impact>(call, path);
  const candidates = useResource<{ candidates: Candidate[] }>(call, path && path + '/candidates');
  const programs = useResource<Program[]>(call, path ? '/programs' : null);
  const work = useWork();
  const [selectedCandidate, setSelectedCandidate] = useState<AdminUserOption | null>(null);
  const [candidateEmail, setCandidateEmail] = useState<string | undefined>();
  const sponsor = impact.data;
  if (!path) return <>
    <h1>Sponsorships</h1>
    <label>Status<select value={status} onChange={(event) => { rows.setOffset(0); setStatus(event.target.value); }}><option value="">All statuses</option>
      <option value="PLEDGED">Pledged</option><option value="CONFIRMED_BY_DBI">Confirmed by DBI</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select></label>
    {!rows.data?.length && !rows.error && <Empty loading={!rows.data} message="No sponsorships match." />}
    <ul>{rows.data?.map((row) => <li key={row.id}><a href={'/platform-admin/sponsorships/' + row.id}>{row.sponsorName}</a> · {row.status}
      {row.isShowcase && ' · Showcase'}</li>)}</ul><PageNavigation {...rows} /><StateMessage error={rows.error} />
  </>;
  return <>
    <p><a href="/platform-admin/sponsorships">All sponsorships</a></p>
    <h1>{sponsor?.sponsorName ?? 'Sponsorship'}</h1>
    {sponsor && <>
      <p>{sponsor.status} · {new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(sponsor.amountNgn)}</p>
      {sponsor.status === 'PLEDGED' && !sponsor.isShowcase && <section><h2>Confirm payment received</h2>
        <form method="post" onSubmit={(event) => submit(event, work, async (data) => {
          await call(path + '/confirm-payment', { paymentReference: text(data, 'paymentReference'), notes: text(data, 'notes') || undefined }, 'PATCH');
          await impact.reload();
        })}>
          <label>Payment reference<input name="paymentReference" required maxLength={120} /></label>
          <label>Notes<textarea name="notes" maxLength={1000} /></label><button disabled={work.busy}>Confirm payment</button>
        </form></section>}
      <section><h2>Impact report</h2>
        <p>Enrolled {sponsor.metrics.enrolledCount ?? 'Withheld'} · Completed {sponsor.metrics.completedCount ?? 'Withheld'}</p>
        <button type="button" disabled={work.busy} onClick={() => void work.run(async () => {
          await call(path + '/visibility', { sponsorVisibilityEnabled: !sponsor.sponsorVisibilityEnabled }, 'PATCH');
          await impact.reload();
        })}>{sponsor.sponsorVisibilityEnabled ? 'Hide sponsor name' : 'Show sponsor name'}</button>
      </section>
      {sponsor.status === 'ACTIVE' && <section><h2>Nominate a candidate</h2>
        <form method="post" onSubmit={(event) => submit(event, work, async (data) => {
          const fallbackValue = candidateEmail?.trim();
          const isFallbackUuid = Boolean(fallbackValue && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fallbackValue));
          const userId = selectedCandidate?.id || text(data, 'userId') || (isFallbackUuid ? fallbackValue : '');
          if (!userId && !fallbackValue) throw new Error('Select a candidate from search or enter their email or user ID.');
          await call(path + '/candidates', {
            cohortId: text(data, 'cohortId'),
            ...(userId ? { userId } : { email: fallbackValue }),
          });
          setSelectedCandidate(null);
          setCandidateEmail(undefined);
          await Promise.all([candidates.reload(), impact.reload()]);
        })}>
          <UserAutocomplete
            call={call}
            selected={selectedCandidate}
            onSelect={(user, rawEmail) => {
              setSelectedCandidate(user);
              setCandidateEmail(rawEmail);
            }}
          />
          <label>Cohort<select name="cohortId" required><option value="">Select a cohort</option>
            {programs.data?.filter((row) => sponsor.programs.some((program) => program.id === row.id)).flatMap((row) =>
              row.cohorts.filter((cohort) => cohort.status !== 'COMPLETED').map((cohort) =>
                <option key={cohort.id} value={cohort.id}>{row.title} · {cohort.title}</option>))}
          </select></label><button disabled={work.busy}>Nominate candidate</button>
        </form></section>}
      <section><h2>Candidates</h2>
        {!candidates.data?.candidates.length && !candidates.error && <Empty loading={!candidates.data} message="No candidates." />}
        {candidates.data?.candidates.map((row) => <form method="post" className="candidate" key={row.enrollmentId} onSubmit={(event) =>
          submit(event, work, async (data) => {
            await call(path + '/candidates/' + row.enrollmentId, { status: text(data, 'status') }, 'PATCH');
            await Promise.all([candidates.reload(), impact.reload()]);
          })}>
          <p>{row.displayName ?? row.email} · {row.cohortTitle}</p>
          {row.notes && <p className="pa-meta">{row.notes}</p>}
          <label>Status<select name="status" key={row.status} defaultValue={row.status}><option>ENROLLED</option><option>IN_PROGRESS</option><option>COMPLETED</option></select></label>
          <button disabled={work.busy}>Save candidate status</button>
        </form>)}
      </section>
    </>}
    <StateMessage error={impact.error || candidates.error || programs.error} /><StateMessage {...work} />
  </>;
}

export function Overview({ call, name }: { call: AdminCall; name: string }) {
  const counts = useResource<Record<string, number>>(call, '/overview');
  const labels = [
    ['organizationVerifications', 'Pending organization verifications'], ['rplVerifications', 'Pending RPL verifications'],
    ['pledgedSponsorships', 'Pledged sponsorships'], ['activeSponsorships', 'Active sponsorships'], ['activePrograms', 'Active programs'],
    ['activeCohorts', 'Active cohorts'], ['activeOpportunities', 'Active opportunities'],
  ];
  return <><h1>Platform Admin</h1><p>Signed in as {name}.</p>
    {counts.data && <dl className="metrics">{labels.map(([id, label]) => <div key={id}><dt>{label}</dt><dd>{counts.data?.[id]}</dd></div>)}</dl>}
    <StateMessage error={counts.error} />
  </>;
}

function Audit({ call }: { call: AdminCall }) {
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState({ action: '', targetType: '' });
  const filters = new URLSearchParams({ offset: String(offset), ...query });
  const rows = useResource<{ id: string; action: string; targetType: string; targetId?: string; actorUserId?: string; actorAdminId?: string; actorName?: string | null; actorEmail?: string | null; createdAt: string }[]>(
    call, '/audit-logs?' + filters.toString());
  return <><h1>Audit log</h1>
    <form method="post" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setOffset(0);
      setQuery({ action: text(data, 'action'), targetType: text(data, 'targetType') });
    }}>
      <label>Action<input name="action" /></label><label>Target type<input name="targetType" /></label>
      <button>Apply filters</button>
    </form>
    {!rows.data?.length && !rows.error && <Empty loading={!rows.data} message="No audit events match." />}
    <ul>{rows.data?.map((row) => <li key={row.id}>
      <strong>{row.action}</strong> · {row.targetType} {row.targetId} · {new Date(row.createdAt).toLocaleString()}
      <div>Actor: {row.actorName ? `${row.actorName}${row.actorEmail ? ` (${row.actorEmail})` : ''}` : (row.actorEmail ?? row.actorAdminId ?? row.actorUserId ?? 'System')}</div>
    </li>)}</ul>
    <div className="actions"><button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button>
      <button disabled={rows.data?.length !== 50 || offset >= 10000} onClick={() => setOffset(offset + 50)}>Next</button></div>
    <StateMessage error={rows.error} />
  </>;
}

export default function Operations({ page, call, sponsorshipId }: { page: OperationsPage; call: AdminCall; sponsorshipId?: string }): ReactNode {
  switch (page) {
    case 'verifications': return <ReviewQueue call={call} rpl={false} />;
    case 'rpl': return <ReviewQueue call={call} rpl />;
    case 'categories': return <Categories call={call} />;
    case 'programs': return <Programs call={call} />;
    case 'sponsorships': return <Sponsorships call={call} sponsorshipId={sponsorshipId} />;
    case 'opportunities': return <Opportunities call={call} />;
    case 'audit': return <Audit call={call} />;
  }
}
