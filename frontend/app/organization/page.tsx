import { BRAND_NAME } from '../../lib/brand';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Alert, Heading, Icon } from '../../components/ui';
import { api, type Member, type Organization } from '../../lib/api';
import { canManageRole, ROLE_LABELS, VERIFICATION_LABELS, type InviteRole } from '../../lib/rules';
import { requireSession } from '../../lib/session';
import { EditOrganizationForm, InviteForm, RemoveMemberButton } from './forms';
import { OrgSwitcher, PartnerWorkspacePanels } from '../../components/partner-nav';
import { PartnerShell, selectOrganization } from './workspace';

export const metadata: Metadata = { title: `Partner Workspace · ${BRAND_NAME}` };

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default async function OrganizationHome({ searchParams }: { searchParams: Promise<{ org?: string; created?: string; joined?: string }> }) {
  const params = await searchParams;
  const here = `/organization${params.org ? `?org=${encodeURIComponent(params.org)}` : ''}`;
  const session = await requireSession(here);
  if (session.accountType !== 'ORGANIZATION_REPRESENTATIVE') redirect('/talent');

  const list = await api<Organization[]>('/organizations', { method: 'GET', token: session.accessToken });
  if (!list.ok) {
    return (
      <PartnerShell email={session.email} orgs={[]} section="dashboard">
        <Heading title="Partner Workspace" />
        <Alert>{list.message}</Alert>
      </PartnerShell>
    );
  }

  const orgs = list.data;
  const organization = selectOrganization(orgs, params.org);

  return (
    <PartnerShell email={session.email} orgs={orgs} selectedOrgId={organization?.id} section="dashboard">
      {params.created && organization ? <Alert tone="success">Your workspace is ready. Next, invite your team.</Alert> : null}
      {params.joined && organization ? <Alert tone="success">You’ve joined {organization.name}.</Alert> : null}

      {organization ? (
        <OrgDashboard sessionSub={session.sub} token={session.accessToken} orgs={orgs} organization={organization}
          created={Boolean(params.created)} joined={Boolean(params.joined)} />
      ) : (
        <EmptyPartnerHome />
      )}
    </PartnerShell>
  );
}

async function OrgDashboard({
  sessionSub, token, orgs, organization, created, joined,
}: {
  sessionSub: string; token: string; orgs: Organization[]; organization: Organization; created?: boolean; joined?: boolean;
}) {
  const members = await api<Member[]>(`/organizations/${organization.id}/members`, { method: 'GET', token });
  const role = organization.role ?? (members.ok ? members.data.find((m) => m.userId === sessionSub)?.role : undefined);
  const canEdit = role === 'OWNER' || role === 'ADMIN';
  const invitable = (['ADMIN', 'RECRUITER', 'REVIEWER'] as InviteRole[]).filter((target) => canManageRole(role, target));
  const status = VERIFICATION_LABELS[organization.verificationStatus];
  const orgQuery = `?org=${encodeURIComponent(organization.id)}`;

  return (
    <>
      <div className="ui-org-head">
        <span className="ui-org-mark" aria-hidden="true">{organization.name.charAt(0).toUpperCase()}</span>
        <div>
          <Heading eyebrow={role ? `Partner Workspace · ${ROLE_LABELS[role]}` : 'Partner Workspace'} title={organization.name} />
          <p className="ui-org-meta">
            <span className={`ui-badge ui-badge-${status.tone}`}>{status.label}</span>
            {organization.sector ? <span>{organization.sector}</span> : null}
            {organization.cacRegistrationNumber ? <span>CAC {organization.cacRegistrationNumber}</span> : null}
          </p>
        </div>
      </div>

      <OrgSwitcher orgs={orgs} selectedOrgId={organization.id} />

      {organization.verificationStatus !== 'VERIFIED' ? (
        <Alert tone="info">
          {organization.verificationStatus === 'PENDING_REVIEW'
            ? 'DBI is reviewing your organization. You can still send a sponsorship request while verification is in progress.'
            : organization.cacRegistrationNumber
              ? 'DBI verification isn’t open yet. You can still fund training programmes from Sponsorships.'
              : 'Add your CAC registration number so DBI can verify your organization when verification opens. Sponsorships are available now.'}
        </Alert>
      ) : null}

      <PartnerWorkspacePanels created={created} joined={joined}
        overview={<SponsorshipShortcuts orgQuery={orgQuery} />}
        profile={(
          <section className="ui-card" aria-labelledby="profile-heading">
            <div className="ui-card-head"><h2 id="profile-heading">Organization profile</h2></div>
            {canEdit ? (
              <EditOrganizationForm organizationId={organization.id}
                initial={{ name: organization.name, cac: organization.cacRegistrationNumber ?? '', sector: organization.sector ?? '' }} />
            ) : (
              <dl className="ui-details">
                <div><dt>Name</dt><dd>{organization.name}</dd></div>
                <div><dt>CAC number</dt><dd>{organization.cacRegistrationNumber ?? 'Not added'}</dd></div>
                <div><dt>Sector</dt><dd>{organization.sector ?? 'Not added'}</dd></div>
              </dl>
            )}
          </section>
        )}
        team={(
          <section className="ui-card" aria-labelledby="team-heading">
            <div className="ui-card-head">
              <h2 id="team-heading">Team</h2>
              {members.ok ? <span className="ui-muted">{members.data.length} {members.data.length === 1 ? 'member' : 'members'}</span> : null}
            </div>
            {members.ok ? (
              <ul className="ui-members">
                {members.data.map((member) => (
                  <li key={member.userId}>
                    <span className="ui-avatar" aria-hidden="true">{member.email.charAt(0).toUpperCase()}</span>
                    <span className="ui-member-main">
                      <span className="ui-member-email">{member.email}{member.userId === sessionSub ? <span className="ui-muted"> (you)</span> : null}</span>
                      <span className="ui-muted">Joined {dateFormat.format(new Date(member.joinedAt))}</span>
                    </span>
                    <span className="ui-role-tag">{ROLE_LABELS[member.role]}</span>
                    <span className="ui-member-action">
                      {member.userId !== sessionSub && canManageRole(role, member.role)
                        ? <RemoveMemberButton organizationId={organization.id} userId={member.userId} email={member.email} />
                        : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <Alert>{members.message}</Alert>}

            {invitable.length ? (
              <div className="ui-subsection">
                <h3>Invite a teammate</h3>
                <InviteForm organizationId={organization.id} roles={invitable} />
              </div>
            ) : <p className="ui-muted">Only owners and admins can invite teammates.</p>}
          </section>
        )}
      />
    </>
  );
}

function EmptyPartnerHome() {
  return (
    <>
      <Heading eyebrow="Overview" title="Partner Workspace">
        Fund training programmes as an individual or on behalf of an organization. Adding an organization is optional.
      </Heading>
      <SponsorshipShortcuts orgQuery="" />
      <section className="ui-card" aria-labelledby="add-org-heading">
        <h2 id="add-org-heading">Organization setup</h2>
        <p>If you represent a company or institution, you can add its details when you are ready. Individual sponsors can skip this and send a pledge now.</p>
        <p><a className="ui-button ui-button-ghost" href="/onboarding/organization">Add Organization Details</a></p>
      </section>
    </>
  );
}

function SponsorshipShortcuts({ orgQuery }: { orgQuery: string }) {
  return (
    <div className="pw-shortcuts">
      <a className="ui-card pw-shortcut" href={`/organization/sponsorships/new${orgQuery}`}>
        <span className="ui-card-icon"><Icon name="plus" /></span>
        <strong>Send Sponsorship Request</strong>
        <span>Pledge funding for one or more training programmes. Available before verification.</span>
      </a>
      <a className="ui-card pw-shortcut" href={`/organization/sponsorships${orgQuery}`}>
        <span className="ui-card-icon"><Icon name="mail" /></span>
        <strong>My Sponsorships &amp; Invoices</strong>
        <span>Open pledge status, invoices and receipts.</span>
      </a>
    </div>
  );
}
