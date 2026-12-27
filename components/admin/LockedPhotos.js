'use client';

import { Fragment, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button, { ButtonRow } from '@/components/ui/Button';
import Choices from '@/components/ui/Choices';
import Field from '@/components/ui/Field';
import FormMessage from '@/components/ui/FormMessage';
import dialog from '@/components/ui/ReportButton.module.css';
import useFormDialog, { keepInView } from '@/components/ui/useFormDialog';
import { lockedFrom, MISTAKE, NOT_DOWN_YET, NOT_KEPT, UNDER_18_STEPS } from '@/lib/reportReasons';
import { friendlyError } from '@/lib/friendlyError';
import { call } from './request';
import a from './admin.module.css';
import styles from './LockedPhotos.module.css';

// Photos someone says may show a person under 18, from a chat, a gallery, a
// profile or a group (lib/heldPhotos.js, lib/heldPictures.js): what's known about
// each and what to do. One that was locked by mistake can be put back, until it's
// been reported. There is deliberately no way to see one from here. `when` and
// `reportedWhen` are ready to read.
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
  const [asking, setAsking] = useState(false);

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
      {photo.mistake ? (
        <div className={styles.mistake}>
          <div>
            <b>{MISTAKE.title}</b>
            <p>{photo.mistake.can ? MISTAKE.body : photo.mistake.why}</p>
          </div>
          {photo.mistake.can ? (
            <Button variant="line" size="sm" onClick={() => setAsking(true)} aria-haspopup="dialog">
              {MISTAKE.open}
            </Button>
          ) : null}
        </div>
      ) : null}
      {asking ? <MistakeDialog photo={photo} onClose={() => setAsking(false)} /> : null}
    </div>
  );
}

// "Put this photo back?" Someone has to have told the club, and what they said
// is kept (POST /api/admin/held-photos/:id, which checks it all again).
export function MistakeDialog({ photo, onClose }) {
  const { answers = [], after, seen } = photo.mistake || {};
  const router = useRouter();
  const ref = useFormDialog();
  const titleId = useId();
  const [because, setBecause] = useState(null);
  const [told, setTold] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // What happened, or why it can't be: there's nothing more to do here.
  const [over, setOver] = useState(null);

  const close = () => (busy ? null : ref.current?.close());
  // A second Esc closes it whatever we say (in Chrome): not before the answer's in.
  const closed = () => {
    if (busy) return ref.current?.showModal();
    onClose();
    if (over) router.refresh();
  };

  async function putBack() {
    setBusy(true);
    setError(null);
    try {
      const { said } = await call(`/api/admin/held-photos/${encodeURIComponent(photo.id)}`, { method: 'POST', body: { action: 'mistake', because, told, seen } });
      setOver(said);
    } catch (err) {
      if ([404, 409].includes(err.status)) setOver(friendlyError(err));
      else {
        setError(friendlyError(err));
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className={dialog.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClose={closed}
    >
      {over ? (
        <>
          <p id={titleId} className={dialog.done} role="status">
            {over}
          </p>
          <ButtonRow align="end">
            <Button size="sm" onClick={close} autoFocus>
              Done
            </Button>
          </ButtonRow>
        </>
      ) : (
        <>
          <h2 id={titleId} className={dialog.title}>
            {MISTAKE.ask}
          </h2>
          <div className={dialog.body}>
            <p className={dialog.intro}>{MISTAKE.only}</p>
            <Choices legend={MISTAKE.how} column value={because} onChange={setBecause} options={answers.map(({ key, label, hint }) => ({ value: key, label, text: hint }))} />
            <Field as="textarea" rows={3} maxLength={1000} label={MISTAKE.told} hint={MISTAKE.toldHint} value={told} onChange={(e) => setTold(e.target.value)} onFocus={keepInView} />
            <p className={dialog.intro}>{after}</p>
            <FormMessage tone="error">{error}</FormMessage>
          </div>
          <ButtonRow align="end" className={dialog.footer}>
            <Button variant="line" size="sm" onClick={close} disabled={busy}>
              {MISTAKE.leave}
            </Button>
            <Button size="sm" onClick={putBack} disabled={busy || !because || !told.trim()}>
              {busy ? 'Putting it back…' : MISTAKE.putBack}
            </Button>
          </ButtonRow>
        </>
      )}
    </dialog>
  );
}
