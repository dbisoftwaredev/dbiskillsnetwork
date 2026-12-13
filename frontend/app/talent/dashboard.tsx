import { Alert } from '../../components/ui';
import { claimsFromPassport, claimCounts } from '../../lib/journey';
import { firstName, goalLabel, greeting, personaLabel, type Me } from '../../lib/talent';
import { enrolment, firstError, getMyCourses, getPassport, getPrograms } from './data';
import { CredentialSummary, ProfileTeaser, RoadmapHero } from './journey-ui';

/** Home: where the journey starts for this person's target role, then what is verified and how to share it. */
export async function TalentDashboard({ me, token }: { me: Me; token: string }) {
  const name = firstName(me);
  const role = me.onboarding.targetOccupation;
  const [programs, courses, passport] = await Promise.all([getPrograms(token), getMyCourses(token), getPassport(token)]);
  const claims = passport.ok ? claimsFromPassport(passport.data) : [];
  const enrolled = enrolment(courses);
  const problem = firstError(programs, courses, passport);
  return (
    <div className="tw-page">
      <header className="dw-hello tw-in" style={{ ['--d' as string]: '0ms' }}>
        <h1>{greeting()}{name ? `, ${name}` : ''}.</h1>
        <p className="dw-sub">{role ? <>Here is your roadmap to <strong>{role}</strong>.</> : 'Set a target role and we’ll build your roadmap.'}</p>
      </header>

      {problem ? <Alert>Some of your dashboard couldn’t load just now. {problem} <a href="/talent">Try again</a></Alert> : null}

      <div className="tw-in" style={{ ['--d' as string]: '80ms' }}>
        <RoadmapHero role={role} programs={programs.ok ? programs.data.programs : []} enrolledCohorts={enrolled.cohorts} enrolledPrograms={enrolled.programs} details={enrolled.details}
          verifiedCount={claimCounts(claims).VERIFIED} />
      </div>

      {passport.ok ? (
        <div className="dw-row tw-in" style={{ ['--d' as string]: '240ms' }}>
          <CredentialSummary claims={claims} />
          <ProfileTeaser handle={passport.data.handle} visibility={passport.data.passportVisibility} claims={claims} />
        </div>
      ) : null}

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
