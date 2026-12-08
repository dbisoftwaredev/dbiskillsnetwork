import type { Metadata } from 'next';
import { RoadmapPath } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: 'Roadmap · Digital Stem League' };

export default function RoadmapPage() {
  return talentPage('/talent/roadmap', (me) => (
    <div className="tw-page">
      <RoadmapPath role={me.onboarding.targetOccupation} />
    </div>
  ));
}
