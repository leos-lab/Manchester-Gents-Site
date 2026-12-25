'use client';

import { Fragment, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import { lockedFrom, NOT_DOWN_YET, NOT_KEPT, UNDER_18_STEPS } from '@/lib/reportReasons';
import { friendlyError } from '@/lib/friendlyError';
import { call } from './request';
import a from './admin.module.css';
import styles from './LockedPhotos.module.css';

// Photos someone says may show a person under 18, from a chat, a gallery, a
// profile or a group (lib/heldPhotos.js, lib/lockedPictures.js): what's known about each and what to do. There is deliberately no way to see
// one from here. `when` and `reportedWhen` are ready to read.
export default function LockedPhotos({ photos }) {
  const waiting = photos.filter((p) => !p.reportedAt);
  const reported = photos.filter((p) => p.reportedAt);
  if (!photos.length) return null;
  return (
    <section className={styles.section} aria-labelledby="locked-photos">
      <h2 id="locked-photos" className={styles.title}>
        Locked photos
      </h2>
      {waiting.length ? (
        <>
          <p className={styles.lead}>
            Someone in {waiting.length === 1 ? 'this photo' : 'these photos'} may be under 18. Nobody can open {waiting.length === 1 ? 'it' : 'them'}, admins included.
          </p>
          <ol className={styles.steps}>
            {UNDER_18_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {waiting.map((p) => (
            <LockedPhoto key={p.id} photo={p} />
          ))}
        </>
      ) : null}
      {reported.length ? (
        <ul className={styles.reported}>
          {reported.map((p) => (
            <li key={p.id}>
              {p.kind === 'chat' ? `Sent by ${p.sender.name}` : p.place}
              {p.when ? `, ${p.when}` : ''}. Reported {p.reportedWhen}, reference {p.reference}. Still locked and kept.
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function LockedPhoto({ photo }) {
  const from = lockedFrom(photo);
  const router = useRouter();
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    if (!reference.trim()) return setError('Add the reference number you were given.');
    setBusy(true);
    setError(null);
    try {
      await call(`/api/admin/held-photos/${encodeURIComponent(photo.id)}`, { method: 'POST', body: { action: 'reported', reference } });
      router.refresh();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <div className={styles.photo}>
      <dl className={styles.facts}>
        <dt>{from.label}</dt>
        <dd>{from.text}</dd>
        <dt>Where</dt>
        <dd>{photo.place}</dd>
        <dt>When</dt>
        <dd>{photo.when || 'Not known'}</dd>
        <dt>Reported by</dt>
        <dd>
          {photo.reporter}
          {photo.reason ? `: “${photo.reason}”` : ''}
        </dd>
        {photo.others.map((o) => (
          <Fragment key={`${o.reporter} ${o.reason}`}>
            <dt>Also reported by</dt>
            <dd>
              {o.reporter}: “{o.reason}”
            </dd>
          </Fragment>
        ))}
        <dt>Photo reference</dt>
        <dd>{photo.photoId}</dd>
      </dl>
      {photo.hidden ? null : <p className={styles.lead}>{NOT_DOWN_YET}</p>}
      {photo.kept ? null : <p className={styles.lead}>{NOT_KEPT}</p>}
      <form className={styles.form} onSubmit={save}>
        <Field className={styles.reference} label="Reference they gave you" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? 'Saving…' : 'Mark as reported'}
        </Button>
      </form>
      {error ? (
        <p className={a.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
