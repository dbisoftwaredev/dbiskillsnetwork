import type { Metadata } from 'next';
import AdminPage from '../admin-page';

export const metadata: Metadata = {
  title: 'Courses · DBI Platform Admin',
};

export default function PlatformAdminCoursesPage() {
  return <AdminPage page="programs" />;
}
