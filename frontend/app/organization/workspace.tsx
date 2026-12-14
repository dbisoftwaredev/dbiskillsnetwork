import type { ReactNode } from 'react';
import { PartnerNav } from '../../components/partner-nav';
import { SignOutForm } from '../../components/sign-out';
import { Brand } from '../../components/ui';
import type { Organization } from '../../lib/api';
import { api } from '../../lib/api';
import type { PartnerSection } from '../../lib/partner';
import type { Session } from '../../lib/session';

export async function loadOrganizations(session: Session): Promise<Organization[]> {
  const list = await api<Organization[]>('/organizations', { method: 'GET', token: session.accessToken });
  return list.ok ? list.data : [];
}

export function selectOrganization(orgs: Organization[], orgId?: string) {
  return orgs.find((org) => org.id === orgId) ?? orgs[0];
}

export function PartnerShell({
  email, orgs, selectedOrgId, section, children,
}: {
  email: string;
  orgs: Pick<Organization, 'id' | 'name' | 'role' | 'verificationStatus'>[];
  selectedOrgId?: string;
  section: PartnerSection;
  children: ReactNode;
}) {
  return (
    <div className="ui tw pw">
      <a className="ui-skip" href="#content">Skip to content</a>
      <aside className="tw-side" aria-label="Partner Workspace">
        <div className="pw-side-brand">
          <Brand />
          <p className="pw-workspace-title">Partner Workspace</p>
        </div>
        <PartnerNav orgs={orgs} selectedOrgId={selectedOrgId} section={section} />
        <div className="tw-side-foot">
          <div className="tw-me">
            <span className="tw-avatar" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
            <span className="tw-me-text"><strong>Partner</strong><span>{email}</span></span>
          </div>
          <SignOutForm />
        </div>
      </aside>
      <main id="content" className="tw-main">
        <div className="tw-page">{children}</div>
      </main>
    </div>
  );
}
