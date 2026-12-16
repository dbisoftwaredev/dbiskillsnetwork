import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import { claimsFromPassport } from '../../../lib/journey';
import { initials, type Me } from '../../../lib/talent';
import { getPassport } from '../data';
import { ProfilePreview } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: `Public profile · ${BRAND_NAME}` };

export default function ProfilePage() {
  return talentPage('/talent/profile', (me, token) => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Public profile</p>
        <h1>The profile you can stand behind.</h1>
        <p className="dw-sub">Everything on it has been verified, so employers can trust what they see.</p>
      </header>
      <Profile me={me} token={token} />
    </div>
  ));
}

async function Profile({ me, token }: { me: Me; token: string }) {
  const passport = await getPassport(token);
  if (!passport.ok) return <Alert>We couldn’t load your profile just now. {passport.message} <a href="/talent/profile">Try again</a></Alert>;
  const p = passport.data;
  return (
    <ProfilePreview name={p.displayName ?? me.profile.displayName ?? 'Your name'} headline={p.headline ?? p.targetOccupation ?? me.onboarding.targetOccupation}
      location={p.location ?? me.profile.location} initials={initials(me)} handle={p.handle} visibility={p.passportVisibility} claims={claimsFromPassport(p)} />
  );
}
