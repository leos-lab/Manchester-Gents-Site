import { redirect } from 'next/navigation';

// Per-night photo consent is gone: the photography notice replaced it.
// Old links (emails, bookmarks) land on the notice.
export default function EventConsentRedirect() {
  redirect('/photo-notice');
}
