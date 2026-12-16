import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ProfileCard } from '../../../components/profile';
import { Brand } from '../../../components/ui';
import { api } from '../../../lib/api';
import { skillClaim } from '../../../lib/journey';
import { readSession } from '../../../lib/session';
import type { PublicPassport } from '../../../lib/talent';

// Public, shareable profile from GET /passport/public/:handle. The API decides who may see it
// (public, verified employers only, or the owner) and never returns contact details.

const load = cache(async (handle: string) => {
  const session = await readSession();
  return api<PublicPassport>(`/passport/public/${encodeURIComponent(handle)}`, { method: 'GET', token: session?.accessToken });
});

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const result = await load(handle);
  const name = result.ok ? result.data.displayName ?? 'Member' : 'Profile';
  return { title: `${name} · Verified profile · ${BRAND_NAME}`, robots: { index: false } };
}

function Shell({ children }: { children: React.ReactNode }) {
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
      <main id="content" className="pp-main">{children}</main>
    </div>
  );
}

export default async function PublicProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const result = await load(handle);
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok) {
    const restricted = result.status === 403;
    return (
      <Shell>
        <section className="pp-card pp-empty"><div className="pp-card-body">
          <h1>{restricted ? 'This profile is private' : 'We couldn’t load this profile'}</h1>
          <p>{restricted ? 'Its owner has chosen who can see it. If they shared it with employers, sign in with a verified employer account.' : result.message}</p>
          {restricted ? <a className="ui-button ui-button-primary" href={`/auth/login?next=${encodeURIComponent(`/league/${handle}`)}`}>Sign in</a> : null}
        </div></section>
      </Shell>
    );
  }
  const p = result.data;
  const name = p.displayName ?? `${BRAND_NAME} member`;
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('');
  const claims = p.skills.map((s) => skillClaim(s));
  return (
    <Shell>
      <ProfileCard name={name} headline={p.headline ?? p.targetOccupation} location={p.location} claims={claims} initials={initials} handle={p.handle}
        actions={<a className="ui-button ui-button-primary" href="/auth/signup">Build a profile like this</a>}
        promo={(
          <section className="pp-card pp-promo"><div className="pp-card-body">
            <h2>Show what you can really do.</h2>
            <p>Get your skills and certificates verified, then share one link employers can trust.</p>
            <a className="ui-button dw-button-signal" href="/auth/signup">Join free</a>
          </div></section>
        )} />
    </Shell>
  );
}
