'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { buttonClass, ButtonRow } from '@/components/ui/Button';
import Choices from '@/components/ui/Choices';
import Field from '@/components/ui/Field';
import FormMessage from '@/components/ui/FormMessage';
import { FEEDBACK_KINDS, deviceGuess } from '@/lib/testerTasks';
import { friendlyError } from '@/lib/friendlyError';
import styles from './page.module.css';
import { STILL_ACCEPT } from '@/lib/photoUpload';

// Where they said they were last time ("iPhone 17 Pro, app"), so it's typed once.
const remembered = (where) => `mg-tester-device-${where}`;
const recall = (where) => {
  try {
    return window.localStorage.getItem(remembered(where));
  } catch {
    return null;
  }
};
const remember = (where, value) => {
  try {
    window.localStorage.setItem(remembered(where), value);
  } catch {
    // Private browsing: they type it again.
  }
};

// Tell us what happened: under a line of the list (`task`), or at the foot of
// the page for anything else.
export default function FeedbackForm({ task = null, where = 'app', userAgent = '', onSent, onCancel }) {
  const [body, setBody] = useState('');
  const [kind, setKind] = useState('ANNOYING');
  const [device, setDevice] = useState(() => deviceGuess(userAgent, where));
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const form = useRef(null);
  const picker = useRef(null);
  const fileId = useId();

  useEffect(() => {
    const last = recall(where);
    if (last) setDevice(last);
    if (task) form.current?.querySelector('textarea')?.focus();
  }, [task, where]);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = new FormData();
      data.set('body', body);
      data.set('device', device);
      if (task) {
        data.set('task', task);
        data.set('kind', kind);
      }
      if (file) data.set('screenshot', file);
      const res = await fetch('/api/v1/tester/feedback', { method: 'POST', body: data });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'That didn’t send. Try again.');
      if (device.trim()) remember(where, device.trim());
      onSent?.();
    } catch (err) {
      setError(friendlyError(err, 'That didn’t send. Try again.'));
      setBusy(false);
    }
  };

  return (
    <form ref={form} className={task ? styles.form : styles.plainForm} onSubmit={send}>
      <Field
        as="textarea"
        label={task ? 'What happened?' : 'Your message'}
        placeholder={task ? 'What did you tap, and what did it do?' : 'Tell us in your own words'}
        required
        maxLength={4000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {task ? <Choices legend="How bad is it?" options={FEEDBACK_KINDS} value={kind} onChange={setKind} /> : null}
      <Field
        label="Where were you?"
        hint="Which phone or computer, and whether it was the app or the website."
        placeholder="iPhone 17 Pro, app"
        maxLength={200}
        value={device}
        onChange={(e) => setDevice(e.target.value)}
      />
      <div className={styles.shot}>
        <input ref={picker} id={fileId} type="file" accept={STILL_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <label htmlFor={fileId}>{file ? file.name : 'Add a screenshot'}</label>
        {file ? (
          <button
            type="button"
            className={styles.textButton}
            onClick={() => {
              setFile(null);
              picker.current.value = '';
            }}
          >
            Take it off
          </button>
        ) : null}
      </div>
      <FormMessage tone="error">{error}</FormMessage>
      <ButtonRow>
        <button type="submit" className={buttonClass({ size: 'sm' })} disabled={busy}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        {onCancel ? (
          <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </ButtonRow>
    </form>
  );
}
