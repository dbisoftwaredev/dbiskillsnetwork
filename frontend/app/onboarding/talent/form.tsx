'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Brand, Field, Icon, describedBy } from '../../../components/ui';
import { GENDERS, LOCAL_KEYS, MARITAL_STATUSES, PROFILE_KEYS, validateProfile, type ProfileKey, type ProfileValues } from '../../../lib/profile';
import { GOALS, PERSONAS, ROLE_SUGGESTIONS } from '../../../lib/talent';
import { request } from '../../../lib/client';
import { completeProfile } from './requests';

const STORE = 'dsl.profile.v1';
type State = { code: string; name: string; lgas: string[] };
type Load = 'loading' | 'ready' | 'failed';

function Save({ label, pending }: { label: string; pending: boolean }) {
  return <button type="submit" className="ui-button ui-button-primary" disabled={pending}>{pending ? 'Saving…' : label} <Icon name="arrow" size={16} /></button>;
}

const STEPS: { title: string; lede: string; short: string; photo: string; keys: ProfileKey[] }[] = [
  { title: 'First, tell us about you', lede: 'Use your names as they appear on your official documents.', short: 'About you', photo: 't-data', keys: ['firstName', 'otherNames', 'surname', 'dateOfBirth', 'gender', 'maritalStatus'] },
  { title: 'Where are you from?', lede: 'This helps us bring opportunities and programmes closer to you.', short: 'Where you’re from', photo: 't-network', keys: ['stateOfOrigin', 'lgaOfOrigin', 'stateOfResidence'] },
  { title: 'What are you aiming for?', lede: 'Your goal and target role shape the roadmap we build for you.', short: 'Your goal', photo: 't-software', keys: ['primaryGoal', 'targetOccupation', 'persona'] },
];

/** A row of radio buttons that fills the width of its card. */
function Radios({ name, label, options, value, error, onPick }: {
  name: ProfileKey; label: string; options: readonly { value: string; label: string }[]; value: string; error?: string; onPick: (value: string) => void;
}) {
  return (
    <fieldset className={`ui-field pf-radios${error ? ' has-error' : ''}`} aria-describedby={error ? `pf-${name}-error` : undefined}>
      <legend>{label}</legend>
      <div style={{ ['--n' as string]: options.length }}>
        {options.map((o) => (
          <label key={o.value} className="pf-radio"><input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onPick(o.value)} required /><span>{o.label}</span></label>
        ))}
      </div>
      {error ? <p className="ui-error" id={`pf-${name}-error`}>{error}</p> : null}
    </fieldset>
  );
}

/** Complete your profile in three short steps, so nobody faces every question at once. All
 *  answers are sent together by the last step. States and their local governments come from
 *  GET /api/v1/locations/states, the list the API checks the answers against. */
export function ProfileForm({ initial, editing, exit }: { initial: ProfileValues; editing: boolean; exit: ReactNode }) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<ProfileKey, string>>>({});
  const [at, setAt] = useState(0);
  const [states, setStates] = useState<State[]>([]);
  const [statesLoad, setStatesLoad] = useState<Load>('loading');
  const [attempt, setAttempt] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const focusOn = useRef<ProfileKey | null>(null);
  const last = at === STEPS.length - 1;
  const step = STEPS[at];

  // A draft left in this browser by an unfinished visit refills whatever the API does not hold yet.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORE) ?? 'null') as Partial<ProfileValues> | null;
      if (saved) setValues((v) => ({ ...v, ...Object.fromEntries(LOCAL_KEYS.filter((k) => !v[k] && typeof saved[k] === 'string').map((k) => [k, saved[k] as string])) }));
    } catch { /* start from what the server knows */ }
  }, []);

  useEffect(() => {
    let live = true;
    setStatesLoad('loading');
    void request<{ states: State[] }>('/locations/states', { method: 'GET' }).then((result) => {
      if (!live) return;
      if (result.ok && Array.isArray(result.data?.states)) { setStates(result.data.states); setStatesLoad('ready'); } else setStatesLoad('failed');
    });
    return () => { live = false; };
  }, [attempt]);

  const lgas = states.find((s) => s.name === values.stateOfOrigin)?.lgas ?? [];
  const check = () => validateProfile(values, new Date(), statesLoad === 'ready' ? lgas : undefined);

  const stepOf = (key: ProfileKey) => STEPS.findIndex((s) => s.keys.includes(key));
  /** Shows problems and opens the step holding the first one. True when there is nothing to fix. */
  const report = (found: Partial<Record<ProfileKey, string>>, keys: readonly ProfileKey[]) => {
    const mine = Object.fromEntries(keys.filter((k) => found[k]).map((k) => [k, found[k]])) as Partial<Record<ProfileKey, string>>;
    setErrors(mine);
    const first = keys.find((k) => mine[k]);
    if (!first) return true;
    focusOn.current = first; moved.current = true;
    if (stepOf(first) === at) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); else setAt(stepOf(first));
    return false;
  };

  // Moving between steps puts focus on the field to fix, or on the new step's heading.
  useEffect(() => {
    if (!moved.current) return;
    const field = focusOn.current ? form.current?.querySelector<HTMLElement>(`[name="${focusOn.current}"]`) : null;
    focusOn.current = null;
    (field ?? title.current)?.focus();
    window.scrollTo({ top: 0 });
  }, [at]);

  const remember = () => { try { window.localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(LOCAL_KEYS.map((k) => [k, values[k]])))); } catch { /* still saves the rest */ } };
  const go = (to: number) => { moved.current = true; setErrors({}); setAt(to); };
  const next = () => { remember(); if (report(check(), step.keys)) go(at + 1); };

  const set = (key: ProfileKey, value: string) => {
    setValues((v) => ({ ...v, [key]: value, ...(key === 'stateOfOrigin' ? { lgaOfOrigin: '' } : {}) }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const text = (key: ProfileKey, error?: string, hint?: string) => ({
    id: `pf-${key}`, name: key, value: values[key], 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy(`pf-${key}`, error, hint),
  });
  const err = (key: ProfileKey) => errors[key];

  return (
    <div className="pf-shell">
      <aside className="pf-side">
        <div className="pf-photos" aria-hidden="true">
          {STEPS.map((x, i) => <img key={x.photo} className={i === at ? 'is-on' : undefined} src={`/images/people/${x.photo}.webp`} alt="" width={1200} height={1500} decoding="async" />)}
        </div>
        <Brand />
        <div className="pf-side-body">
          <p className="pf-side-title">{editing ? 'Edit your profile' : 'Complete your profile'}</p>
          <p className="pf-side-lede">Three short steps, about two minutes. Then your roadmap is ready.</p>
          <ol className="pf-steps">
            {STEPS.map((s, i) => (
              <li key={s.short} className={i === at ? 'is-on' : i < at ? 'is-done' : undefined} aria-current={i === at ? 'step' : undefined}>
                <span className="pf-dot" aria-hidden="true">{i < at ? <Icon name="check" size={14} /> : i + 1}</span>
                {i < at ? <button type="button" onClick={() => go(i)}>{s.short}<span className="dw-live"> (done, go back to edit)</span></button> : <span>{s.short}</span>}
              </li>
            ))}
          </ol>
        </div>
        {exit ? <div className="pf-exit">{exit}</div> : null}
      </aside>

      <main id="content" className="pf-main">
        <form method="post" ref={form} className="pf-form" noValidate onSubmit={async (e) => {
          e.preventDefault();
          if (!last) { next(); return; }
          remember();
          if (pending || !report(check(), PROFILE_KEYS)) return;
          setPending(true);
          setFailure('');
          // Stays busy on success: the dashboard is already loading.
          const problem = await completeProfile(values).catch(() => 'Something went wrong on our side. Please try again.');
          if (problem) { setFailure(problem); setPending(false); }
          else try { window.localStorage.removeItem(STORE); } catch { /* the draft is harmless */ }
        }}>
          <div className="pf-progress" role="progressbar" aria-label="Profile progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={at + 1} aria-valuetext={`Step ${at + 1} of ${STEPS.length}: ${step.short}`}>
            {STEPS.map((s, i) => <i key={s.short} className={i <= at ? 'is-on' : undefined} />)}
          </div>
          <div className="pf-head">
            <p className="dw-slate">Step {at + 1} of {STEPS.length}</p>
            <h1 ref={title} tabIndex={-1}>{step.title}</h1>
            <p className="pf-lede">{step.lede}</p>
          </div>
          {failure ? <Alert>{failure}</Alert> : null}
          {statesLoad === 'failed' ? (
            <Alert>We couldn’t load the list of states. <button type="button" className="pf-retry" onClick={() => setAttempt((n) => n + 1)}>Try again</button></Alert>
          ) : null}

          <div className="pf-step" hidden={at !== 0}>
            <div className="pf-grid pf-grid-2">
              <Field id="pf-firstName" label="First name" error={err('firstName')}>
                <input className="ui-input" type="text" autoComplete="given-name" maxLength={38} {...text('firstName', err('firstName'))} onChange={(e) => set('firstName', e.target.value)} required />
              </Field>
              <Field id="pf-otherNames" label="Other names" error={err('otherNames')}>
                <input className="ui-input" type="text" autoComplete="additional-name" maxLength={38} placeholder="Optional" {...text('otherNames', err('otherNames'))} onChange={(e) => set('otherNames', e.target.value)} />
              </Field>
              <Field id="pf-surname" label="Surname" error={err('surname')}>
                <input className="ui-input" type="text" autoComplete="family-name" maxLength={38} {...text('surname', err('surname'))} onChange={(e) => set('surname', e.target.value)} required />
              </Field>
              <Field id="pf-dateOfBirth" label="Date of birth" error={err('dateOfBirth')}>
                <input className="ui-input" type="date" autoComplete="bday" {...text('dateOfBirth', err('dateOfBirth'))} onChange={(e) => set('dateOfBirth', e.target.value)} required />
              </Field>
            </div>
            <Radios name="gender" label="Gender" options={GENDERS} value={values.gender} error={err('gender')} onPick={(v) => set('gender', v)} />
            <div className="pf-grid">
              <Field id="pf-maritalStatus" label="Marital status" error={err('maritalStatus')}>
                <select className="ui-input ui-select" {...text('maritalStatus', err('maritalStatus'))} onChange={(e) => set('maritalStatus', e.target.value)} required>
                  <option value="">Select</option>
                  {MARITAL_STATUSES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </Field>
            </div>
          </div>

          <div className="pf-step" hidden={at !== 1}>
            <div className="pf-grid pf-grid-2">
              <Field id="pf-stateOfOrigin" label="State of origin" error={err('stateOfOrigin')}>
                <select className="ui-input ui-select" {...text('stateOfOrigin', err('stateOfOrigin'))} onChange={(e) => set('stateOfOrigin', e.target.value)} disabled={statesLoad !== 'ready'} required>
                  <option value="">{statesLoad === 'loading' ? 'Loading states…' : 'Select a state'}</option>
                  {states.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                </select>
              </Field>
              <Field id="pf-lgaOfOrigin" label="Local government of origin" error={err('lgaOfOrigin')}>
                <select className="ui-input ui-select" {...text('lgaOfOrigin', err('lgaOfOrigin'))} onChange={(e) => set('lgaOfOrigin', e.target.value)} disabled={!values.stateOfOrigin || statesLoad !== 'ready'} required>
                  <option value="">{statesLoad === 'loading' ? 'Loading local governments…' : values.stateOfOrigin ? 'Select a local government' : 'Choose a state first'}</option>
                  {lgas.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </Field>
            </div>
            <div className="pf-grid">
              <Field id="pf-stateOfResidence" label="State of residence" error={err('stateOfResidence')}>
                <select className="ui-input ui-select" {...text('stateOfResidence', err('stateOfResidence'))} onChange={(e) => set('stateOfResidence', e.target.value)} disabled={statesLoad !== 'ready'} required>
                  <option value="">{statesLoad === 'loading' ? 'Loading states…' : 'Select a state'}</option>
                  {states.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                </select>
              </Field>
            </div>
          </div>

          <div className="pf-step" hidden={at !== 2}>
            <fieldset className={`ui-field pf-goals${err('primaryGoal') ? ' has-error' : ''}`} aria-describedby={err('primaryGoal') ? 'pf-goal-error' : undefined}>
              <legend>What do you want to achieve?</legend>
              <div>
                {GOALS.map((g) => (
                  <label key={g.value} className="pf-goal">
                    <input type="radio" name="primaryGoal" value={g.value} checked={values.primaryGoal === g.value} onChange={() => set('primaryGoal', g.value)} required />
                    <span><strong>{g.label}</strong><small>{g.hint}</small></span>
                    <i className="pf-tick" aria-hidden="true"><Icon name="check" size={13} /></i>
                  </label>
                ))}
              </div>
              {err('primaryGoal') ? <p className="ui-error" id="pf-goal-error">{err('primaryGoal')}</p> : null}
            </fieldset>
            <div className="pf-grid pf-grid-2">
              <Field id="pf-targetOccupation" label="Role you’re aiming for" error={err('targetOccupation')}>
                <input className="ui-input" type="text" list="pf-roles" maxLength={120} placeholder="For example, Data Analyst" autoComplete="off" {...text('targetOccupation', err('targetOccupation'))}
                  onChange={(e) => set('targetOccupation', e.target.value)} required />
                <datalist id="pf-roles">{ROLE_SUGGESTIONS.map((r) => <option key={r} value={r} />)}</datalist>
              </Field>
              <Field id="pf-persona" label="Where you are in your career" error={err('persona')}>
                <select className="ui-input ui-select" {...text('persona', err('persona'))} onChange={(e) => set('persona', e.target.value)}>
                  <option value="">Optional</option>
                  {PERSONAS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </Field>
            </div>
          </div>

          <div className="pf-actions">
            {at > 0 ? <button type="button" className="ui-button ui-button-ghost" onClick={() => go(at - 1)}>Back</button> : null}
            {last ? <Save label={editing ? 'Save profile' : 'Open my dashboard'} pending={pending} />
              : <button type="submit" className="ui-button ui-button-primary">Continue <Icon name="arrow" size={16} /></button>}
          </div>
        </form>
      </main>
    </div>
  );
}
