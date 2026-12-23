'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import BottomBar from '@/components/ui/BottomBar';
import styles from './AdminShell.module.css';

export const NAV = [
  { href: '/admin', label: 'Overview', match: (p) => p === '/admin' },
  {
    href: '/admin/events',
    label: 'Nights',
    match: (p) => p.startsWith('/admin/events') || p.startsWith('/admin/create-event') || (/^\/events\/[^/]+\/(admin|assets)/.test(p) && !p.endsWith('/door'))
  },
  // Only from a week before a night until a week after it (counts.door).
  { href: '/admin/door', label: 'On the door', door: true, match: (p) => p === '/admin/door' || /^\/events\/[^/]+\/admin\/door/.test(p) },
  { href: '/admin/members', label: 'Members', match: (p) => p.startsWith('/admin/members') },
  { href: '/admin/photos', label: 'Photos', match: (p) => p.startsWith('/admin/photos') },
  {
    href: '/admin/messages',
    label: 'Messages',
    match: (p) => p.startsWith('/admin/messages') || p.startsWith('/admin/announcements') || p.startsWith('/admin/rsvp-reminders')
  },
  { href: '/admin/chat-reports', label: 'Chat reports', badge: 'reports', match: (p) => p.startsWith('/admin/chat-reports') },
  // Dev and UAT only (counts.testers is null on the live site).
  { href: '/admin/beta-testers', label: 'Beta testers', badge: 'testers', testSite: true, match: (p) => p.startsWith('/admin/beta-testers') },
  {
    href: '/admin/settings',
    label: 'Settings',
    badge: 'settings',
    match: (p) => p.startsWith('/admin/settings') || p.startsWith('/admin/security') || p.startsWith('/admin/og-preview')
  }
];

function NavList({ pathname, counts, onNavigate }) {
  return (
    <ul className={styles.nav}>
      {NAV.filter((item) => (!item.testSite || Number.isInteger(counts?.testers)) && (!item.door || counts?.door)).map((item) => {
        const badge = item.badge ? counts?.[item.badge] : 0;
        return (
          <li key={item.href}>
            <Link href={item.href} aria-current={item.match(pathname) ? 'page' : undefined} onClick={onNavigate}>
              <span>{item.label}</span>
              {badge ? (
                <em>
                  {badge}
                  <span className={styles.srOnly}> waiting</span>
                </em>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// The sidebar's links (desktop).
export function AdminSideNav({ counts }) {
  const pathname = usePathname() || '';
  return <NavList pathname={pathname} counts={counts} />;
}

// The phone's bottom bar, with the sidebar's names: Overview, On the door,
// Chat, and More (every admin page).
export function AdminTabBar({ counts }) {
  const pathname = usePathname() || '';
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const onDoor = NAV.find((item) => item.door).match(pathname);
  const onTonight = pathname === '/admin';
  return (
    <>
      <div id="admin-more" className={styles.sheet} hidden={!open}>
        <NavList pathname={pathname} counts={counts} onNavigate={() => setOpen(false)} />
      </div>
      <BottomBar
        label="Admin"
        items={[
          { key: 'overview', label: 'Overview', href: '/admin', current: onTonight && !open },
          ...(counts?.door ? [{ key: 'door', label: 'On the door', href: '/admin/door', current: onDoor && !open }] : []),
          { key: 'chat', label: 'Chat', href: '/chat' },
          { key: 'more', label: 'More', onClick: () => setOpen((v) => !v), expanded: open, controls: 'admin-more' }
        ]}
      />
    </>
  );
}
