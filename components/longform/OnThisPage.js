'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './LongformPage.module.css';

// "On this page": the sections as links, the one you're reading marked in gold.
export default function OnThisPage({ sections }) {
  const [current, setCurrent] = useState(sections[0]?.id ?? null);
  // After a jump, the section jumped to stays marked while the page settles:
  // one near the foot never reaches the band the observer watches.
  const pinnedUntil = useRef(0);

  useEffect(() => {
    const ids = new Set(sections.map((s) => s.id));
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!ids.has(id)) return;
      pinnedUntil.current = Date.now() + 1000;
      setCurrent(id);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [sections]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const headings = sections.map((s) => document.getElementById(s.id)).filter(Boolean);
    if (!headings.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0] && Date.now() > pinnedUntil.current) setCurrent(visible[0].target.id);
      },
      { rootMargin: '0px 0px -65% 0px' }
    );
    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav className={styles.toc} aria-labelledby="on-this-page">
      <h2 id="on-this-page" className={styles.sideTitle}>
        On this page
      </h2>
      <ul className={styles.links}>
        {sections.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`} className={current === s.id ? styles.current : undefined} aria-current={current === s.id ? 'location' : undefined}>
              {s.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
