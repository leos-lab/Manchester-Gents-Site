'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import Section from '@/components/ui/Section';
import FormMessage from '@/components/ui/FormMessage';
import { termsChecklist } from '@/lib/consentContent';
import styles from './profile.module.css';
import { buttonClass } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { friendlyError } from '@/lib/friendlyError';

function formatDate(value) {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date(value));
  } catch {
    return null;
  }
}

// Agreed: the date, and a link to read them again. Review needed: each term in
// full, ticked one by one, then agreed together (PATCH /api/v1/me { acceptTerms: true }).
export default function CommunityTerms({ user }) {
  const router = useRouter();
  const agreed = Boolean(user.termsAgreed) && termsChecklist.every((term) => user[term.key]);
  const [ticked, setTicked] = useState(() => Object.fromEntries(termsChecklist.map((term) => [term.key, Boolean(user[term.key])])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const signedOn = formatDate(user.termsSignedAt || user.consentUpdatedAt);
  const allTicked = termsChecklist.every((term) => ticked[term.key]);
  const names = termsChecklist.map((term) => term.title.toLowerCase());
  // No count: sign-up shows one more tick (18 or over), so a number would disagree.
  const intro = `What every member agrees to: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;

  const agree = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptTerms: true })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Couldn’t save that. Please try again.');
      router.refresh();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  if (agreed) {
    return (
      <Section id="community-terms" title="Community guidelines" intro={intro}>
        <p className={styles.agreed}>
          <span>{signedOn ? `You agreed to them on ${signedOn}.` : 'You’ve agreed to them.'}</span>
          <TextLink tone="gold" href="/guidelines">
            Read them again
          </TextLink>
        </p>
      </Section>
    );
  }

  return (
    <Section
      id="community-terms"
      title="Community guidelines"
      intro="Please read and tick each of these to keep saying you’re coming to nights. They keep every night relaxed and respectful."
    >
      <p className={styles.agreed}>
        <TextLink tone="gold" href="/guidelines">
          Read the full community guidelines
        </TextLink>
      </p>
      <ul className={styles.terms}>
        {termsChecklist.map((term) => (
          <li key={term.key}>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={ticked[term.key]}
                onChange={() => setTicked((current) => ({ ...current, [term.key]: !current[term.key] }))}
              />
              <span>
                <b className={styles.termTitle}>{term.title}</b>
                <span className={styles.termText}>{term.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <FormMessage tone="error">{error}</FormMessage>
      <div className={styles.buttons}>
        <button type="button" className={buttonClass({ size: 'sm' })} onClick={agree} disabled={!allTicked || saving}>
          {saving ? 'Saving…' : 'Agree to the terms'}
        </button>
      </div>
    </Section>
  );
}
