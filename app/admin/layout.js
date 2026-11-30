import AdminShell from '@/components/admin/AdminShell';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }) {
  await requireAdminPage('/admin');
  return <AdminShell>{children}</AdminShell>;
}
