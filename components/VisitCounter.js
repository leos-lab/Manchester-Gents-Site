'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { createVisitCounter } from '@/lib/visitChoice';

// Outside the component, so it lasts as long as the tab's copy of the site.
const count = createVisitCounter();

// Says which page is being looked at (lib/visitChoice.js, app/api/visit). The
// address is read from the window, not useSearchParams, which would stop pages
// being static.
export default function VisitCounter() {
  const pathname = usePathname();
  useEffect(() => {
    count(window);
  }, [pathname]);
  return null;
}
