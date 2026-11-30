'use client';

import { useState } from 'react';
import ui from './profile.module.css';

// The photo consents stored on the member (the same four admins see on the
// member list and attendee pages). null means not answered yet, shown as off.
const PREFERENCES = [
  {
    key: 'generalPhotoConsent',
    label: 'I’m happy to be photographed and filmed at events',
    hint: 'Our photographer captures the atmosphere throughout the night.'
  },
  {
    key: 'groupFaceConsent',
    label: 'Show my face in group photos',
    hint: 'Group shots taken at the social.'
  },
  {
    key: 'otherFaceConsent',
    label: 'Show my face in other photos',
    hint: 'Candid shots and portraits, not just group photos.'
  },
  {
    key: 'taggingConsent',
    label: 'Tag me in posts and stories',
    hint: 'When we share photos on Instagram.'
  }
];

export default function PhotoPreferences({ initial }) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(PREFERENCES.map(({ key }) => [key, initial?.[key] ?? null]))
  );
  const [saving, setSaving] = useState(null);
  const [status, setStatus] = useState(null);

  const toggle = async (key) => {
    const previous = values[key];
    const next = !previous;
    setValues((current) => ({ ...current, [key]: next }));
    setSaving(key);
    setStatus(null);
    try {
      const res = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: next })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Couldn’t save that. Please try again.');
      const saved = data?.me?.photoConsents;
      if (saved) setValues((current) => ({ ...current, [key]: saved[key] }));
      setStatus({ ok: true, text: 'Saved.' });
    } catch (error) {
      setValues((current) => ({ ...current, [key]: previous }));
      setStatus({ ok: false, text: error.message });
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className={ui.section} aria-labelledby="photo-preferences">
      <h2 id="photo-preferences" className={ui.sectionTitle}>
        Photo preferences
      </h2>
      <p className={ui.intro}>
        How you’d like to appear in event photos. Our photographer and the team check these. Changes save straight away.
      </p>
      <ul className={ui.toggles}>
        {PREFERENCES.map(({ key, label, hint }) => {
          const on = values[key] === true;
          const labelId = `pref-${key}`;
          const hintId = `pref-${key}-hint`;
          return (
            <li key={key} className={ui.toggleRow}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={labelId}
                aria-describedby={hintId}
                className={ui.switch}
                onClick={() => toggle(key)}
                disabled={Boolean(saving)}
              />
              <span className={ui.toggleText}>
                <span id={labelId}>{label}</span>
                <span id={hintId} className={ui.hint}>
                  {hint}
                  {values[key] === null ? ' Not answered yet.' : ''}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {status ? (
        <p className={status.ok ? ui.status : ui.error} role={status.ok ? 'status' : 'alert'}>
          {status.text}
        </p>
      ) : null}
    </section>
  );
}
