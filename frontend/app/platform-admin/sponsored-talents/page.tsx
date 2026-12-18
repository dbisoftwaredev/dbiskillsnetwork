import type { Metadata } from 'next';
import AdminPage from '../admin-page';

export const metadata: Metadata = {
  title: 'Sponsored Talents · DBI Platform Admin',
};

export default function PlatformAdminSponsoredTalentsPage() {
  return <AdminPage page="sponsored-talents" />;
}
