import AdminPage from '../../admin-page';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminPage page="sponsorships" sponsorshipId={id} />;
}
