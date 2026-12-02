'use client';

import { useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Field from '@/components/ui/Field';
import Choices from '@/components/ui/Choices';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import Button from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { londonParts } from '@/lib/tonight';
import { londonDateLabel } from '@/lib/adminTime';
import { call } from './request';
import TestSiteWarning from './TestSiteWarning';
import a from './admin.module.css';
import styles from './MessageComposer.module.css';
import { friendlyError } from '@/lib/friendlyError';

// One composer for announcements and reminders to people who haven't replied: choose the night and
// who it's for, write it, see it as it arrives, send. Every message goes to
// the app (and its inbox); email to those without the app is optional and off
// by default, because dev and UAT send real emails.
export default function MessageComposer({ nights, initialNightId, initialAudience, totals, emailFrom, emailRedirected, testSite = false }) {
  const router = useRouter();
  const pathname = usePathname();
  const [nightId, setNightId] = useState(initialNightId);
  const [audience, setAudience] = useState(() => {
    if (!initialNightId) return 'ALL';
    // A test night only ever messages its own guest list.
    return nights.find((n) => n.id === initialNightId)?.isTest ? 'GOING' : initialAudience;
  });
  const night = nights.find((n) => n.id === nightId) || null;
  const [title, setTitle] = useState(() => suggestion(initialAudience, night).title);
  const [body, setBody] = useState(() => suggestion(initialAudience, night).body);
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [dialog, confirm] = useConfirm();

  const counts = useMemo(() => {
    if (audience === 'ALL') return { total: totals.all, app: totals.allApp };
    if (!night) return { total: 0, app: 0 };
    return audience === 'GOING' ? { total: night.going, app: night.goingApp } : { total: night.notReplied, app: night.notRepliedApp };
  }, [audience, night, totals]);
  const noApp = counts.total - counts.app;

  function chooseNight(id) {
    setNightId(id);
    const picked = nights.find((n) => n.id === id);
    const next = !id ? 'ALL' : picked?.isTest && audience !== 'GOING' ? 'GOING' : audience;
    setAudience(next);
    const params = new URLSearchParams();
    if (id) params.set('night', id);
    params.set('to', next);
    // The server works out who hasn't replied to the new night.
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  function chooseAudience(value) {
    setAudience(value);
    if (!title.trim() && !body.trim()) {
      const s = suggestion(value, night);
      setTitle(s.title);
      setBody(s.body);
    }
  }

  async function send() {
    if (title.trim().length < 2 || body.trim().length < 2) {
      setStatus({ error: 'Add a title and a message.' });
      return;
    }
    const who = `${counts.total} ${counts.total === 1 ? 'gent' : 'gents'}`;
    // Who gets what: everyone sees it in their notifications; phones with the
    // app get a push; the rest get an email only if it's switched on.
    const parts = [];
    if (counts.app) parts.push(`${counts.app} ${counts.app === 1 ? 'gets' : 'get'} a notification on ${counts.app === 1 ? 'his phone' : 'their phones'}`);
    if (noApp) {
      parts.push(
        email
          ? `${noApp} without the app ${noApp === 1 ? 'gets' : 'get'} an email`
          : `${noApp} without the app ${noApp === 1 ? 'sees' : 'see'} it in ${noApp === 1 ? 'his' : 'their'} notifications on the site (email is off)`
      );
    }
    const ok = await confirm({
      title: `Send this to ${who}?`,
      body: `${parts.join('; ').replace(/^./, (c) => c.toUpperCase())}.${audience === 'ALL' ? ' It’s also posted in the community chat.' : audience === 'GOING' ? ' It’s also posted in the night’s chat.' : ''}${
        email && noApp ? (emailRedirected ? ' On this copy of the site, the emails go to the test inbox instead.' : ' The emails go out for real.') : ''
      } This can’t be unsent.`,
      action: `Send to ${who}`
    });
    if (!ok) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await call('/api/v1/admin/announcements', {
        method: 'POST',
        body: { title: title.trim(), body: body.trim(), eventId: nightId || null, audience, email: Boolean(email && noApp) }
      });
      const bits = [`Sent to ${res.recipients} ${res.recipients === 1 ? 'gent' : 'gents'}: ${res.delivered} ${res.delivered === 1 ? 'phone' : 'phones'} reached`];
      if (res.email) {
        bits.push(`${res.email.sent} ${res.email.sent === 1 ? 'email' : 'emails'} sent`);
        if (res.email.queued) bits.push(`${res.email.queued} more on their way`);
        if (res.email.failed) bits.push(`${res.email.failed} couldn’t be sent`);
      }
      setStatus({ ok: `${bits.join(', ')}.` });
      setTitle('');
      setBody('');
      router.refresh();
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  const options = [
    // A test night is never the subject of a message to every member.
    night?.isTest
      ? { value: 'ALL', label: 'Every member', text: 'Not with a test night chosen: choose “No night” for club news.', disabled: true }
      : { value: 'ALL', label: 'Every member', text: `${totals.all} members. Also posted in the community chat.` },
    {
      value: 'GOING',
      label: night ? `Everyone going to ${night.title}` : 'Everyone going to a night',
      text: night ? `${night.going} going. Also posted in the night’s chat.` : 'Choose a night first.',
      disabled: !night
    },
    {
      value: 'NOT_RSVPED',
      label: night ? `Members who haven’t replied to ${night.title}` : 'Members who haven’t replied',
      // Every member who hasn't replied: never for a test night.
      text: night?.isTest
        ? 'Not for a test night: it would reach every member.'
        : night
          ? `${night.notReplied} haven’t replied. They get a notification with a link to the night.`
          : 'Choose a night first.',
      disabled: !night || night.isTest
    }
  ];

  return (
    <div className={styles.cmp}>
      <div className={styles.form}>
        <Field as="select" label="About which night" value={nightId} onChange={(e) => chooseNight(e.target.value)} className={styles.night}>
          <option value="">No night: general news</option>
          {nights.map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </Field>
        <Choices cards legend="Who it’s for" name="audience" value={audience} onChange={chooseAudience} options={options} />

        <p className={styles.pl}>How it gets there</p>
        <SettingRow title="Send to phones">
          {counts.app} of the {counts.total} {counts.app === 1 ? 'has' : 'have'} the app. It also lands in their notifications on the site and in the app.
        </SettingRow>
        <SettingRow
          title={`Email to the other ${noApp}`}
          control={<Switch checked={email} onChange={setEmail} label={`Email to the other ${noApp}`} disabled={noApp === 0} />}
        >
          {noApp === 0 ? 'Everyone here has the app.' : `Off unless you need it. Sent from ${emailFrom}${emailRedirected ? ', to the test inbox on this copy of the site' : ''}.`}
        </SettingRow>

        <div className={styles.fields}>
          <Field label="Title" value={title} onChange={(e) => (setTitle(e.target.value), setStatus(null))} maxLength={80} placeholder="Doors open at 7pm" />
          <Field as="textarea" label="Message" value={body} onChange={(e) => (setBody(e.target.value), setStatus(null))} maxLength={1000} rows={4} />
        </div>
        <TestSiteWarning show={testSite} />
        <Button onClick={send} disabled={busy || counts.total === 0}>
          {busy ? 'Sending…' : `Send to ${counts.total} ${counts.total === 1 ? 'gent' : 'gents'}`}
        </Button>
        {status ? (
          <p className={status.error ? a.error : a.status} role="status">
            {status.error || status.ok}
          </p>
        ) : null}
      </div>

      <div className={styles.prev} aria-label="Previews">
        <p className={styles.pl}>On their phone</p>
        <div className={styles.lock}>
          <div className={styles.push}>
            <span className={styles.ic}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/Logo.svg" alt="" width={16} height={19} />
            </span>
            <div>
              <b>📣 {title || 'Your title'}</b>
              <p>{body || 'Your message.'}</p>
            </div>
            <em>now</em>
          </div>
        </div>
        {email && noApp ? (
          <>
            <p className={styles.pl} style={{ marginTop: 22 }}>
              In their inbox
            </p>
            <div className={styles.mail}>
              <span className={styles.mailFrom}>Manchester Gents</span>
              <b>{title || 'Your title'}</b>
              <p>Hi Bertie,</p>
              {(body || 'Your message.').split(/\n\s*\n/).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
              <span className={styles.mailBtn}>{!night ? 'Open Manchester Gents' : audience === 'NOT_RSVPED' ? 'Count me in' : 'See the night'}</span>
            </div>
          </>
        ) : null}
      </div>
      {dialog}
    </div>
  );
}

// A starting point for a reminder to people who haven't replied; other messages start empty.
function suggestion(audience, night) {
  if (audience !== 'NOT_RSVPED' || !night) return { title: '', body: '' };
  const p = londonParts(night.startTime);
  // The weekday only when the night is in the coming week; otherwise the date.
  const days = (new Date(night.startTime) - Date.now()) / 86_400_000;
  const when = days >= 0 && days < 7 && p?.weekday ? p.weekday : londonDateLabel(night.startTime);
  const left = night.capacity ? night.capacity - night.going : null;
  return {
    title: `Are you coming on ${when}?`,
    body: `${left && left > 0 ? `${left} ${left === 1 ? 'place' : 'places'} left for` : 'Still time to sign up for'} ${night.title}${night.venue ? ` at ${night.venue}` : ''}. Let us know so we can sort the guest list.`
  };
}
