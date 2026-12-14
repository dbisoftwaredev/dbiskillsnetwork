'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { withOrg, type PartnerOrg, type PartnerSection } from '../lib/partner';

type NavIcon = 'home' | 'list' | 'plus' | 'jobs' | 'people' | 'building' | 'team' | 'shield';

const PATHS: Record<NavIcon, ReactNode> = {
  home: <path d="M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5" />,
  list: <><path d="M8 7h12M8 12h12M8 17h12" /><circle cx="4.5" cy="7" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="17" r="1" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  jobs: <><rect x="3.5" y="7" width="17" height="12.5" rx="2.5" /><path d="M9 7V5.5A1.5 1.5 0 0110.5 4h3A1.5 1.5 0 0115 5.5V7M3.5 12.5h17" /></>,
  people: <><circle cx="9" cy="8" r="2.6" /><circle cx="16" cy="9" r="2.2" /><path d="M3.8 19c.9-3.2 3.2-4.8 5.2-4.8 2.3 0 4.2 1.8 5 4.8M14.2 14.4c1.6-.2 3.3.8 4.2 3.6" /></>,
  building: <><path d="M4.5 20.5V5.5l8-2.5v17.5M12.5 8.5h7v12M2.5 20.5h19" /><path d="M7.5 8.5h2M7.5 12h2M7.5 15.5h2M15.5 12h1.5M15.5 15.5h1.5" /></>,
  team: <><circle cx="12" cy="8" r="3.2" /><path d="M5 19.5c1.1-3.3 3.6-5 7-5s5.9 1.7 7 5" /></>,
  shield: <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z" />,
};

function Glyph({ name }: { name: NavIcon }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

function useHash() {
  const [hash, setHash] = useState('');
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return hash;
}

function LinkItem({ href, current, icon, children }: { href: string; current: boolean; icon: NavIcon; children: string }) {
  return (
    <a href={href} className="tw-nav-item" aria-current={current ? 'page' : undefined}>
      <Glyph name={icon} />{children}
    </a>
  );
}

function SoonItem({ icon, children }: { icon: NavIcon; children: string }) {
  return (
    <span className="tw-nav-item is-soon" aria-disabled="true">
      <Glyph name={icon} />{children}<small>Soon</small>
    </span>
  );
}

export function PartnerNav({ orgs, selectedOrgId, section }: { orgs: PartnerOrg[]; selectedOrgId?: string; section: PartnerSection }) {
  const hash = useHash();
  const orgId = selectedOrgId ?? orgs[0]?.id;
  const showOrganization = Boolean(orgId);
  const dashboard = section === 'dashboard' && hash !== '#profile' && hash !== '#team';

  return (
    <nav className="tw-nav pw-nav" aria-label="Partner workspace">
      <div className="tw-nav-group">
        <p className="tw-nav-group-label">Overview</p>
        <LinkItem href={withOrg('/organization', orgId)} current={dashboard} icon="home">Dashboard</LinkItem>
      </div>
      <div className="tw-nav-group">
        <p className="tw-nav-group-label">Sponsorships</p>
        <LinkItem href={withOrg('/organization/sponsorships', orgId)} current={section === 'sponsorships' || section === 'detail'} icon="list">My Sponsorships &amp; Invoices</LinkItem>
        <LinkItem href={withOrg('/organization/sponsorships/new', orgId)} current={section === 'new'} icon="plus">Send Sponsorship Request</LinkItem>
      </div>
      <div className="tw-nav-group">
        <p className="tw-nav-group-label">Opportunities</p>
        <SoonItem icon="jobs">Post an Opportunity</SoonItem>
        <SoonItem icon="people">Applicants</SoonItem>
      </div>
      {showOrganization ? (
        <div className="tw-nav-group">
          <p className="tw-nav-group-label">Organization</p>
          <LinkItem href={withOrg('/organization#profile', orgId)} current={section === 'dashboard' && hash === '#profile'} icon="building">Verification &amp; Profile</LinkItem>
          <LinkItem href={withOrg('/organization#team', orgId)} current={section === 'dashboard' && hash === '#team'} icon="team">Team Members</LinkItem>
        </div>
      ) : null}
      <div className="tw-nav-group">
        <p className="tw-nav-group-label">Account</p>
        <LinkItem href={withOrg('/account/security', orgId)} current={section === 'security'} icon="shield">Security</LinkItem>
      </div>
    </nav>
  );
}

/** Dashboard overview stays visible; profile and team only mount for their hash targets. */
export function PartnerWorkspacePanels({
  created, joined, overview, profile, team,
}: {
  created?: boolean;
  joined?: boolean;
  overview: ReactNode;
  profile: ReactNode;
  team: ReactNode;
}) {
  const hash = useHash();
  useEffect(() => {
    if ((created || joined) && !window.location.hash) window.location.hash = 'team';
  }, [created, joined]);
  const panel = hash === '#profile' ? 'profile'
    : hash === '#team' || ((created || joined) && hash !== '#profile') ? 'team'
    : 'overview';
  return (
    <>
      <div hidden={panel !== 'overview'}>{overview}</div>
      <div id="profile" hidden={panel !== 'profile'}>{profile}</div>
      <div id="team" hidden={panel !== 'team'}>{team}</div>
    </>
  );
}

export function OrgSwitcher({ orgs, selectedOrgId }: { orgs: PartnerOrg[]; selectedOrgId?: string }) {
  const hash = useHash();
  if (orgs.length < 2) return null;
  return (
    <nav className="ui-switcher" aria-label="Your organizations">
      {orgs.map((org) => (
        <a key={org.id} href={`/organization?org=${encodeURIComponent(org.id)}${hash}`}
          aria-current={org.id === selectedOrgId ? 'page' : undefined}>{org.name}</a>
      ))}
    </nav>
  );
}
