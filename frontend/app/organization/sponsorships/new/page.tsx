import { BRAND_NAME } from '../../../../lib/brand';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Alert, Heading } from '../../../../components/ui';
import { api } from '../../../../lib/api';
import { withOrg } from '../../../../lib/partner';
import type { ProgramList } from '../../../../lib/programs';
import { requireSession } from '../../../../lib/session';
import { loadOrganizations, PartnerShell, selectOrganization } from '../../workspace';
import { SponsorshipRequestForm } from '../forms';

export const metadata: Metadata = { title: `Send Sponsorship Request · ${BRAND_NAME}` };

type StateList = { states: { name: string; lgas: string[] }[] };

export default async function NewSponsorshipPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const params = await searchParams;
  const here = withOrg('/organization/sponsorships/new', params.org);
  const session = await requireSession(here);
  if (session.accountType !== 'ORGANIZATION_REPRESENTATIVE') redirect('/talent');

  const orgs = await loadOrganizations(session);
  const organization = selectOrganization(orgs, params.org);
  const [programs, states] = await Promise.all([
    api<ProgramList>('/programs', { method: 'GET', token: session.accessToken }),
    api<StateList>('/locations/states', { method: 'GET', token: session.accessToken }),
  ]);
  const catalogue = programs.ok ? programs.data.programs : [];
  const places = states.ok ? states.data.states : [];
  const defaultName = session.email.split('@')[0]?.replace(/[._-]+/g, ' ') ?? session.email;

  return (
    <PartnerShell email={session.email} orgs={orgs} selectedOrgId={organization?.id} section="new">
      <Heading eyebrow="Sponsorships" title="Send Sponsorship Request">
        Choose the funding party, the programmes to support, and the amount in Nigerian naira. DBI issues an invoice when the pledge is received.
      </Heading>
      {!programs.ok ? <Alert>{programs.message}</Alert> : null}
      {catalogue.length ? (
        <section className="ui-card ui-card-narrow">
          <SponsorshipRequestForm programs={catalogue} states={places} orgs={orgs} selectedOrgId={organization?.id}
            defaultName={defaultName} />
        </section>
      ) : programs.ok ? <Alert tone="info">No programmes are open for sponsorship yet.</Alert> : null}
    </PartnerShell>
  );
}
