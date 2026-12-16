import { BRAND_NAME } from '../../../lib/brand';
import type { Metadata } from 'next';
import { LegalPage } from '../legal';

export const metadata: Metadata = { title: `Terms of Use · ${BRAND_NAME}` };

export default function Terms() {
  return <LegalPage title="Terms of Use" />;
}
