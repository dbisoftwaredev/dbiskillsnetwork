import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import type { Me } from '../../../lib/talent';
import { enrolment, getMyCourses, getPrograms } from '../data';
import { CourseBrowser } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: `Courses · ${BRAND_NAME}` };

export default function CoursesPage() {
  return talentPage('/talent/courses', (me, token) => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Courses</p>
        <h1>Learn what your roadmap asks for.</h1>
        <p className="dw-sub">{me.onboarding.targetOccupation ? <>Courses for <strong>{me.onboarding.targetOccupation}</strong> come first. Explore the rest any time.</> : 'Browse every pathway, then request a place in a cohort.'}</p>
      </header>
      <Courses me={me} token={token} />
    </div>
  ));
}

async function Courses({ me, token }: { me: Me; token: string }) {
  const [programs, mine] = await Promise.all([getPrograms(token), getMyCourses(token)]);
  if (!programs.ok) return <Alert>We couldn’t load courses just now. {programs.message} <a href="/talent/courses">Try again</a></Alert>;
  const enrollment = enrolment(mine);
  return (
    <>
      {mine.ok ? null : <Alert tone="info">We couldn’t check which courses you’ve joined. {mine.message}</Alert>}
      <CourseBrowser role={me.onboarding.targetOccupation} programs={programs.data.programs} enrolled={enrollment.cohorts} details={enrollment.details} />
    </>
  );
}
