import { redirect } from 'next/navigation';

// Security is part of Settings now.
export default function AdminSecurityPage() {
  redirect('/admin/settings');
}
