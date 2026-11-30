import NightEditor from '@/components/admin/NightEditor';
import { PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';

export const metadata = { title: 'Plan a night | Manchester Gents admin' };

// Plan a new night: the night editor with nothing filled in.
export default function AdminCreateEventPage() {
  return <NightEditor apiBase={(process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '')} siteSlug={PINSTRIPE_SITE_SLUG} />;
}
