import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { LegalPage } from '../legal';

export const metadata: Metadata = { title: `Privacy Notice · ${BRAND_NAME}` };

export default function Privacy() {
  return <LegalPage title="Privacy Notice" />;
}
