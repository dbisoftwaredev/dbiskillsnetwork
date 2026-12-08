import { firstName, goalLabel, greeting, personaLabel, type Me } from '../../lib/talent';
import { handleFor } from '../../lib/journey';
import { CredentialSummary, ProfileTeaser, RoadmapHero } from './journey-ui';

/** Home: where the journey starts for this person's target role, then what is verified and how to share it. */
export function TalentDashboard({ me }: { me: Me }) {
  const name = firstName(me);
  const role = me.onboarding.targetOccupation;
  return (
    <div className="tw-page">
      <header className="dw-hello tw-in" style={{ ['--d' as string]: '0ms' }}>
        <h1>{greeting()}{name ? `, ${name}` : ''}.</h1>
        <p className="dw-sub">{role ? <>Here is your roadmap to <strong>{role}</strong>.</> : 'Set a target role and we’ll build your roadmap.'}</p>
      </header>

      <div className="tw-in" style={{ ['--d' as string]: '80ms' }}><RoadmapHero role={role} /></div>

      <div className="dw-row tw-in" style={{ ['--d' as string]: '240ms' }}>
        <CredentialSummary />
        <ProfileTeaser handle={handleFor(me.profile.displayName, me.email)} />
      </div>

      <section className="dw-card tw-in" style={{ ['--d' as string]: '320ms' }} aria-labelledby="career-heading">
        <div className="dw-head"><h2 id="career-heading">Your profile</h2><a className="dw-link" href="/onboarding/talent">Edit</a></div>
        <dl className="tw-facts">
          <div><dt>Goal</dt><dd>{goalLabel(me.onboarding.primaryGoal)}</dd></div>
          <div><dt>Target role</dt><dd>{role}</dd></div>
          <div><dt>Career stage</dt><dd>{personaLabel(me.onboarding.persona) ?? <span className="tw-missing">Not set</span>}</dd></div>
          <div><dt>Location</dt><dd>{me.profile.location ?? <span className="tw-missing">Not set</span>}</dd></div>
        </dl>
      </section>
    </div>
  );
}
