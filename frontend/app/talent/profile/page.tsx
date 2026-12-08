import type { Metadata } from 'next';
import { handleFor } from '../../../lib/journey';
import { initials } from '../../../lib/talent';
import { ProfilePreview } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: 'Public profile · Digital Stem League' };

export default function ProfilePage() {
  return talentPage('/talent/profile', (me) => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Public profile</p>
        <h1>The profile you can stand behind.</h1>
        <p className="dw-sub">Everything on it has been verified, so employers can trust what they see.</p>
      </header>
      <ProfilePreview name={me.profile.displayName ?? 'Your name'} headline={me.onboarding.targetOccupation} location={me.profile.location}
        initials={initials(me)} handle={handleFor(me.profile.displayName, me.email)} />
    </div>
  ));
}
