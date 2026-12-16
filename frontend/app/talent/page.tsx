import { BRAND_NAME } from '../../lib/brand';
import type { Metadata } from 'next';
import { TalentDashboard } from './dashboard';
import { talentPage } from './load';

export const metadata: Metadata = { title: `Home · ${BRAND_NAME}` };

export default function TalentHome() {
  return talentPage('/talent', (me, token) => <TalentDashboard me={me} token={token} />);
}
