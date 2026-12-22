import AdminShell from '@/components/admin/AdminShell';
import { requireAdminPage } from '@/lib/adminPage';

// Not the lock on its own: Next skips a layout the browser says it already has,
// so every page in here calls requireAdminPage() too (test/adminPages.test.mjs).
export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }) {
  await requireAdminPage('/admin');
  return <AdminShell>{children}</AdminShell>;
}
