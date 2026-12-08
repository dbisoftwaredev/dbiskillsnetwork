import type { Metadata } from 'next';
import { CredentialsManager } from '../journey-ui';
import { talentPage } from '../load';

export const metadata: Metadata = { title: 'Credentials · Digital Stem League' };

export default function CredentialsPage() {
  return talentPage('/talent/credentials', () => (
    <div className="tw-page">
      <header className="dw-hello">
        <p className="dw-slate">Credentials</p>
        <h1>Credentials</h1>
        <p className="dw-sub">Everything here is checked before it appears on your public profile.</p>
      </header>
      <CredentialsManager />
    </div>
  ));
}
