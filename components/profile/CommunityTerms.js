'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { termsChecklist } from '@/lib/consentContent';
import ui from './profile.module.css';

function formatDate(value) {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
  } catch {
    return null;
  }
}

// Agreed: one line per term. Review needed: each term in full, ticked one by
// one, then agreed together (PATCH /api/v1/me { acceptTerms: true }).
export default function CommunityTerms({ user }) {
  const router = useRouter();
  const agreed = Boolean(user.termsAgreed) && termsChecklist.every((term) => user[term.key]);
  const [ticked, setTicked] = useState(() => Object.fromEntries(termsChecklist.map((term) => [term.key, Boolean(user[term.key])])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const signedOn = formatDate(user.termsSignedAt || user.consentUpdatedAt);
  const allTicked = termsChecklist.every((term) => ticked[term.key]);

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
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={ui.section} aria-labelledby="community-terms">
      <h2 id="community-terms" className={ui.sectionTitle}>
        Community terms
      </h2>
      {agreed ? (
        <ul className={ui.terms}>
          {termsChecklist.map((term, index) => (
            <li key={term.key}>
              {term.title} · agreed
              {index === termsChecklist.length - 1 && signedOn ? ` ${signedOn}` : ''}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className={ui.intro}>
            Please read and agree to each of these to keep RSVPing to socials. They keep the Lodge relaxed and respectful.
          </p>
          <ul className={ui.terms}>
            {termsChecklist.map((term) => (
              <li key={term.key}>
                <label className={ui.check}>
                  <input
                    type="checkbox"
                    checked={ticked[term.key]}
                    onChange={() => setTicked((current) => ({ ...current, [term.key]: !current[term.key] }))}
                  />
                  <span>
                    {term.title}
                    <span className={ui.termText}>{term.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {error ? (
            <p className={ui.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={ui.row} style={{ marginTop: '1rem' }}>
            <button type="button" className={ui.primary} onClick={agree} disabled={!allTicked || saving}>
              {saving ? 'Saving…' : 'Agree to the terms'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
