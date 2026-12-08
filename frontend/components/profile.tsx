import type { ReactNode } from 'react';
import { Icon } from './ui';
import { publicClaims, type Claim, type ClaimType } from '../lib/journey';

// Section names follow the professional-profile convention people already know how to read.
const SECTIONS: { type: ClaimType; title: string }[] = [
  { type: 'ROLE', title: 'Experience' },
  { type: 'CERTIFICATION', title: 'Licenses & certifications' },
  { type: 'ACHIEVEMENT', title: 'Honors & achievements' },
];

const Seal = ({ size = 13 }: { size?: number }) => <span className="pp-seal" aria-hidden="true"><Icon name="check" size={size} /></span>;
const Logo = ({ name }: { name: string }) => <span className="pp-logo" aria-hidden="true">{(name.trim().charAt(0) || '•').toUpperCase()}</span>;

/** The shareable profile. It is handed every credential but only ever renders the verified ones,
 *  and it never shows contact details. Used for the public page and for the owner's preview. */
export function ProfileCard({ name, headline, location, claims, initials, handle, actions, promo }: {
  name: string; headline: string | null; location: string | null; claims: Claim[]; initials: string;
  handle?: string; actions?: ReactNode; promo?: ReactNode;
}) {
  const verified = publicClaims(claims);
  const skills = verified.filter((c) => c.type === 'SKILL');
  const count = (type: ClaimType) => verified.filter((c) => c.type === type).length;
  // Like the current employer and school beside a name: the most recent verified role and certificate.
  const orgs = (['ROLE', 'CERTIFICATION'] as const).map((type) => verified.find((c) => c.type === type && c.issuer)).filter((c): c is Claim => Boolean(c));

  return (
    <article className="pp">
      <div className="pp-grid">
        <div className="pp-col">
          <section className="pp-card" aria-label="Profile summary">
            <div className="pp-cover" />
            <div className="pp-top">
              <span className="pp-avatar" aria-hidden="true">{initials}</span>
              <div className="pp-id">
                <div className="pp-name"><h1>{name}</h1><span className="pp-badge"><Seal size={11} />Verified profile</span></div>
                <p className="pp-headline">{headline ?? 'Digital Stem League member'}</p>
                <p className="pp-meta">{location ? `${location} · ` : ''}<strong>{verified.length} verified {verified.length === 1 ? 'credential' : 'credentials'}</strong></p>
              </div>
              {orgs.length ? (
                <ul className="pp-orgs" aria-label="Verified organizations">
                  {orgs.map((c) => <li key={c.id}><Logo name={c.issuer} />{c.issuer}</li>)}
                </ul>
              ) : null}
              {actions ? <div className="pp-actions">{actions}</div> : null}
            </div>
          </section>

          {verified.length === 0 ? (
            <section className="pp-card pp-empty"><div className="pp-card-body">
              <h2>Nothing verified yet</h2>
              <p>This profile only shows information that has been checked. Verified skills, certificates and experience will appear here.</p>
            </div></section>
          ) : null}

          {SECTIONS.map(({ type, title }) => {
            const items = verified.filter((c) => c.type === type);
            if (!items.length) return null;
            return (
              <section key={type} className="pp-card" aria-labelledby={`pp-${type}`}><div className="pp-card-body">
                <h2 id={`pp-${type}`}>{title}</h2>
                <ul className="pp-rows">
                  {items.map((c) => (
                    <li key={c.id}>
                      <Logo name={c.issuer || c.title} />
                      <div>
                        <h3>{c.title}</h3>
                        {c.issuer ? <p className="pp-org">{c.issuer}</p> : null}
                        {c.year ? <p>{type === 'CERTIFICATION' ? 'Issued ' : ''}{c.year}</p> : null}
                        {c.verifiedBy ? <p className="pp-by"><Seal size={10} />Verified by {c.verifiedBy}</p> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div></section>
            );
          })}

          {skills.length ? (
            <section className="pp-card" aria-labelledby="pp-skills"><div className="pp-card-body">
              <div className="pp-card-head"><h2 id="pp-skills">Skills</h2><span>{skills.length} verified</span></div>
              <ul className="pp-skills">
                {skills.map((c) => (
                  <li key={c.id}>
                    <h3>{c.title}</h3>
                    <p><Seal size={10} />{[c.issuer, c.verifiedBy ? `verified by ${c.verifiedBy}` : null].filter(Boolean).join(' · ') || 'Verified'}</p>
                  </li>
                ))}
              </ul>
            </div></section>
          ) : null}
        </div>

        <aside className="pp-side" aria-label="About this profile">
          <section className="pp-card"><div className="pp-card-body">
            <span className="pp-shield"><Icon name="shield" size={24} /></span>
            <h2>Verified only</h2>
            <p>Every skill, certificate and role on this page was checked before it was shown. Unverified claims are never displayed, and contact details are kept private.</p>
            <dl className="pp-facts">
              <div><dt>Experience</dt><dd>{count('ROLE')}</dd></div>
              <div><dt>Certifications</dt><dd>{count('CERTIFICATION')}</dd></div>
              <div><dt>Skills</dt><dd>{count('SKILL')}</dd></div>
              <div><dt>Achievements</dt><dd>{count('ACHIEVEMENT')}</dd></div>
            </dl>
          </div></section>
          {handle ? (
            <section className="pp-card"><div className="pp-card-body">
              <h2>Public profile link</h2>
              <a className="pp-url" href={`/league/${handle}`}>/league/{handle}</a>
            </div></section>
          ) : null}
          {promo}
        </aside>
      </div>
    </article>
  );
}
