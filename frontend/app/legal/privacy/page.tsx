import type { Metadata } from 'next';
import { LegalPage } from '../legal';

export const metadata: Metadata = { title: 'Privacy Notice · Digital Stem League' };

export default function Privacy() {
  return <LegalPage title="Privacy Notice" />;
}
