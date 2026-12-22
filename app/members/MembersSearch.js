'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import search from '@/components/ui/SearchField.module.css';
import styles from './members.module.css';

// Search the wall as you type (a short pause, then the page updates in place).
// Without JavaScript it's a plain GET form: Enter searches.
export default function MembersSearch({ q = '', show = '' }) {
  const router = useRouter();
  const [value, setValue] = useState(q);
  const [pending, startTransition] = useTransition();
  const first = useRef(true);

  const go = useRef(null);
  go.current = (text) => {
    const params = new URLSearchParams();
    if (text.trim()) params.set('q', text.trim());
    if (show) params.set('show', show);
    const query = params.toString();
    startTransition(() => router.replace(query ? `/members?${query}` : '/members', { scroll: false }));
  };

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const timer = setTimeout(() => go.current(value), 350);
    return () => clearTimeout(timer);
  }, [value]);

  return (
    <form
      className={`${search.search} ${styles.searchForm}`}
      role="search"
      action="/members"
      onSubmit={(e) => {
        e.preventDefault();
        go.current(value);
      }}
    >
      <label htmlFor="q" className={search.srOnly}>
        Search members
      </label>
      <input
        id="q"
        name="q"
        type="search"
        className={search.input}
        placeholder="Search by name"
        autoComplete="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {show ? <input type="hidden" name="show" value={show} /> : null}
      <span className={styles.searching} role="status">
        {pending ? 'Searching…' : ''}
      </span>
    </form>
  );
}
