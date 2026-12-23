'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import { appLink } from '@/lib/emailCheck';
import { FROM_EMAIL, openInApp } from '@/lib/emailLinks';
import { stageFromHost } from '@/lib/stage';
import styles from './OpenInApp.module.css';

const CLOSED_KEY = 'mg-open-in-app-closed-until';
const CLOSED_FOR_MS = 30 * 24 * 60 * 60 * 1000;
const PHONE = /iPhone|iPod|Android/i;

const closedUntil = () => {
  try {
    return Number(localStorage.getItem(CLOSED_KEY)) || 0;
  } catch {
    return 0;
  }
};

// "Got the app?" across the top of the page, on a phone, for someone who came
// from a link in one of our emails (lib/emailLinks.js) and whose mail app
// opened it in a browser. A page can't tell whether the app is installed, so
// it asks. It goes with the page they arrived on; closed, it stays away for a
// month.
export default function OpenInApp() {
  const pathname = usePathname();
  const [offer, setOffer] = useState(null); // { page, href, line }

  useEffect(() => {
    const { pathname: page, hostname, href } = window.location;
    const url = new URL(href);
    const [name, value] = FROM_EMAIL;
    if (url.searchParams.get(name) !== value) return;
    // Off the address, so a copied link doesn't carry it.
    url.searchParams.delete(name);
    window.history.replaceState(window.history.state, '', url);
    const target = openInApp(page);
    if (!target || !PHONE.test(navigator.userAgent) || closedUntil() > Date.now()) return;
    setOffer({ page, href: `${appLink(stageFromHost(hostname))}${target.link}`, line: target.line });
  }, []);

  if (!offer || offer.page !== pathname) return null;

  const close = () => {
    setOffer(null);
    try {
      localStorage.setItem(CLOSED_KEY, String(Date.now() + CLOSED_FOR_MS));
    } catch {
      // Private browsing: it's closed for this page at least.
    }
  };

  return (
    <aside className={styles.bar} aria-label="Open the app">
      <p className={styles.text}>
        <strong>Got the app?</strong>
        <span>{offer.line}</span>
      </p>
      <a href={offer.href} className={buttonClass({ variant: 'gold', size: 'sm', className: styles.open })}>
        Open the app
      </a>
      <button type="button" className={styles.close} onClick={close} aria-label="Close">
        <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true">
          <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.8" fill="none" />
        </svg>
      </button>
    </aside>
  );
}
