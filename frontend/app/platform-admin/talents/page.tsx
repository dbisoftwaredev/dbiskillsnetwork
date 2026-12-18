import type { Metadata } from 'next';
import AdminPage from '../admin-page';

export const metadata: Metadata = {
  title: 'Talents · DBI Platform Admin',
};

export default function PlatformAdminTalentsPage() {
  return <AdminPage page="talents" />;
}
