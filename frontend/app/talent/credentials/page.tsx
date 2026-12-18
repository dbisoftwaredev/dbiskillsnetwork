import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { Alert } from '../../../components/ui';
import { api } from '../../../lib/api';
import { asEntryList } from '../../../lib/entries';
import { claimsFromPassport } from '../../../lib/journey';
import { getPassport, getTaxonomy } from '../data';
import { CredentialsManager } from '../journey-ui';
import { talentPage } from '../load';
import { PrivateEntries } from './entries';

export const metadata: Metadata = { title: `Credentials · ${BRAND_NAME}` };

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
  const [passport, taxonomy, privateEntries] = await Promise.all([
    getPassport(token), getTaxonomy(token), api<unknown>('/talent/profile/me/entries', { method: 'GET', token }),
  ]);
  if (!passport.ok) return <Alert>We couldn’t load your credentials just now. {passport.message} <a href="/talent/credentials">Try again</a></Alert>;
  return (
    <>
      {taxonomy.ok ? null : <Alert tone="info">The skills list couldn’t load, so adding is unavailable for now. {taxonomy.message}</Alert>}
      {privateEntries.ok ? null : <Alert tone="info">We couldn’t load your private profile. {privateEntries.message}</Alert>}
      <PrivateEntries entries={privateEntries.ok ? asEntryList(privateEntries.data) : []} />
      <CredentialsManager
        claims={claimsFromPassport(passport.data)}
        taxonomy={taxonomy.ok ? taxonomy.data.skills : []}
        skillIds={passport.data.skills.map((s) => s.skillId)}
        recipientName={passport.data.displayName ?? undefined}
        handle={passport.data.handle}
      />
    </>
  );
}
