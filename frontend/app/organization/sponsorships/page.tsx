import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Alert, Heading } from '../../../components/ui';
import { OrgSwitcher } from '../../../components/partner-nav';
import { api } from '../../../lib/api';
import { withOrg } from '../../../lib/partner';
import { requireSession } from '../../../lib/session';
import {
  asSponsorshipList, filterSponsorships, formatNgn, SPONSORSHIP_STATUS_LABELS, statusTone, type SponsorshipListItem,
} from '../../../lib/sponsorships';
import { loadOrganizations, PartnerShell, selectOrganization } from '../workspace';

export const metadata: Metadata = { title: `My Sponsorships & Invoices · ${BRAND_NAME}` };

export default async function SponsorshipsPage({ searchParams }: { searchParams: Promise<{ org?: string; funding?: string }> }) {
  const params = await searchParams;
  const here = withOrg('/organization/sponsorships', params.org);
  const session = await requireSession(here);
  if (session.accountType !== 'ORGANIZATION_REPRESENTATIVE') redirect('/talent');

  const orgs = await loadOrganizations(session);
  const organization = selectOrganization(orgs, params.org);
  const orgId = organization?.id;
  const result = await api<unknown>('/sponsorships/me', { method: 'GET', token: session.accessToken });
  const items = result.ok ? asSponsorshipList(result.data) : [];
  const funding = params.funding || (orgId ? orgId : 'all');
  const shown = filterSponsorships(items, funding, orgId);

  return (
    <PartnerShell email={session.email} orgs={orgs} selectedOrgId={orgId} section="sponsorships">
      <Heading eyebrow="Sponsorships" title="My Sponsorships & Invoices">
        Pledge status, amounts in Nigerian naira, and the invoice or receipt DBI issued for each request.
      </Heading>
      <p className="ui-muted">This list comes from every pledge you can bill for — personal requests plus organizations where you are an owner or admin. Switching organizations in the sidebar does not hide the rest; use the filters below.</p>
      <OrgSwitcher orgs={orgs} selectedOrgId={orgId} />
      <FundingChips orgs={orgs} orgId={orgId} funding={funding} />
      <p><a className="ui-button ui-button-primary" href={withOrg('/organization/sponsorships/new', orgId)}>Send Sponsorship Request</a></p>
      {!result.ok ? <Alert>{result.message}</Alert> : (
        <SponsorshipTable items={shown} orgId={orgId} filteredEmpty={Boolean(items.length) && !shown.length} />
      )}
    </PartnerShell>
  );
}

function FundingChips({
  orgs, orgId, funding,
}: {
  orgs: { id: string; name: string }[];
  orgId?: string;
  funding: string;
}) {
  const href = (next: string) => {
    const base = withOrg('/organization/sponsorships', orgId);
    return `${base}${base.includes('?') ? '&' : '?'}funding=${encodeURIComponent(next)}`;
  };
  const chips = [
    { id: 'all', label: 'All pledges' },
    { id: 'personal', label: 'Personal' },
    ...orgs.map((org) => ({ id: org.id, label: org.name })),
  ];
  if (chips.length <= 2 && !orgs.length) return null;
  return (
    <nav className="ui-switcher" aria-label="Sponsorship funding">
      {chips.map((chip) => (
        <a key={chip.id} href={href(chip.id)} aria-current={funding === chip.id ? 'page' : undefined}>{chip.label}</a>
      ))}
    </nav>
  );
}

function SponsorshipTable({ items, orgId, filteredEmpty }: { items: SponsorshipListItem[]; orgId?: string; filteredEmpty?: boolean }) {
  if (!items.length) {
    return (
      <section className="ui-card">
        <p>{filteredEmpty ? 'No pledges match this filter.' : 'You have not sent a sponsorship request yet.'}</p>
        <p><a href={withOrg('/organization/sponsorships/new', orgId)}>Send a sponsorship request</a></p>
      </section>
    );
  }

  return (
    <ul className="pw-pledge-list">
      {items.map((item) => {
        const href = withOrg(`/organization/sponsorships/${item.id}`, orgId);
        const status = SPONSORSHIP_STATUS_LABELS[item.status] ?? item.status;
        return (
          <li key={item.id} className="ui-card">
            <div className="pw-pledge-head">
              <h2>{item.sponsorName}</h2>
              <span className={`ui-badge ui-badge-${statusTone(item.status)}`}>{status}</span>
            </div>
            <p className="pw-pledge-amount">{formatNgn(item.amountNgn)}</p>
            <p className="ui-muted">
              {item.sponsorType === 'ORGANIZATION' ? 'Organization pledge' : 'Personal pledge'}
              {item.programs.length ? ` · ${item.programs.map((program) => program.title).join(', ')}` : ''}
            </p>
            <p className="pw-pledge-docs">
              {item.invoiceNumber ? <a href={href}>Invoice {item.invoiceNumber}</a> : null}
              {item.receiptNumber ? <a href={href}>Receipt {item.receiptNumber}</a> : null}
              <a href={href}>View details</a>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
