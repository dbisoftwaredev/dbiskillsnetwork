import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { AppShell } from '../../../components/shells';
import { Heading, Icon } from '../../../components/ui';
import { homeFor, readChallenge, requireSession } from '../../../lib/session';
import { ConfirmMfaForm, StartMfaForm } from '../../auth/forms';
import { loadOrganizations, PartnerShell, selectOrganization } from '../../organization/workspace';

export const metadata: Metadata = { title: `Security · ${BRAND_NAME}` };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ step?: string; org?: string }> }) {
  const params = await searchParams;
  const here = params.org ? `/account/security?org=${encodeURIComponent(params.org)}` : '/account/security';
  const session = await requireSession(here);
  const challenge = await readChallenge();
  const verifying = params.step === 'verify' && Boolean(challenge.token);
  const home = await homeFor(session);
  const body = (
    <>
      <p className="ui-back pw-print-hide"><a href={home}>← Back</a></p>
      <Heading eyebrow="Account" title="Security" />
      <section className="ui-card ui-card-narrow" aria-labelledby="mfa-heading">
        <span className="ui-card-icon"><Icon name="mail" /></span>
        <h2 id="mfa-heading">{verifying ? 'Enter the code we sent' : 'Email sign-in codes'}</h2>
        {verifying ? (
          <>
            <p>We sent a 6-digit code to <strong>{session.email}</strong>.</p>
            <ConfirmMfaForm secondsLeft={challenge.secondsLeft} home={home} challengeToken={challenge.token} />
            <p className="ui-muted"><a href={here}>Didn’t get it? Start again</a></p>
          </>
        ) : (
          <>
            <p>Each time you sign in, we’ll also ask for a code sent to your email. Turning this on signs you out of your other devices.</p>
            <p className="ui-muted">Email codes are only as secure as your mailbox, so protect your email account too.</p>
            <StartMfaForm />
          </>
        )}
      </section>
    </>
  );

  if (session.accountType === 'ORGANIZATION_REPRESENTATIVE') {
    const orgs = await loadOrganizations(session);
    const selected = selectOrganization(orgs, params.org);
    return (
      <PartnerShell email={session.email} orgs={orgs} selectedOrgId={selected?.id} section="security">
        {body}
      </PartnerShell>
    );
  }

  return <AppShell email={session.email}>{body}</AppShell>;
}
