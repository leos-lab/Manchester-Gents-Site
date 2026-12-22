import { redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/adminPage';

// Security is part of Settings now.
export default async function AdminSecurityPage() {
  await requireAdminPage();
  redirect('/admin/settings');
}
