'use client';

import { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { Hero3d } from '../../components/home/hero3d';
import { ProfileCard } from '../../components/profile';
import { Alert, Icon } from '../../components/ui';
import {
  CLAIM_STATUS, CLAIM_TYPES, COURSES, PATHWAYS, ROUTES, SAMPLE_CLAIMS, applyResult, assessmentFor, claimCounts, gradeQuiz, newClaim, pathwayFor, recommendedCourse, roadmapFor,
  stageStates, validateClaim, verificationSteps,
  type Claim, type ClaimStatus, type ClaimType, type Course, type PathwayId, type ProofRoute, type QuizResult,
} from '../../lib/journey';

// ---------------------------------------------------------------------------------------------
// Prototype state. There is no backend for courses or verification yet, so what someone does on
// these screens is kept in their own browser (localStorage) and never leaves it.

type Journey = { started: string[]; claims: Claim[] };
const KEY = 'dsl.journey.v2';
const initial: Journey = { started: [], claims: SAMPLE_CLAIMS };
let current = initial;
let loaded = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  if (!loaded) {
    loaded = true;
    try {
      const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Journey | null;
      if (saved && Array.isArray(saved.started) && Array.isArray(saved.claims)) current = { started: saved.started, claims: saved.claims };
    } catch { /* unreadable or blocked storage: keep the sample state */ }
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function update(next: Journey) {
  current = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* still works for this visit */ }
  listeners.forEach((l) => l());
}
function useJourney() {
  const state = useSyncExternalStore(subscribe, () => current, () => initial);
  return {
    ...state,
    start: (id: string) => { if (!current.started.includes(id)) update({ ...current, started: [...current.started, id] }); },
    addClaim: (claim: Claim) => update({ ...current, claims: [claim, ...current.claims] }),
    removeClaim: (id: string) => update({ ...current, claims: current.claims.filter((c) => c.id !== id) }),
    setClaim: (claim: Claim) => update({ ...current, claims: current.claims.map((c) => (c.id === claim.id ? claim : c)) }),
  };
}

// ---------------------------------------------------------------------------------------------
// Courses

function CourseAction({ course, tone = 'primary' }: { course: Course; tone?: 'primary' | 'signal' }) {
  const { started, start } = useJourney();
  if (started.includes(course.id)) {
    return <p className="dw-state" role="status"><Icon name="check" size={16} />{course.entry === 'APPLY' ? 'Application sent' : 'Enrolled'}</p>;
  }
  return (
    <button type="button" className={`ui-button ${tone === 'signal' ? 'dw-button-signal' : 'ui-button-primary'}`} onClick={() => start(course.id)}>
      {course.entry === 'APPLY' ? 'Apply for a place' : 'Enrol now'} <Icon name="arrow" size={16} />
    </button>
  );
}

function CourseCard({ course, forYou }: { course: Course; forYou: boolean }) {
  return (
    <article className="dw-course">
      <div className="dw-course-photo">
        <img src={`/images/people/${PATHWAYS[course.pathway].photo}.webp`} alt="" width={1200} height={1500} loading="lazy" decoding="async" />
        {forYou ? <span className="dw-tag dw-tag-signal">On your roadmap</span> : null}
      </div>
      <div className="dw-course-body">
        <p className="dw-slate">{PATHWAYS[course.pathway].name}</p>
        <h3>{course.title}</h3>
        <p>{course.summary}</p>
        <p className="dw-meta">{course.level} · {course.weeks} weeks · {course.format}</p>
        <ul className="dw-chips">{course.skills.map((s) => <li key={s}>{s}</li>)}</ul>
        <p className="dw-meta">{course.provider}</p>
        <CourseAction course={course} />
      </div>
    </article>
  );
}

/** Browse every course, with the visitor's own pathway first. */
export function CourseBrowser({ role }: { role: string | null }) {
  const mine = pathwayFor(role);
  const [filter, setFilter] = useState<PathwayId | 'all'>(mine ?? 'all');
  const ids = Object.keys(PATHWAYS) as PathwayId[];
  const shown = useMemo(() => {
    const list = COURSES.filter((c) => filter === 'all' || c.pathway === filter);
    return [...list].sort((a, b) => Number(b.pathway === mine) - Number(a.pathway === mine));
  }, [filter, mine]);
  return (
    <div className="dw-stack">
      <div className="dw-filters" role="radiogroup" aria-label="Filter courses by pathway">
        {(['all', ...ids] as const).map((id) => (
          <button key={id} type="button" role="radio" aria-checked={filter === id} className="dw-filter" onClick={() => setFilter(id)}>
            {id === 'all' ? 'All courses' : PATHWAYS[id].name}{id === mine ? ' · for you' : ''}
          </button>
        ))}
      </div>
      <p className="dw-meta" role="status">{shown.length} {shown.length === 1 ? 'course' : 'courses'}</p>
      <div className="dw-courses">{shown.map((c) => <CourseCard key={c.id} course={c} forYou={c.pathway === mine} />)}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Roadmap

/** The first thing on Home: where the journey starts for this person's target role. */
export function RoadmapHero({ role }: { role: string | null }) {
  const { started, claims } = useJourney();
  const roadmap = roadmapFor(role);
  if (!roadmap) {
    return (
      <section className="dw-scene" aria-labelledby="roadmap-heading">
        <Hero3d view="side" />
        <p className="dw-slate">Your roadmap</p>
        <h2 id="roadmap-heading">{role ? `We don’t have a roadmap for “${role}” yet.` : 'Tell us the role you’re aiming for.'}</h2>
        <p className="dw-sub">{role ? 'Pick the closest pathway below, or browse every course.' : 'Your target role decides where your journey begins and which courses we recommend.'}</p>
        <div className="dw-actions">
          <a className="ui-button dw-button-signal" href="/onboarding/talent">Choose a target role <Icon name="arrow" size={16} /></a>
          <a className="ui-button dw-button-line" href="/talent/courses">Explore courses</a>
        </div>
      </section>
    );
  }
  const states = stageStates(roadmap, started, claimCounts(claims).VERIFIED);
  const at = Math.max(states.indexOf('current'), 0);
  const stage = roadmap.stages[at];
  const course = recommendedCourse(roadmap, started);
  return (
    <section className="dw-scene" aria-labelledby="roadmap-heading">
      <Hero3d view="side" />
      <p className="dw-slate"><span className="dw-slate-no">{String(at + 1).padStart(2, '0')}/{String(roadmap.stages.length).padStart(2, '0')}</span>{stage.name}</p>
      <h2 id="roadmap-heading">Your path to <em>{roadmap.role}</em></h2>
      <p className="dw-sub">{stage.body}</p>
      {course && stage.courseId ? (
        <div className="dw-pick">
          <div>
            <p className="dw-slate">Recommended course</p>
            <h3>{course.title}</h3>
            <p className="dw-meta">{course.level} · {course.weeks} weeks · {course.format}</p>
          </div>
          <CourseAction course={course} tone="signal" />
        </div>
      ) : stage.action ? (
        <div className="dw-actions"><a className="ui-button dw-button-signal" href={stage.action.href}>{stage.action.label} <Icon name="arrow" size={16} /></a></div>
      ) : null}
      <div className="dw-actions"><a className="dw-link" href="/talent/roadmap">View your full roadmap <Icon name="arrow" size={14} /></a><a className="dw-link" href="/talent/courses">Explore all courses <Icon name="arrow" size={14} /></a></div>
    </section>
  );
}

const STATE_LABEL = { done: 'Started', current: 'You are here', next: 'Up next' } as const;

/** The full roadmap as a learning path: one rail, numbered stages, and the course to take at each. */
export function RoadmapPath({ role }: { role: string | null }) {
  const { started, claims } = useJourney();
  const roadmap = roadmapFor(role);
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
  const states = stageStates(roadmap, started, claimCounts(claims).VERIFIED);
  const courses = roadmap.stages.map((s) => COURSES.find((c) => c.id === s.courseId)).filter((c): c is Course => Boolean(c));
  const begun = courses.filter((c) => started.includes(c.id)).length;
  const weeks = courses.reduce((sum, c) => sum + c.weeks, 0);
  const skills = new Set(courses.flatMap((c) => c.skills)).size;
  const at = Math.max(states.indexOf('current'), 0);
  return (
    <div className="rm">
      <section className="dw-scene rm-hero" aria-labelledby="path-heading">
        <Hero3d view="side" />
        <div className="rm-hero-main">
          <p className="dw-slate">{PATHWAYS[roadmap.pathway].name} learning path</p>
          <h1 id="path-heading">Become a <em>{roadmap.role}</em></h1>
          <p className="dw-sub">A guided path from your first lesson to a verified profile employers can trust. Take the stages in order, at your own pace.</p>
          <div className="dw-actions">
            <a className="ui-button dw-button-signal" href={`#stage-${roadmap.stages[at].id}`}>{begun ? 'Continue' : 'Start'} the path <Icon name="arrow" size={16} /></a>
            <a className="ui-button dw-button-line" href="/onboarding/talent">Change target role</a>
          </div>
        </div>
        <div className="rm-hero-card">
          <div className="rm-ring">
            <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${begun} of ${courses.length} courses started`}>
              <circle cx="38" cy="38" r="32" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="7" />
              <circle cx="38" cy="38" r="32" fill="none" stroke="#ffe600" strokeWidth="7" strokeLinecap="round" transform="rotate(-90 38 38)"
                strokeDasharray={`${(begun / courses.length) * 2 * Math.PI * 32} ${2 * Math.PI * 32}`} />
            </svg>
            <p><strong>{begun} of {courses.length}</strong><span>courses started</span></p>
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
          <div><dd>{skills}</dd><dt>Skills you’ll gain</dt></div>
        </dl>
      </section>

      <ol className="rm-path">
        {roadmap.stages.map((stage, i) => {
          const course = COURSES.find((c) => c.id === stage.courseId);
          return (
            <li key={stage.id} id={`stage-${stage.id}`} className={`rm-stage is-${states[i]}`} aria-current={states[i] === 'current' ? 'step' : undefined}>
              <span className="rm-node" aria-hidden="true">{states[i] === 'done' ? <Icon name="check" size={18} /> : i + 1}</span>
              <div className="rm-stage-head">
                <span className="dw-tag">{states[i] === 'done' && !stage.courseId ? 'Under way' : STATE_LABEL[states[i]]}</span>
                <h2>{stage.name}</h2>
                <p>{stage.body}</p>
              </div>
              {course ? (
                <article className="rm-course">
                  <div className="rm-thumb"><img src={`/images/people/${PATHWAYS[course.pathway].photo}.webp`} alt="" width={1200} height={1500} loading="lazy" decoding="async" /></div>
                  <div className="rm-course-body">
                    <h3>{course.title}</h3>
                    <p className="dw-meta">{course.provider}</p>
                    <p>{course.summary}</p>
                    <p className="dw-meta">{course.level} · {course.weeks} weeks · {course.format}</p>
                    <ul className="dw-chips">{course.skills.map((s) => <li key={s}>{s}</li>)}</ul>
                    <CourseAction course={course} />
                  </div>
                </article>
              ) : stage.action ? (
                <div className="rm-course rm-step">
                  <div className="rm-course-body">
                    <h3>{stage.id === 'verify' ? 'Submit your credentials for verification' : 'Share your verified profile'}</h3>
                    <p>{stage.id === 'verify' ? 'Add the skills, certificates and roles you have earned. Each is checked before it appears publicly.' : 'One link for employers and recruiters, showing only what has been verified.'}</p>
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

const TONE: Record<ClaimStatus, string> = { VERIFIED: 'is-verified', IN_REVIEW: 'is-review', TEST_DUE: 'is-needs' };

function StatusTag({ status }: { status: ClaimStatus }) {
  return <span className={`dw-tag ${TONE[status]}`}>{status === 'VERIFIED' ? <Icon name="check" size={12} /> : null}{CLAIM_STATUS[status].label}</span>;
}

/** Home summary: how much is verified, and what is still hidden. */
export function CredentialSummary() {
  const { claims } = useJourney();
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

const blank = { type: 'SKILL', title: '', issuer: '', year: '', evidenceUrl: '', route: 'CERTIFICATE', fileName: '' };
const ACTION: Record<ProofRoute, string> = { CERTIFICATE: 'Take the quiz', TEST: 'Take the skills test' };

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

/** One question at a time. Answers are checked only at the end. */
function Quiz({ claim, onDone, onClose }: { claim: Claim; onDone: (result: QuizResult) => void; onClose: () => void }) {
  const assessment = useMemo(() => assessmentFor(claim), [claim.id, claim.route, claim.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const [answers, setAnswers] = useState<(number | null)[]>(() => assessment.questions.map(() => null));
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);
  const uid = useId();
  const total = assessment.questions.length;
  const question = assessment.questions[at];
  const focusHeading = (el: HTMLHeadingElement | null) => el?.focus();

  if (result) {
    const verified = result.passed && claim.route === 'TEST';
    return (
      <section className="dw-quiz" aria-labelledby={`${uid}-h`}>
        <p className="dw-slate">{assessment.kind} · {claim.title}</p>
        <p className="dw-score">{result.score} of {result.total}</p>
        <h2 id={`${uid}-h`} tabIndex={-1} ref={focusHeading}>{!result.passed ? 'Not quite there yet.' : verified ? 'Passed. This skill is now verified.' : 'Passed. Your certificate is next.'}</h2>
        <p>{!result.passed ? `You need ${assessment.passMark} of ${result.total} to pass. Nothing is shown publicly, and you can try again whenever you are ready.`
          : verified ? 'It now appears on your public profile.'
          : 'A reviewer will now check the certificate you uploaded. It appears on your public profile once that check is complete.'}</p>
        <div className="dw-actions"><button type="button" className="ui-button ui-button-primary" onClick={onClose}>Back to credentials</button></div>
      </section>
    );
  }

  const finish = () => { const graded = gradeQuiz(assessment, answers); setResult(graded); onDone(graded); };
  return (
    <section className="dw-quiz" aria-labelledby={`${uid}-h`}>
      <div className="dw-quiz-top">
        <p className="dw-slate">{assessment.kind} · {claim.title}</p>
        <p className="dw-meta">Question {at + 1} of {total} · pass mark {assessment.passMark}</p>
      </div>
      <div className="dw-meter" aria-hidden="true"><i style={{ width: `${((at + 1) / total) * 100}%` }} /></div>
      <fieldset className="dw-answers" key={at}>
        <legend><h2 id={`${uid}-h`} tabIndex={-1} ref={at ? focusHeading : undefined}>{question.q}</h2></legend>
        {question.options.map((option, i) => (
          <label key={option}>
            <input type="radio" name={`${uid}-q${at}`} checked={answers[at] === i} onChange={() => setAnswers(answers.map((a, n) => (n === at ? i : a)))} />
            <span>{option}</span>
          </label>
        ))}
      </fieldset>
      <div className="dw-actions">
        <button type="button" className="ui-button ui-button-primary" disabled={answers[at] === null} onClick={() => (at === total - 1 ? finish() : setAt(at + 1))}>
          {at === total - 1 ? 'Submit answers' : 'Next question'} <Icon name="arrow" size={16} />
        </button>
        {at > 0 ? <button type="button" className="ui-button ui-button-ghost" onClick={() => setAt(at - 1)}>Back</button> : null}
        <button type="button" className="ui-link-button" onClick={onClose}>Leave and finish later</button>
      </div>
    </section>
  );
}

export function CredentialsManager() {
  const { claims, addClaim, removeClaim, setClaim } = useJourney();
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<Claim | null>(null);
  const [filter, setFilter] = useState<ClaimStatus | 'ALL'>('ALL');
  const [taking, setTaking] = useState<string | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const uid = useId();
  const counts = claimCounts(claims);
  const type = CLAIM_TYPES[form.type as ClaimType];
  const shown = claims.filter((c) => filter === 'ALL' || c.status === filter);
  const set = (key: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const active = claims.find((c) => c.id === taking);

  // The Home page's "Add a credential" link lands here with #add: open the form straight away.
  useEffect(() => { if (window.location.hash === '#add') setAdding(true); }, []);

  if (active) {
    return <Quiz key={active.id} claim={active} onDone={(result) => setClaim(applyResult(active, result))} onClose={() => setTaking(null)} />;
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateClaim(form);
    setErrors(found);
    if (Object.keys(found).length) { setAdded(null); return; }
    const claim = newClaim(form, `c-${Date.now().toString(36)}`);
    addClaim(claim);
    setAdded(claim);
    setForm({ ...blank, type: form.type, route: form.route });
    setFileKey(fileKey + 1);
    setFilter('ALL');
    setAdding(false);
  };

  const field = (key: 'title' | 'issuer' | 'year' | 'evidenceUrl', label: string, extra: { placeholder?: string; hint?: string; inputMode?: 'numeric' | 'url'; maxLength?: number } = {}) => {
    const id = `${uid}-${key}`;
    return (
      <div className={`ui-field${errors[key] ? ' has-error' : ''}`}>
        <div className="ui-label-row"><label htmlFor={id}>{label}</label></div>
        <input id={id} className="ui-input" value={form[key]} onChange={set(key)} placeholder={extra.placeholder} inputMode={extra.inputMode} maxLength={extra.maxLength ?? 200}
          aria-invalid={errors[key] ? true : undefined} aria-describedby={errors[key] ? `${id}-error` : extra.hint ? `${id}-hint` : undefined} />
        {errors[key] ? <p className="ui-error" id={`${id}-error`}>{errors[key]}</p> : extra.hint ? <p className="ui-hint" id={`${id}-hint`}>{extra.hint}</p> : null}
      </div>
    );
  };

  if (adding) {
    return (
      <section id="add" className="dw-card cr-form" aria-labelledby="add-heading">
        <div className="dw-head"><h2 id="add-heading">Add a credential</h2><button type="button" className="ui-link-button" onClick={() => { setAdding(false); setErrors({}); }}>Cancel</button></div>
        <form method="post" className="ui-form" onSubmit={submit} noValidate>
          <fieldset className="dw-types">
            <legend>What are you adding?</legend>
            {(Object.keys(CLAIM_TYPES) as ClaimType[]).map((t) => (
              <label key={t} className="dw-type">
                <input type="radio" name="type" value={t} checked={form.type === t} onChange={set('type')} />
                <span>{CLAIM_TYPES[t].label}</span>
              </label>
            ))}
          </fieldset>
          {field('title', 'Name', { placeholder: type.titleHint, maxLength: 120 })}
          <div className="dw-two">
            {field('issuer', type.issuerLabel, { maxLength: 120 })}
            {field('year', 'Year', { placeholder: '2026', inputMode: 'numeric', maxLength: 4 })}
          </div>

          <fieldset className="dw-pickroute">
            <legend>Do you have a certificate or document for this?</legend>
            {(Object.keys(ROUTES) as ProofRoute[]).map((r) => (
              <label key={r}>
                <input type="radio" name="route" value={r} checked={form.route === r} onChange={(e) => { setErrors({}); setForm({ ...form, route: e.target.value }); }} />
                <strong>{ROUTES[r].label}</strong><span>{ROUTES[r].hint}</span>
              </label>
            ))}
          </fieldset>

          {form.route === 'CERTIFICATE' ? (
            <>
              <div className={`dw-upload${errors.proof ? ' has-error' : ''}`}>
                <label htmlFor={`${uid}-file`} className="ui-label-row"><span>Upload your certificate</span></label>
                <input key={fileKey} id={`${uid}-file`} type="file" accept=".pdf,.png,.jpg,.jpeg" aria-describedby={`${uid}-file-hint`} aria-invalid={errors.proof ? true : undefined}
                  onChange={(e) => { setErrors({}); setForm({ ...form, fileName: e.target.files?.[0]?.name ?? '' }); }} />
                <p className="ui-hint" id={`${uid}-file-hint`}>PDF, JPG or PNG. A reference letter works for a role.</p>
                {errors.proof ? <p className="ui-error" role="alert">{errors.proof}</p> : null}
              </div>
              {field('evidenceUrl', 'Or a link to it (optional)', { placeholder: 'https://', inputMode: 'url' })}
            </>
          ) : (
            <p className="dw-testnote"><Icon name="info" size={18} /><span>You’ll take a <strong>skills test</strong> of {assessmentFor({ route: 'TEST', title: form.title }).questions.length} questions. Pass it and this is verified, with no certificate needed.</span></p>
          )}
          <div className="dw-actions">
            <button type="submit" className="ui-button ui-button-primary">Add credential <Icon name="arrow" size={16} /></button>
            <button type="button" className="ui-button ui-button-ghost" onClick={() => { setAdding(false); setErrors({}); }}>Cancel</button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <div className="dw-stack">
      <div className="cr-bar">
        <dl className="cr-stats">
          {(['VERIFIED', 'IN_REVIEW', 'TEST_DUE'] as const).map((s) => <div key={s}><dd>{counts[s]}</dd><dt>{CLAIM_STATUS[s].label}</dt></div>)}
        </dl>
        <button type="button" className="ui-button ui-button-primary" onClick={() => { setAdded(null); setAdding(true); }}><Icon name="plus" size={16} /> Add credential</button>
      </div>

      {added ? (
        <Alert tone="success">
          <strong>{added.title}</strong> was added. {added.route === 'CERTIFICATE' ? 'Take the short quiz to send your certificate for checking.' : 'Take the skills test to get it verified.'}{' '}
          <button type="button" className="ui-link-button" onClick={() => setTaking(added.id)}>{ACTION[added.route]}</button>
        </Alert>
      ) : null}

      <section className="dw-card cr-list" aria-labelledby="list-heading">
        <div className="cr-list-head">
          <h2 id="list-heading">Your credentials</h2>
          <div className="dw-filters" role="radiogroup" aria-label="Filter credentials by status">
            {(['ALL', 'VERIFIED', 'IN_REVIEW', 'TEST_DUE'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={filter === s} className="dw-filter" onClick={() => setFilter(s)}>
                {s === 'ALL' ? `All · ${claims.length}` : `${CLAIM_STATUS[s].label} · ${counts[s]}`}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? <p className="dw-meta cr-empty">Nothing here yet.</p> : (
          <>
            <div className="cr-cols" aria-hidden="true"><span>Credential</span><span>Verification</span><span>Status</span><span /></div>
            <ul className="cr-rows">
              {shown.map((c) => (
                <li key={c.id}>
                  <div className="cr-main">
                    <h3>{c.title}</h3>
                    <p className="dw-meta">{[CLAIM_TYPES[c.type].label, c.issuer, c.year].filter(Boolean).join(' · ')}</p>
                    {c.note ? <p className="dw-meta cr-fail">{c.note}</p> : null}
                  </div>
                  <Tracker claim={c} />
                  <div className="cr-status"><StatusTag status={c.status} /></div>
                  <div className="cr-act">
                    {c.status === 'TEST_DUE' ? <button type="button" className="ui-button ui-button-primary" onClick={() => setTaking(c.id)}>{c.quiz ? 'Try again' : ACTION[c.route]}</button> : null}
                    {c.status === 'VERIFIED' ? <span className="dw-meta"><Icon name="eye" size={14} /> On your profile</span>
                      : <button type="button" className="ui-link-button" onClick={() => removeClaim(c.id)} aria-label={`Remove ${c.title}`}>Remove</button>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <details className="cr-how">
        <summary>How verification works</summary>
        <div className="dw-routes">
          <div className="dw-route">
            <h3>With a certificate</h3>
            <p className="dw-meta">Upload it, take a short quiz, and a reviewer checks the certificate. Then it is verified.</p>
          </div>
          <div className="dw-route">
            <h3>Without a certificate</h3>
            <p className="dw-meta">Take a skills test. Pass it and the skill is verified, exactly the same on your profile.</p>
          </div>
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Public profile: preview and share

function ShareLink({ handle }: { handle: string }) {
  const [copied, setCopied] = useState(false);
  const path = `/league/${handle}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${window.location.origin}${path}`); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  };
  return (
    <div className="dw-share">
      <p className="dw-share-url"><Icon name="lock" size={14} /><span>{path}</span></p>
      <button type="button" className="ui-button ui-button-primary" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <a className="ui-button ui-button-ghost" href={path} target="_blank" rel="noreferrer">Open public page</a>
      <span className="dw-live" role="status">{copied ? 'Profile link copied to your clipboard.' : ''}</span>
    </div>
  );
}

/** Home card: a one-glance pointer to the public profile. */
export function ProfileTeaser({ handle }: { handle: string }) {
  const { claims } = useJourney();
  const counts = claimCounts(claims);
  return (
    <section className="dw-card" aria-labelledby="teaser-heading">
      <div className="dw-head"><h2 id="teaser-heading">Your public profile</h2><a className="dw-link" href="/talent/profile">Preview <Icon name="arrow" size={14} /></a></div>
      <p>One link you can share anywhere. It shows only what has been verified: <strong>{counts.VERIFIED}</strong> of your {claims.length} credentials today.</p>
      <ShareLink handle={handle} />
    </section>
  );
}

export function ProfilePreview({ name, headline, location, initials, handle }: { name: string; headline: string | null; location: string | null; initials: string; handle: string }) {
  const { claims } = useJourney();
  const counts = claimCounts(claims);
  const hidden = counts.IN_REVIEW + counts.TEST_DUE;
  return (
    <div className="dw-stack">
      <section className="dw-card" aria-labelledby="share-heading">
        <h2 id="share-heading">Share your profile</h2>
        <p className="dw-meta">Anyone with this link sees the page below. It never shows your email or phone number.</p>
        <ShareLink handle={handle} />
        {hidden ? (
          <Alert tone="info">{hidden} of your credentials {hidden === 1 ? 'is' : 'are'} hidden because {hidden === 1 ? 'it is' : 'they are'} not verified yet. <a href="/talent/credentials">Review them</a></Alert>
        ) : null}
      </section>
      <div className="dw-preview" aria-label="Preview of your public profile">
        <ProfileCard name={name} headline={headline} location={location} claims={claims} initials={initials} handle={handle} />
      </div>
    </div>
  );
}
