import type { Metadata } from 'next';
import { ProfileCard } from '../../../components/profile';
import { Brand } from '../../../components/ui';
import { PUBLIC_SAMPLE, nameFromHandle } from '../../../lib/journey';

// Public, shareable profile. UI prototype: there is no profile API yet, so this page shows sample
// verified credentials under the name in the link and says so. It never shows contact details.
export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  return { title: `${nameFromHandle(handle)} · Verified profile · Digital Stem League`, robots: { index: false } };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const name = nameFromHandle(handle);
  const initials = name.split(' ').slice(0, 2).map((p) => p.charAt(0)).join('');
  return (
    <div className="ui dw pp-page">
      <a className="ui-skip" href="#content">Skip to content</a>
      <header className="pp-bar">
        <Brand />
        <div className="pp-bar-actions">
          <a className="ui-button dw-button-line pp-bar-quiet" href="/auth/login">Sign in</a>
          <a className="ui-button dw-button-signal" href="/auth/signup">Join free</a>
        </div>
      </header>
      <main id="content" className="pp-main">
        <ProfileCard name={name} headline="Data Analyst" location="Lagos, Nigeria" claims={PUBLIC_SAMPLE} initials={initials} handle={handle}
          actions={<a className="ui-button ui-button-primary" href="/auth/signup">Build a profile like this</a>}
          promo={(
            <section className="pp-card pp-promo"><div className="pp-card-body">
              <h2>Show what you can really do.</h2>
              <p>Get your skills, certificates and experience verified, then share one link employers can trust.</p>
              <a className="ui-button dw-button-signal" href="/auth/signup">Join free</a>
            </div></section>
          )} />
      </main>
    </div>
  );
}
