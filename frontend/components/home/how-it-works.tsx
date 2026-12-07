'use client';

import { useEffect, useRef, useState } from 'react';

const STEPS = [
  { name: 'Discover', body: 'Pick a dream role and see where you stand today, before you even sign up.', photo: 't-data', alt: 'A young woman with a backpack and notebook, smiling as she walks across campus' },
  { name: 'Verify', body: 'Prove what you can do through practical, calibrated assessments.', photo: 't-software', alt: 'A young man standing outside, working on a laptop' },
  { name: 'Diagnose', body: 'Get an honest, explainable view of the gaps between you and the role.', photo: 'g-mentoring', alt: 'Two young women talking and laughing on a sofa' },
  { name: 'Develop', body: 'Follow courses, labs, mentors and sponsored pathways matched to those gaps.', photo: 't-network', alt: 'Two young women laughing together outdoors' },
  { name: 'Connect', body: 'Reach real jobs, contracts, deployments and projects that fit your evidence.', photo: 'community-together', alt: 'A group of young people laughing as one is handed an envelope' },
  { name: 'Measure', body: 'Track your growth, and help employers and funders see what works.', photo: 'g-learning', alt: 'Graduates in gowns celebrating together' },
];
const HOLD = 4200; // milliseconds each step stays on screen

/** How it works: the steps on one side, a photo for the current step on the other. The steps take
 *  turns on their own; pointing at, focusing or choosing one holds it. Nothing is hidden: every
 *  step's name is always visible, and on phones each step is its own card with its photo. */
export function HowItWorks() {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [auto, setAuto] = useState(false);

  // Rotate only on wide screens, while the section is on screen, and never under reduced motion.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const wide = window.matchMedia('(min-width: 961px)');
    let seen = false;
    const decide = () => setAuto(seen && wide.matches && !calm.matches && !document.hidden);
    const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; decide(); }, { threshold: 0.35 });
    watch.observe(el);
    wide.addEventListener('change', decide); calm.addEventListener('change', decide); document.addEventListener('visibilitychange', decide);
    return () => { watch.disconnect(); wide.removeEventListener('change', decide); calm.removeEventListener('change', decide); document.removeEventListener('visibilitychange', decide); };
  }, []);

  const running = auto && !held;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setAt((n) => (n + 1) % STEPS.length), HOLD);
    return () => window.clearTimeout(timer);
  }, [running, at]);

  return (
    <div className={`hw${running ? ' is-running' : ''}`} ref={root} style={{ ['--hold' as string]: `${HOLD}ms` }}
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false); }}>
      <ol className="hw-steps">
        {STEPS.map((step, i) => (
          <li key={step.name} className={i === at ? 'is-on' : undefined}>
            <button type="button" aria-current={i === at ? 'step' : undefined} onClick={() => setAt(i)} onPointerEnter={() => setAt(i)}>
              <span className="hw-no" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <span className="hw-text"><strong>{step.name}</strong><span><span>{step.body}</span></span></span>
            </button>
            <img className="hw-card-photo" src={`/images/people/${step.photo}.webp`} alt="" width={1200} height={1500} loading="lazy" decoding="async" />
            <i className="hw-bar" aria-hidden="true" key={i === at ? `on-${at}` : 'off'} />
          </li>
        ))}
      </ol>
      <div className="hw-stage">
        {STEPS.map((step, i) => (
          <img key={step.name} className={i === at ? 'is-on' : undefined} src={`/images/people/${step.photo}.webp`} alt={i === at ? step.alt : ''} aria-hidden={i === at ? undefined : true}
            width={1200} height={1500} loading="lazy" decoding="async" />
        ))}
        <p className="hw-caption" aria-hidden="true"><span>{String(at + 1).padStart(2, '0')}/{String(STEPS.length).padStart(2, '0')}</span>{STEPS[at].name}</p>
      </div>
    </div>
  );
}
