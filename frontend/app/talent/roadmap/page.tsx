import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import { claimCounts, claimsFromPassport } from '../../../lib/journey';
import type { Me } from '../../../lib/talent';
import { enrolment, firstError, getMyCourses, getPassport, getPrograms } from '../data';
import { RoadmapPath } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: `Roadmap · ${BRAND_NAME}` };

export default function RoadmapPage() {
  return talentPage('/talent/roadmap', (me, token) => (
    <div className="tw-page">
      <Roadmap me={me} token={token} />
    </div>
  ));
}

async function Roadmap({ me, token }: { me: Me; token: string }) {
  const [programs, courses, passport] = await Promise.all([getPrograms(token), getMyCourses(token), getPassport(token)]);
  if (!programs.ok) return <Alert>We couldn’t load your roadmap just now. {programs.message} <a href="/talent/roadmap">Try again</a></Alert>;
  const enrolled = enrolment(courses);
  const problem = firstError(courses, passport);
  return (
    <>
      {problem ? <Alert tone="info">Your progress may be out of date. {problem}</Alert> : null}
      <RoadmapPath role={me.onboarding.targetOccupation} programs={programs.data.programs} enrolledCohorts={enrolled.cohorts} enrolledPrograms={enrolled.programs} details={enrolled.details}
        verifiedCount={passport.ok ? claimCounts(claimsFromPassport(passport.data)).VERIFIED : 0} />
    </>
  );
}
