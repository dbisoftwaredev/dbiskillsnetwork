'use client';

import { useEffect, useId, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Hero3d } from '../../components/home/hero3d';
import { ProfileCard } from '../../components/profile';
import { DbiCertificateModal, type DbiCertificateData } from '../../components/dbi-certificate';
import { Alert, Icon } from '../../components/ui';
import { request } from '../../lib/client';
import {
  CLAIM_STATUS, CLAIM_TYPES, MAX_UPLOAD_BYTES, PATHWAYS, UPLOAD_TYPES, claimCounts, pathwayFor, publicClaims, recommendedProgramId, roadmapFor, stageStates,
  validateCertificate, verificationSteps,
  type Claim, type ClaimStatus, type ClaimType,
} from '../../lib/journey';
import {
  categoriesIn, cohortDates, cohortPlace, cohortWeeks, enrolledCohort, levelLabel, openCohort, categoryPathway, pathwayOfProgram, programFits, programsShown,
  type Cohort, type EnrollmentDetails, type Program,
} from '../../lib/programs';
import { VISIBILITY, type TaxonomySkill, type Visibility } from '../../lib/talent';

// Everything on these screens comes from the API: courses from GET /programs and
// /talent/courses/me, credentials and the profile from GET /passport/me. Changes go back with
// fetch() to the same endpoints, then the page re-reads them (router.refresh()).

// ---------------------------------------------------------------------------------------------
// Courses

function EnrolButton({ cohort, tone = 'primary' }: { cohort: Cohort; tone?: 'primary' | 'signal' }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function enrol() {
    setPending(true);
    setError(null);
    const result = await request(`/talent/courses/${encodeURIComponent(cohort.id)}/enroll`, { method: 'POST', body: {}, auth: true });
    setPending(false);
    if (!result.ok) { setError(result.message); return; }
    startRefresh(() => router.refresh());
  }
  return (
    <>
      {error ? <Alert>{error}</Alert> : null}
      <button type="button" className={`ui-button ${tone === 'signal' ? 'dw-button-signal' : 'ui-button-primary'}`} onClick={enrol} disabled={pending || refreshing} aria-busy={pending || refreshing}>
        {pending || refreshing ? 'Submitting…' : 'Request enrollment'} <Icon name="arrow" size={16} />
      </button>
    </>
  );
}

const ENROLLMENT_LABELS: Record<string, string> = {
  PENDING_APPROVAL: 'Pending approval', UNDER_REVIEW: 'Under review', WAITLISTED: 'Waitlisted',
  ENROLLED: 'Enrolled', COMPLETED: 'Completed', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn', CANCELLED: 'Cancelled',
};

const WITHDRAWABLE_ENROLLMENT = new Set(['PENDING_APPROVAL', 'UNDER_REVIEW', 'WAITLISTED']);

function WithdrawEnrollmentButton({ enrollmentId }: { enrollmentId: string }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function withdraw() {
    setPending(true);
    setError(null);
    const result = await request(`/talent/courses/enrollment-requests/${encodeURIComponent(enrollmentId)}/withdraw`, { method: 'PATCH', body: {}, auth: true });
    setPending(false);
    if (!result.ok) { setError(result.message); return; }
    startRefresh(() => router.refresh());
  }
  return (
    <>
      {error ? <Alert>{error}</Alert> : null}
      <button type="button" className="ui-button ui-button-ghost" onClick={withdraw} disabled={pending || refreshing} aria-busy={pending || refreshing}>
        {pending || refreshing ? 'Withdrawing…' : 'Withdraw request'}
      </button>
    </>
  );
}

function ProgramAction({ program, enrolled, details, tone }: { program: Program; enrolled: string[]; details: Record<string, EnrollmentDetails>; tone?: 'primary' | 'signal' }) {
  const cohort = enrolledCohort(program, enrolled) ?? openCohort(program);
  const previous = program.cohorts.find((candidate) => details[candidate.id]);
  const entry = (cohort && details[cohort.id]) || (!cohort && previous && details[previous.id]);
  if (entry) {
    return (
      <>
        <p className="dw-state" role="status">{ENROLLMENT_LABELS[entry.status] ?? entry.status}</p>
        {entry.decisionReason ? <p>{entry.decisionReason}</p> : null}
        {entry.attendanceInstructions ? <p>{entry.attendanceInstructions}</p> : null}
        {entry.externalLink && /^https?:\/\//i.test(entry.externalLink) ? <a href={entry.externalLink}>Open course link</a> : null}
        {entry.id && WITHDRAWABLE_ENROLLMENT.has(entry.status) ? <WithdrawEnrollmentButton enrollmentId={entry.id} /> : null}
      </>
    );
  }
  return cohort ? <EnrolButton cohort={cohort} tone={tone} /> : <p className="dw-meta">No cohort open right now.</p>;
}

/** "Foundation · 1 Dec 2026 – 30 Jan 2027 · Under way" for the cohort someone is in, or the next one open. */
function programMeta(program: Program, enrolled: string[]): { line: string; place: string } {
  const cohort = enrolledCohort(program, enrolled) ?? openCohort(program);
  return {
    line: [levelLabel(program.level), cohort ? cohortDates(cohort) : null, cohort?.status === 'ACTIVE' ? 'Under way' : null].filter(Boolean).join(' · '),
    place: cohort ? cohortPlace(cohort) : '',
  };
}

function ProgramCard({ program, forYou, enrolled, details }: { program: Program; forYou: boolean; enrolled: string[]; details: Record<string, EnrollmentDetails> }) {
  const meta = programMeta(program, enrolled);
  return (
    <article className="dw-course">
      <div className="dw-course-photo">
        <img src={program.imageUrl || `/images/people/${PATHWAYS[pathwayOfProgram(program)].photo}.webp`} alt="" width={1200} height={1500} loading="lazy" decoding="async" />
        {forYou ? <span className="dw-tag dw-tag-signal">On your roadmap</span> : null}
      </div>
      <div className="dw-course-body">
        <p className="dw-slate">{program.categories[0]?.name ?? 'Course'}</p>
        <h3>{program.title}</h3>
        <p>{program.description}</p>
        <p className="dw-meta">{meta.line}</p>
        {program.categories.length ? <ul className="dw-chips">{program.categories.map((c) => <li key={c.id}>{c.name}</li>)}</ul> : null}
        {meta.place ? <p className="dw-meta">{meta.place}</p> : null}
        <ProgramAction program={program} enrolled={enrolled} details={details} />
      </div>
    </article>
  );
}

/** The live catalogue: every course with its next cohort, the visitor's own pathway first. */
export function CourseBrowser({ role, programs, enrolled, details }: { role: string | null; programs: Program[]; enrolled: string[]; details: Record<string, EnrollmentDetails> }) {
  const mine = pathwayFor(role);
  const [filter, setFilter] = useState('all');
  const categories = useMemo(() => categoriesIn(programs), [programs]);
  const shown = useMemo(() => programsShown(programs, filter, mine), [programs, filter, mine]);
  if (programs.length === 0) return <p className="dw-sub">No courses are open yet. New cohorts are added regularly, so check back soon.</p>;
  return (
    <div className="dw-stack">
      <div className="dw-filters" role="radiogroup" aria-label="Filter courses by category">
        <button type="button" role="radio" aria-checked={filter === 'all'} className="dw-filter" onClick={() => setFilter('all')}>All courses</button>
        {categories.map((c) => (
          <button key={c.slug} type="button" role="radio" aria-checked={filter === c.slug} className="dw-filter" onClick={() => setFilter(c.slug)}>
            {c.name}{mine && categoryPathway(c) === mine ? ' · for you' : ''}
          </button>
        ))}
      </div>
      <p className="dw-meta" role="status">{shown.length} {shown.length === 1 ? 'course' : 'courses'}</p>
      <div className="dw-courses">
        {shown.map((p) => <ProgramCard key={p.id} program={p} forYou={programFits(p, mine)} enrolled={enrolled} details={details} />)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Roadmap

export type RoadmapData = { role: string | null; programs: Program[]; enrolledCohorts: string[]; enrolledPrograms: string[]; details: Record<string, EnrollmentDetails>; verifiedCount: number };

const fits = (program: Program, pathway: ReturnType<typeof pathwayFor>) => programFits(program, pathway);

function resolveRoadmap(role: string | null | undefined, programs: Program[]) {
  const defaultCourse =
    programs.find((p) => /digital entrepreneurship/i.test(p.title)) ??
    programs.find((p) => p.slug === 'benin-river-ict-cloud-workplace-readiness') ??
    programs[0];
  const prioritizedPrograms = defaultCourse
    ? [defaultCourse, ...programs.filter((p) => p.id !== defaultCourse.id)]
    : programs;

  const matched = roadmapFor(role, prioritizedPrograms, fits);
  const roadmap =
    matched ??
    (defaultCourse
      ? {
          pathway: 'cloud' as const,
          role: defaultCourse.title,
          stages: [
            {
              id: 'learn-1',
              name: 'Start here',
              body: 'Begin with our featured Digital STEM League course and build practical digital entrepreneurship and fintech skills.',
              programId: defaultCourse.id,
            },
            {
              id: 'verify',
              name: 'Get verified',
              body: 'Add your skills and upload your certificates. Each one is checked before it can be shown.',
              action: { label: 'Add a credential', href: '/talent/credentials' },
            },
            {
              id: 'share',
              name: 'Get found',
              body: 'Share a public profile that only shows what has been verified.',
              action: { label: 'View your profile', href: '/talent/profile' },
            },
          ],
        }
      : null);

  return { roadmap, prioritizedPrograms };
}

/** The first thing on Home: where the journey starts for this person's target role. */
export function RoadmapHero({ role, programs, enrolledCohorts, enrolledPrograms, details, verifiedCount }: RoadmapData) {
  const { roadmap, prioritizedPrograms } = resolveRoadmap(role, programs);
  const enrolledProgram = prioritizedPrograms.find((p) => enrolledPrograms.includes(p.id));
  if (!roadmap) {
    return (
      <section className="dw-scene" aria-labelledby="roadmap-heading">
        <Hero3d view="side" />
        <p className="dw-slate">Your roadmap</p>
        <h2 id="roadmap-heading">{role ? `We don’t have a roadmap for “${role}” yet.` : 'Tell us the role you’re aiming for.'}</h2>
        <p className="dw-sub">{role ? 'Pick a closer target role, or browse every course.' : 'Your target role decides where your journey begins and which courses we recommend.'}</p>
        <div className="dw-actions">
          <a className="ui-button dw-button-signal" href="/onboarding/talent">Choose a target role <Icon name="arrow" size={16} /></a>
          <a className="ui-button dw-button-line" href="/talent/courses">Explore courses</a>
        </div>
      </section>
    );
  }
  const states = stageStates(roadmap, enrolledPrograms, verifiedCount);
  const at = Math.max(states.indexOf('current'), 0);
  const stage = roadmap.stages[at];
  const pickId = recommendedProgramId(roadmap, enrolledPrograms);
  const recommended = stage.programId ? prioritizedPrograms.find((p) => p.id === pickId) : undefined;
  const program = enrolledProgram ?? recommended;
  return (
    <section className="dw-scene" aria-labelledby="roadmap-heading">
      <Hero3d view="side" />
      <p className="dw-slate"><span className="dw-slate-no">{String(at + 1).padStart(2, '0')}/{String(roadmap.stages.length).padStart(2, '0')}</span>{stage.name}</p>
      <h2 id="roadmap-heading">Your path to <em>{roadmap.role}</em></h2>
      <p className="dw-sub">{stage.body}</p>
      {program ? (
        <div className="dw-pick">
          <div>
            <p className="dw-slate">{enrolledProgram ? 'Enrolled course' : 'Recommended course'}</p>
            <h3>{program.title}</h3>
            <p className="dw-meta">{programMeta(program, enrolledCohorts).line}</p>
          </div>
          <ProgramAction program={program} enrolled={enrolledCohorts} details={details} tone="signal" />
        </div>
      ) : stage.action ? (
        <div className="dw-actions"><a className="ui-button dw-button-signal" href={stage.action.href}>{stage.action.label} <Icon name="arrow" size={16} /></a></div>
      ) : null}
      <div className="dw-actions"><a className="dw-link" href="/talent/roadmap">View your full roadmap <Icon name="arrow" size={14} /></a><a className="dw-link" href="/talent/courses">Explore all courses <Icon name="arrow" size={14} /></a></div>
    </section>
  );
}

const STATE_LABEL = { done: 'Done', current: 'You are here', next: 'Up next' } as const;

/** The full roadmap as a learning path: one rail, numbered stages, and the course to take at each. */
export function RoadmapPath({ role, programs, enrolledCohorts, enrolledPrograms, details, verifiedCount }: RoadmapData) {
  const { roadmap, prioritizedPrograms } = resolveRoadmap(role, programs);

  if (!roadmap) {
    return (
      <section className="dw-card">
        <h1>{role ? `We don’t have a roadmap for “${role}” yet.` : 'Choose a target role to see your roadmap.'}</h1>
        <p className="dw-meta">Roadmaps cover data, software, cloud and security, networks, design and digital content roles.</p>
        <div className="dw-actions">
          <a className="ui-button ui-button-primary" href="/onboarding/talent">Change target role</a>
          <a className="ui-button ui-button-ghost" href="/talent/courses">Explore courses</a>
        </div>
      </section>
    );
  }
  const effectivePrograms = prioritizedPrograms;
  const states = stageStates(roadmap, enrolledPrograms, verifiedCount);
  const courses = roadmap.stages.map((s) => effectivePrograms.find((p) => p.id === s.programId)).filter((p): p is Program => Boolean(p));
  const begun = courses.filter((p) => enrolledPrograms.includes(p.id)).length;
  const weeks = courses.reduce((sum, p) => { const c = enrolledCohort(p, enrolledCohorts) ?? openCohort(p); return sum + (c ? cohortWeeks(c) ?? 0 : 0); }, 0);
  const areas = new Set(courses.flatMap((p) => p.categories.map((c) => c.slug))).size;
  const at = Math.max(states.indexOf('current'), 0);
  return (
    <div className="rm">
      <section className="dw-scene rm-hero" aria-labelledby="path-heading">
        <Hero3d view="side" />
        <div className="rm-hero-main">
          <p className="dw-slate">{PATHWAYS[roadmap.pathway].name} learning path</p>
          <h1 id="path-heading">Become a <em>{roadmap.role}</em></h1>
          <p className="dw-sub">A guided path from your first course to a verified profile employers can trust. Take the stages in order, at your own pace.</p>
          <div className="dw-actions">
            <a className="ui-button dw-button-signal" href={`#stage-${roadmap.stages[at].id}`}>{begun ? 'Continue' : 'Start'} the path <Icon name="arrow" size={16} /></a>
            <a className="ui-button dw-button-line" href="/onboarding/talent">Change target role</a>
          </div>
        </div>
        <div className="rm-hero-card">
          <div className="rm-ring">
            <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${begun} of ${courses.length} courses joined`}>
              <circle cx="38" cy="38" r="32" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="7" />
              <circle cx="38" cy="38" r="32" fill="none" stroke="#ffe600" strokeWidth="7" strokeLinecap="round" transform="rotate(-90 38 38)"
                strokeDasharray={`${(courses.length ? begun / courses.length : 0) * 2 * Math.PI * 32} ${2 * Math.PI * 32}`} />
            </svg>
            <p><strong>{begun} of {courses.length}</strong><span>courses joined</span></p>
          </div>
          <ol className="rm-mini">
            {roadmap.stages.map((stage, i) => (
              <li key={stage.id} className={`is-${states[i]}`}>
                <a href={`#stage-${stage.id}`}><span aria-hidden="true">{states[i] === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>{stage.name}{states[i] === 'current' ? <small>You are here</small> : null}</a>
              </li>
            ))}
          </ol>
        </div>
        <dl className="rm-stats">
          <div><dd>{roadmap.stages.length}</dd><dt>Stages</dt></div>
          <div><dd>{courses.length}</dd><dt>Courses</dt></div>
          <div><dd>{weeks}</dd><dt>Weeks</dt></div>
          <div><dd>{areas}</dd><dt>Skill areas</dt></div>
        </dl>
      </section>

      <ol className="rm-path">
        {roadmap.stages.map((stage, i) => {
          const program = programs.find((p) => p.id === stage.programId);
          const meta = program ? programMeta(program, enrolledCohorts) : null;
          return (
            <li key={stage.id} id={`stage-${stage.id}`} className={`rm-stage is-${states[i]}`} aria-current={states[i] === 'current' ? 'step' : undefined}>
              <span className="rm-node" aria-hidden="true">{states[i] === 'done' ? <Icon name="check" size={18} /> : i + 1}</span>
              <div className="rm-stage-head">
                <span className="dw-tag">{STATE_LABEL[states[i]]}</span>
                <h2>{stage.name}</h2>
                <p>{stage.body}</p>
              </div>
              {program && meta ? (
                <article className="rm-course">
                  <div className="rm-thumb"><img src={program.imageUrl || `/images/people/${PATHWAYS[pathwayOfProgram(program)].photo}.webp`} alt="" width={1200} height={1500} loading="lazy" decoding="async" /></div>
                  <div className="rm-course-body">
                    <h3>{program.title}</h3>
                    {meta.place ? <p className="dw-meta">{meta.place}</p> : null}
                    <p>{program.description}</p>
                    <p className="dw-meta">{meta.line}</p>
                    <ul className="dw-chips">{program.categories.map((c) => <li key={c.id}>{c.name}</li>)}</ul>
                    <ProgramAction program={program} enrolled={enrolledCohorts} details={details} />
                  </div>
                </article>
              ) : stage.action ? (
                <div className="rm-course rm-step">
                  <div className="rm-course-body">
                    <h3>{stage.id === 'verify' ? 'Get your skills verified' : stage.id === 'share' ? 'Share your verified profile' : 'Find a course to start with'}</h3>
                    <p>{stage.id === 'verify' ? 'Add your skills and upload the certificates that prove them. A reviewer checks each one before it appears publicly.'
                      : stage.id === 'share' ? 'One link for employers and recruiters, showing only what has been verified.' : 'Every open course is listed with its next cohort.'}</p>
                    <a className="ui-button ui-button-ghost" href={stage.action.href}>{stage.action.label} <Icon name="arrow" size={16} /></a>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Credentials

const TONE: Record<ClaimStatus, string> = { VERIFIED: 'is-verified', IN_REVIEW: 'is-review', UNVERIFIED: 'is-needs' };

function StatusTag({ status }: { status: ClaimStatus }) {
  return <span className={`dw-tag ${TONE[status]}`}>{status === 'VERIFIED' ? <Icon name="check" size={12} /> : null}{CLAIM_STATUS[status].label}</span>;
}

/** Home summary: how much is verified, and what is still hidden. */
export function CredentialSummary({ claims }: { claims: Claim[] }) {
  const counts = claimCounts(claims);
  return (
    <section className="dw-card" aria-labelledby="cred-heading">
      <div className="dw-head"><h2 id="cred-heading">Your credentials</h2><a className="dw-link" href="/talent/credentials">Manage <Icon name="arrow" size={14} /></a></div>
      <div className="dw-verified">
        <p><strong>{counts.VERIFIED}</strong> of {claims.length} verified</p>
        <div className="dw-meter" role="img" aria-label={`${counts.VERIFIED} of ${claims.length} credentials verified`}><i style={{ width: `${claims.length ? (counts.VERIFIED / claims.length) * 100 : 0}%` }} /></div>
      </div>
      <ul className="dw-statuses">
        {(Object.keys(counts) as ClaimStatus[]).map((s) => (
          <li key={s}><StatusTag status={s} /><span className="dw-meta">{CLAIM_STATUS[s].hint}</span><strong>{counts[s]}</strong></li>
        ))}
      </ul>
      <a className="ui-button ui-button-primary" href="/talent/credentials#add"><Icon name="plus" size={16} /> Add a credential</a>
    </section>
  );
}

/** Where a credential is in verification: one segment per step, and the step it is waiting on. */
function Tracker({ claim }: { claim: Claim }) {
  const steps = verificationSteps(claim);
  const at = steps.findIndex((step) => step.state === 'current');
  const caption = at < 0 ? 'Complete' : `Step ${at + 1} of ${steps.length} · ${steps[at].label}`;
  return (
    <div className="cr-track">
      <div className="cr-segments" role="img" aria-label={`Verification: ${caption}`}>{steps.map((step) => <i key={step.label} className={`is-${step.state}`} />)}</div>
      <p className="dw-meta">{caption}</p>
    </div>
  );
}

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Stores the file through a presigned upload. Without object storage configured (503) the
 *  certificate is still sent with its fingerprint, so no key is returned. */
async function uploadCertificate(file: File): Promise<{ ok: true; objectKey?: string } | { ok: false; message: string }> {
  const presign = await request<{ objectKey: string; uploadUrl: string }>('/storage/presign-upload', {
    method: 'POST', auth: true, body: { purpose: 'rpl-credential', filename: file.name, contentType: file.type, sizeBytes: file.size },
  });
  if (!presign.ok) return presign.status === 503 ? { ok: true } : { ok: false, message: presign.message };
  try {
    const put = await fetch(presign.data.uploadUrl, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
    if (!put.ok) return { ok: false, message: 'We couldn’t upload the file. Try again.' };
  } catch {
    return { ok: false, message: 'We couldn’t upload the file. Check your connection and try again.' };
  }
  return { ok: true, objectKey: presign.data.objectKey };
}

function useRefresh() {
  const router = useRouter();
  const [refreshing, start] = useTransition();
  return [refreshing, () => start(() => router.refresh())] as const;
}

/** Skills grouped by their taxonomy domain, in the API's order. */
function byDomain(skills: TaxonomySkill[]): [string, TaxonomySkill[]][] {
  const groups = new Map<string, TaxonomySkill[]>();
  for (const s of skills) groups.set(s.domainName, [...(groups.get(s.domainName) ?? []), s]);
  return [...groups.entries()];
}

function AddSkill({ taxonomy, have, onDone, onCancel }: { taxonomy: TaxonomySkill[]; have: string[]; onDone: (title: string) => void; onCancel: () => void }) {
  const uid = useId();
  const [skillId, setSkillId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const choices = byDomain(taxonomy.filter((t) => !have.includes(t.id)));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillId) { setError('Choose a skill.'); return; }
    if (note.trim().length > 500) { setError(null); setFailure('Keep the note to 500 characters.'); return; }
    setError(null); setFailure(null); setPending(true);
    const result = await request('/passport/skills', { method: 'POST', auth: true, body: { skillId, ...(note.trim() ? { evidenceNote: note.trim() } : {}) } });
    setPending(false);
    if (!result.ok) { setFailure(result.message); return; }
    onDone(taxonomy.find((t) => t.id === skillId)?.name ?? 'The skill');
  };
  return (
    <form method="post" className="ui-form" onSubmit={submit} noValidate>
      {failure ? <Alert>{failure}</Alert> : null}
      <div className={`ui-field${error ? ' has-error' : ''}`}>
        <div className="ui-label-row"><label htmlFor={`${uid}-skill`}>Skill</label></div>
        <select id={`${uid}-skill`} className="ui-input ui-select" value={skillId} onChange={(e) => setSkillId(e.target.value)}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${uid}-skill-error` : undefined}>
          <option value="">Choose a skill</option>
          {choices.map(([domain, skills]) => (
            <optgroup key={domain} label={domain}>{skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
          ))}
        </select>
        {error ? <p className="ui-error" id={`${uid}-skill-error`}>{error}</p> : null}
      </div>
      <div className="ui-field">
        <div className="ui-label-row"><label htmlFor={`${uid}-note`}>Where you’ve used it (optional)</label></div>
        <input id={`${uid}-note`} className="ui-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="For example, two years splicing on FTTH rollouts" />
      </div>
      <p className="dw-testnote"><Icon name="info" size={18} /><span>A skill you add shows as <strong>not verified</strong> until a certificate that covers it is approved.</span></p>
      <div className="dw-actions">
        <button type="submit" className="ui-button ui-button-primary" disabled={pending} aria-busy={pending}>{pending ? 'Adding…' : 'Add skill'} <Icon name="arrow" size={16} /></button>
        <button type="button" className="ui-button ui-button-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function AddCertificate({ taxonomy, onDone, onCancel }: { taxonomy: TaxonomySkill[]; onDone: (title: string) => void; onCancel: () => void }) {
  const uid = useId();
  const [form, setForm] = useState({ title: '', issuer: '', qualificationCode: '', issueDate: '' });
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const toggle = (id: string) => setSkillIds((list) => (list.includes(id) ? list.filter((s) => s !== id) : [...list, id]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateCertificate({ ...form, skillIds, file });
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length || !file) return;
    setPending(true);
    const stored = await uploadCertificate(file);
    if (!stored.ok) { setPending(false); setFailure(stored.message); return; }
    const result = await request('/passport/credentials', {
      method: 'POST', auth: true,
      body: {
        title: form.title.trim(), issuer: form.issuer.trim(), documentName: file.name, documentSha256: await sha256(file), mappedSkillIds: skillIds,
        ...(form.qualificationCode.trim() ? { qualificationCode: form.qualificationCode.trim() } : {}),
        ...(form.issueDate ? { issueDate: form.issueDate } : {}),
        ...(stored.objectKey ? { objectKey: stored.objectKey } : {}),
      },
    });
    setPending(false);
    if (!result.ok) { setFailure(result.message); return; }
    onDone(form.title.trim());
  };

  const field = (key: keyof typeof form, label: string, extra: { placeholder?: string; type?: string; maxLength?: number; hint?: string } = {}) => {
    const id = `${uid}-${key}`;
    return (
      <div className={`ui-field${errors[key] ? ' has-error' : ''}`}>
        <div className="ui-label-row"><label htmlFor={id}>{label}</label></div>
        <input id={id} type={extra.type ?? 'text'} className="ui-input" value={form[key]} onChange={set(key)} placeholder={extra.placeholder} maxLength={extra.maxLength}
          aria-invalid={errors[key] ? true : undefined} aria-describedby={errors[key] ? `${id}-error` : extra.hint ? `${id}-hint` : undefined} />
        {errors[key] ? <p className="ui-error" id={`${id}-error`}>{errors[key]}</p> : extra.hint ? <p className="ui-hint" id={`${id}-hint`}>{extra.hint}</p> : null}
      </div>
    );
  };

  return (
    <form method="post" className="ui-form" onSubmit={submit} noValidate>
      {failure ? <Alert>{failure}</Alert> : null}
      {field('title', 'Certificate name', { placeholder: 'For example, Cisco Certified Network Associate', maxLength: 160 })}
      {field('issuer', 'Issued by', { placeholder: 'For example, Cisco Systems', maxLength: 120 })}
      <div className="dw-two is-even">
        {field('qualificationCode', 'Code (optional)', { placeholder: 'For example, CCNA', maxLength: 40 })}
        {field('issueDate', 'Month issued (optional)', { type: 'month' })}
      </div>
      <fieldset className={`cr-skills${errors.skills ? ' has-error' : ''}`} aria-describedby={errors.skills ? `${uid}-skills-error` : `${uid}-skills-hint`}>
        <legend>Skills this certificate covers</legend>
        <p className="ui-hint" id={`${uid}-skills-hint`}>Choose up to 10. Each one is verified when the certificate is approved.</p>
        {byDomain(taxonomy).map(([domain, skills]) => (
          <div key={domain} className="cr-skill-group">
            <p className="dw-slate">{domain}</p>
            {skills.map((s) => (
              <div key={s.id} className="ui-check">
                <input type="checkbox" id={`${uid}-sk-${s.id}`} checked={skillIds.includes(s.id)} onChange={() => toggle(s.id)} />
                <span className="ui-check-box" aria-hidden="true"><Icon name="check" size={14} /></span>
                <label htmlFor={`${uid}-sk-${s.id}`}>{s.name}</label>
              </div>
            ))}
          </div>
        ))}
        {errors.skills ? <p className="ui-error" id={`${uid}-skills-error`} role="alert">{errors.skills}</p> : null}
      </fieldset>
      <div className={`dw-upload${errors.file ? ' has-error' : ''}`}>
        <label htmlFor={`${uid}-file`} className="ui-label-row"><span>Upload your certificate</span></label>
        <input id={`${uid}-file`} type="file" accept={UPLOAD_TYPES.join(',')} aria-describedby={`${uid}-file-hint`} aria-invalid={errors.file ? true : undefined}
          onChange={(e) => { setErrors({ ...errors, file: '' }); setFile(e.target.files?.[0] ?? null); }} />
        <p className="ui-hint" id={`${uid}-file-hint`}>PDF, JPG or PNG, up to {MAX_UPLOAD_BYTES / 1024 / 1024} MB. Only DBI reviewers can open it.</p>
        {errors.file ? <p className="ui-error" role="alert">{errors.file}</p> : null}
      </div>
      <div className="dw-actions">
        <button type="submit" className="ui-button ui-button-primary" disabled={pending} aria-busy={pending}>{pending ? 'Sending…' : 'Send for review'} <Icon name="arrow" size={16} /></button>
        <button type="button" className="ui-button ui-button-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function CredentialsManager({
  claims,
  taxonomy,
  skillIds,
  recipientName,
  handle,
}: {
  claims: Claim[];
  taxonomy: TaxonomySkill[];
  skillIds: string[];
  recipientName?: string;
  handle?: string;
}) {
  const [refreshing, refresh] = useRefresh();
  const [type, setType] = useState<ClaimType>('SKILL');
  const [added, setAdded] = useState<{ title: string; type: ClaimType } | null>(null);
  const [filter, setFilter] = useState<ClaimStatus | 'ALL'>('ALL');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [viewingCert, setViewingCert] = useState<DbiCertificateData | null>(null);
  const counts = claimCounts(claims);
  const shown = claims.filter((c) => filter === 'ALL' || c.status === filter);

  // The Home page's "Add a credential" link lands here with #add: open the form straight away.
  useEffect(() => { if (window.location.hash === '#add') setAdding(true); }, []);

  const done = (title: string) => { setAdded({ title, type }); setAdding(false); setFilter('ALL'); refresh(); };
  const remove = async (claim: Claim) => {
    setRemoving(claim.id);
    setFailure(null);
    const result = await request(`/passport/${claim.source === 'skill' ? 'skills' : 'credentials'}/${encodeURIComponent(claim.id)}`, { method: 'DELETE', auth: true });
    setRemoving(null);
    if (!result.ok) setFailure(result.message);
    else refresh();
  };
  const setCredentialVisibility = async (claim: Claim, publicVisible: boolean) => {
    setFailure(null);
    const result = await request(`/passport/credentials/${encodeURIComponent(claim.id)}/visibility`, {
      method: 'PATCH', auth: true, body: { publicVisible },
    });
    if (!result.ok) setFailure(result.message);
    else refresh();
  };

  if (adding) {
    return (
      <section id="add" className="dw-card cr-form" aria-labelledby="add-heading">
        <div className="dw-head"><h2 id="add-heading">Add a credential</h2><button type="button" className="ui-link-button" onClick={() => setAdding(false)}>Cancel</button></div>
        <fieldset className="dw-types">
          <legend>What are you adding?</legend>
          {(Object.keys(CLAIM_TYPES) as ClaimType[]).map((t) => (
            <label key={t} className="dw-type">
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} />
              <span>{CLAIM_TYPES[t].label}</span>
            </label>
          ))}
        </fieldset>
        {type === 'SKILL'
          ? <AddSkill taxonomy={taxonomy} have={skillIds} onDone={done} onCancel={() => setAdding(false)} />
          : <AddCertificate taxonomy={taxonomy} onDone={done} onCancel={() => setAdding(false)} />}
      </section>
    );
  }

  return (
    <div className="dw-stack" aria-busy={refreshing}>
      <div className="cr-bar">
        <dl className="cr-stats">
          {(['VERIFIED', 'IN_REVIEW', 'UNVERIFIED'] as const).map((s) => <div key={s}><dd>{counts[s]}</dd><dt>{CLAIM_STATUS[s].label}</dt></div>)}
        </dl>
        <button type="button" className="ui-button ui-button-primary" onClick={() => { setAdded(null); setAdding(true); }}><Icon name="plus" size={16} /> Add credential</button>
      </div>

      {added ? (
        <Alert tone="success">
          <strong>{added.title}</strong> was {added.type === 'SKILL' ? 'added. Upload a certificate that covers it to get it verified.' : 'sent for review. A DBI reviewer will check it, and the skills it covers are verified once it is approved.'}
        </Alert>
      ) : null}
      {failure ? <Alert>{failure}</Alert> : null}

      <section className="dw-card cr-list" aria-labelledby="list-heading">
        <div className="cr-list-head">
          <h2 id="list-heading">Your credentials</h2>
          <div className="dw-filters" role="radiogroup" aria-label="Filter credentials by status">
            {(['ALL', 'VERIFIED', 'IN_REVIEW', 'UNVERIFIED'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={filter === s} className="dw-filter" onClick={() => setFilter(s)}>
                {s === 'ALL' ? `All · ${claims.length}` : `${CLAIM_STATUS[s].label} · ${counts[s]}`}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? <p className="dw-meta cr-empty">{claims.length ? 'Nothing here yet.' : 'Add the skills you have and the certificates that prove them.'}</p> : (
          <>
            <div className="cr-cols" aria-hidden="true"><span>Credential</span><span>Verification</span><span>Status</span><span /></div>
            <ul className="cr-rows">
              {shown.map((c) => (
                <li key={`${c.source}-${c.id}`}>
                  <div className="cr-main">
                    <h3>{c.title}</h3>
                    <p className="dw-meta">{[CLAIM_TYPES[c.type].label, c.issuer, c.year].filter(Boolean).join(' · ')}</p>
                    {c.note ? <p className="dw-meta cr-fail">{c.note}</p> : null}
                  </div>
                  <Tracker claim={c} />
                  <div className="cr-status"><StatusTag status={c.status} /></div>
                  <div className="cr-act">
                    {c.status === 'VERIFIED' && c.type === 'SKILL' ? <span className="dw-meta"><Icon name="eye" size={14} /> On your profile</span> : null}
                    {c.status === 'VERIFIED' && c.source === 'credential' ? (
                      <>
                        <button
                          type="button"
                          className="ui-link-button"
                          onClick={() =>
                            setViewingCert({
                              certificateNumber: c.certificateNumber,
                              certificateTitle: c.certificateTitle,
                              recipientName: recipientName || 'Digital Stem League Trainee',
                              courseTitle: c.title,
                              locationLabel: c.locationLabel,
                              dateRangeLabel: c.dateRangeLabel,
                              issueDate: c.issueDate,
                              issuer: c.issuer,
                              handle,
                            })
                          }
                        >
                          View certificate
                        </button>
                        <button type="button" className="ui-link-button" onClick={() => setCredentialVisibility(c, !c.publicVisible)}>
                          {c.publicVisible ? 'Hide from profile' : 'Show on profile'}
                        </button>
                      </>
                    ) : null}
                    {c.status !== 'VERIFIED' ? (
                      <button type="button" className="ui-link-button" onClick={() => remove(c)} disabled={removing === c.id} aria-label={`Remove ${c.title}`}>{removing === c.id ? 'Removing…' : 'Remove'}</button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {viewingCert && <DbiCertificateModal certificate={viewingCert} onClose={() => setViewingCert(null)} />}

      <details className="cr-how">
        <summary>How verification works</summary>
        <div className="dw-routes">
          <div className="dw-route">
            <h3>Skills</h3>
            <p className="dw-meta">Add the skills you have. They stay hidden from your public profile until something proves them.</p>
          </div>
          <div className="dw-route">
            <h3>Certificates</h3>
            <p className="dw-meta">Upload a certificate and pick the skills it covers. A DBI reviewer checks it, and once it is approved those skills are verified and shown.</p>
          </div>
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Public profile: preview, who can see it, and sharing

function ShareLink({ handle, visibility }: { handle: string; visibility: Visibility }) {
  const [copied, setCopied] = useState(false);
  const [qrState, setQrState] = useState<'idle' | 'generating' | 'downloaded' | 'failed'>('idle');
  const path = `/league/${encodeURIComponent(handle)}`;
  const shareUrl = () => new URL(path, window.location.origin).href;
  async function downloadQr() {
    setQrState('generating');
    try {
      const { toCanvas } = await import('qrcode');
      const qr = document.createElement('canvas');
      await toCanvas(qr, shareUrl(), { scale: 12, margin: 4 });

      const image = document.createElement('canvas');
      const labelSize = Math.floor(qr.width / 12);
      image.width = qr.width;
      image.height = qr.height + labelSize * 2;
      const context = image.getContext('2d');
      if (!context) throw new Error('Could not render the Passport QR image');
      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, image.width, image.height);
      context.drawImage(qr, 0, 0);
      context.fillStyle = '#10263B';
      context.font = `bold ${labelSize}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('DBI', image.width / 2, qr.height + labelSize / 2);

      const link = document.createElement('a');
      link.href = image.toDataURL('image/png');
      link.download = 'skills-passport-qr.png';
      link.click();
      setQrState('downloaded');
    } catch {
      setQrState('failed');
    }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareUrl()); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  };
  return (
    <div className="dw-share">
      <p className="dw-share-url"><Icon name="lock" size={14} /><span>{path}</span></p>
      <button type="button" className="ui-button ui-button-primary" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <button type="button" className="ui-button ui-button-ghost" onClick={downloadQr} disabled={qrState === 'generating'}>
        {qrState === 'generating' ? 'Generating QR…' : 'Download QR (PNG)'}
      </button>
      <span className="dw-live" role="status">{qrState === 'downloaded' ? 'Passport QR download started.' : ''}</span>
      {qrState === 'failed' ? <Alert>Couldn’t generate the QR code. Try again.</Alert> : null}
      <a className="ui-button ui-button-ghost" href={path} target="_blank" rel="noreferrer">Open public page</a>
      <span className="dw-live" role="status">{copied ? 'Profile link copied to your clipboard.' : visibility === 'PRIVATE' ? 'Your profile is set to only you, so the link shows nothing to others.' : ''}</span>
    </div>
  );
}

/** Home card: a one-glance pointer to the public profile. */
export function ProfileTeaser({ handle, visibility, claims }: { handle: string; visibility: Visibility; claims: Claim[] }) {
  const shown = publicClaims(claims.filter((c) => c.type === 'SKILL')).length;
  return (
    <section className="dw-card" aria-labelledby="teaser-heading">
      <div className="dw-head"><h2 id="teaser-heading">Your public profile</h2><a className="dw-link" href="/talent/profile">Preview <Icon name="arrow" size={14} /></a></div>
      <p>One link you can share anywhere. It shows only what has been verified: <strong>{shown}</strong> {shown === 1 ? 'skill' : 'skills'} today.</p>
      <ShareLink handle={handle} visibility={visibility} />
    </section>
  );
}

function VisibilityPicker({ visibility }: { visibility: Visibility }) {
  const [refreshing, refresh] = useRefresh();
  const [value, setValue] = useState(visibility);
  const [failure, setFailure] = useState<string | null>(null);
  const change = async (next: Visibility) => {
    const before = value;
    setValue(next);
    setFailure(null);
    const result = await request('/passport/visibility', { method: 'PATCH', auth: true, body: { visibility: next } });
    if (!result.ok) { setValue(before); setFailure(result.message); return; }
    refresh();
  };
  return (
    <fieldset className="dw-pickroute dw-visibility" aria-busy={refreshing}>
      <legend>Who can open your link</legend>
      {VISIBILITY.map((v) => (
        <label key={v.value}>
          <input type="radio" name="visibility" value={v.value} checked={value === v.value} onChange={() => change(v.value)} />
          <strong>{v.label}</strong><span>{v.hint}</span>
        </label>
      ))}
      {failure ? <Alert>{failure}</Alert> : null}
    </fieldset>
  );
}

export function ProfilePreview({ name, headline, location, initials, handle, visibility, claims }: {
  name: string; headline: string | null; location: string | null; initials: string; handle: string; visibility: Visibility; claims: Claim[];
}) {
  // The public page lists verified skills (certificates verify skills), so the preview shows the same.
  const skills = claims.filter((c) => c.type === 'SKILL');
  const hidden = claims.filter((c) => c.status !== 'VERIFIED').length;
  return (
    <div className="dw-stack">
      <section className="dw-card" aria-labelledby="share-heading">
        <h2 id="share-heading">Share your profile</h2>
        <p className="dw-meta">People who can open this link see the page below. It never shows your email or phone number.</p>
        <VisibilityPicker visibility={visibility} />
        <ShareLink handle={handle} visibility={visibility} />
        {hidden ? (
          <Alert tone="info">{hidden} of your credentials {hidden === 1 ? 'is' : 'are'} hidden because {hidden === 1 ? 'it is' : 'they are'} not verified yet. <a href="/talent/credentials">Review them</a></Alert>
        ) : null}
      </section>
      <div className="dw-preview" aria-label="Preview of your public profile">
        <ProfileCard name={name} headline={headline} location={location} claims={skills} initials={initials} handle={handle} />
      </div>
    </div>
  );
}
