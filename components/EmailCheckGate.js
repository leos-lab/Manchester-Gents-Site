'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { isOpenBeforeEmailCheck, needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';

// Round every page (app/layout.js): a signed-in member who hasn't confirmed
// their email sees "Check your email" (/verify-email) instead, apart from the
// few pages open to them. The API refuses them too (lib/apiV1.js emailCheck).
export default function EmailCheckGate({ children }) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const blocked = needsEmailCheck(session?.user) && !isOpenBeforeEmailCheck(pathname);

  useEffect(() => {
    if (blocked) router.replace(verifyEmailHref(`${pathname}${window.location.search}`));
  }, [blocked, pathname, router]);

  return blocked ? null : children;
}
