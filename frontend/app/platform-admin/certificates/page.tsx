import type { Metadata } from 'next';
import AdminPage from '../admin-page';

export const metadata: Metadata = {
  title: 'Certificates · DBI Platform Admin',
};

export default function PlatformAdminCertificatesPage() {
  return <AdminPage page="certificates" />;
}
