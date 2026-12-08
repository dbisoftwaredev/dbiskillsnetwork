import type { Metadata } from 'next';
import { CourseBrowser } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: 'Courses · Digital Stem League' };

export default function CoursesPage() {
  return talentPage('/talent/courses', (me) => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Courses</p>
        <h1>Learn what your roadmap asks for.</h1>
        <p className="dw-sub">{me.onboarding.targetOccupation ? <>Courses for <strong>{me.onboarding.targetOccupation}</strong> come first. Explore the rest any time.</> : 'Browse every pathway, then enrol or apply for a place.'}</p>
      </header>
      <CourseBrowser role={me.onboarding.targetOccupation} />
    </div>
  ));
}
