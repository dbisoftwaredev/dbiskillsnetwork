import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import { claimsFromPassport } from '../../../lib/journey';
import { getPassport, getTaxonomy } from '../data';
import { CredentialsManager } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: 'Credentials · Digital Stem League' };

export default function CredentialsPage() {
  return talentPage('/talent/credentials', (_me, token) => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Credentials</p>
        <h1>Credentials</h1>
        <p className="dw-sub">Everything here is checked before it appears on your public profile.</p>
      </header>
      <Credentials token={token} />
    </div>
  ));
}

async function Credentials({ token }: { token: string }) {
  const [passport, taxonomy] = await Promise.all([getPassport(token), getTaxonomy(token)]);
  if (!passport.ok) return <Alert>We couldn’t load your credentials just now. {passport.message} <a href="/talent/credentials">Try again</a></Alert>;
  return (
    <>
      {taxonomy.ok ? null : <Alert tone="info">The skills list couldn’t load, so adding is unavailable for now. {taxonomy.message}</Alert>}
      <CredentialsManager claims={claimsFromPassport(passport.data)} taxonomy={taxonomy.ok ? taxonomy.data.skills : []} skillIds={passport.data.skills.map((s) => s.skillId)} />
    </>
  );
}
