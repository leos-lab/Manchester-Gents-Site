'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import SectionHeading from '@/components/ui/SectionHeading';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import Table from '@/components/ui/Table';
import PersonLine from '@/components/ui/PersonLine';
import DangerZone from '@/components/ui/DangerZone';
import Field from '@/components/ui/Field';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { toLondonInputs, fromLondonInputs, dateAndTime, fullDate, ago } from '@/lib/adminTime';
import { call } from './request';
import a from './admin.module.css';
import styles from './SettingsPanel.module.css';
import { friendlyError } from '@/lib/friendlyError';

const PLATFORM = { IOS: 'iPhone', ANDROID: 'Android' };

// Settings: who can get in (the coming-soon page, app access requests), the
// photography notice, the club's share card, and logging everyone out.
export default function SettingsPanel({ comingSoon, photoNotice, requests, approvedCount }) {
  const router = useRouter();
  const [dialog, confirm] = useConfirm();
  const [gate, setGate] = useState(comingSoon);
  const [editingDate, setEditingDate] = useState(false);
  const initialDate = toLondonInputs(comingSoon.disableAt);
  const [date, setDate] = useState(initialDate.date);
  const [time, setTime] = useState(initialDate.time || '09:00');
  const [notice, setNotice] = useState(photoNotice);
  const [pending, setPending] = useState(requests);
  const [status, setStatus] = useState({});
  const [busy, setBusy] = useState(null);

  const say = (key, value) => setStatus((s) => ({ ...s, [key]: value }));

  async function saveGate(next) {
    setBusy('gate');
    say('gate', null);
    try {
      const res = await call('/api/admin/coming-soon', { method: 'POST', body: next });
      setGate({ enabled: res.enabled, disableAt: res.disableAt });
      say('gate', { ok: res.active ? 'The coming-soon page is showing.' : 'The site is open to everyone.' });
      setEditingDate(false);
    } catch (e) {
      say('gate', { error: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  }

  // Switching it on closes the site to every visitor, so it asks first.
  async function toggleGate(enabled) {
    if (enabled) {
      const ok = await confirm({
        title: 'Show the coming-soon page?',
        body: 'Visitors and members will see the coming-soon page instead of the website. Only admins still get in. The app isn’t affected.',
        action: 'Show the coming-soon page'
      });
      if (!ok) return;
    }
    await saveGate({ enabled, disableAt: enabled && !offPassed ? gate.disableAt : null });
  }

  async function toggleNotice(enabled) {
    const ok = await confirm(
      enabled
        ? {
            title: 'Show the photography notice again?',
            body: 'Every member will be asked to read and agree to it again before they see the gallery.',
            action: 'Show the notice'
          }
        : {
            title: 'Stop showing the photography notice?',
            body: 'Members will see the gallery without being asked to agree to the notice first.',
            action: 'Stop showing it',
            danger: true
          }
    );
    if (!ok) return;
    await postNotice(enabled, enabled ? 'The notice is showing, and everyone will be asked to agree again.' : 'The notice is off.');
  }

  async function postNotice(enabled, message) {
    setBusy('notice');
    say('notice', null);
    try {
      const res = await call('/api/admin/photo-notice', { method: 'POST', body: { enabled } });
      setNotice((n) => ({ ...n, enabled: res.enabled, updatedAt: res.updatedAt, agreed: enabled ? 0 : n.agreed }));
      say('notice', { ok: message });
      router.refresh();
    } catch (e) {
      say('notice', { error: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  }

  async function askAgain() {
    const ok = await confirm({
      title: 'Ask every member to agree again?',
      body: `All ${notice.members} members will see the notice before the gallery until they agree to it, and the members list will show who hasn’t.`,
      action: 'Ask them to agree again'
    });
    if (ok) await postNotice(true, 'Done. Members will be asked to agree to the notice next time they open the site or the gallery.');
  }

  async function decide(request, action) {
    setBusy(request.id);
    say('app', null);
    try {
      const result = await call(`/api/v1/admin/beta-requests/${request.id}`, { method: 'POST', body: { action } });
      setPending((list) => list.filter((r) => r.id !== request.id));
      // notice: approved, but the mail server refused the address.
      say('app', {
        ok:
          action === 'approve'
            ? result?.notice || `${request.person.firstName} is approved, and has the install steps by email.`
            : `Declined ${request.person.firstName}’s request.`
      });
      router.refresh();
    } catch (e) {
      say('app', { error: friendlyError(e) });
    } finally {
      setBusy(null);
    }
  }

  async function logEveryoneOut() {
    const ok = await confirm({
      title: 'Log everyone out?',
      body: 'Every member and admin, on every device and in the app, will have to sign in again. You will too.',
      action: 'Log everyone out',
      danger: true
    });
    if (!ok) return;
    setBusy('logout');
    try {
      await call('/api/admin/sessions/invalidate', { method: 'POST' });
      window.location.href = '/login';
    } catch (e) {
      say('logout', { error: friendlyError(e) });
      setBusy(null);
    }
  }

  const line = (key) => (status[key] ? <p className={status[key].error ? a.error : a.status}>{status[key].error || status[key].ok}</p> : null);
  const offAt = gate.disableAt ? new Date(gate.disableAt) : null;
  const offPassed = offAt && offAt <= new Date();

  return (
    <div className={styles.set}>
      <SectionHeading size="small">Who can get in</SectionHeading>
      <SettingRow
        title="Coming-soon page"
        control={<Switch checked={gate.enabled && !offPassed} onChange={toggleGate} label="Coming-soon page" disabled={busy === 'gate'} />}
      >
        Visitors and members see the coming-soon page instead of the website. Only admins still get in. The app isn’t affected.
      </SettingRow>
      {gate.enabled && !offPassed ? (
        <SettingRow
          sub
          title="Switch it off automatically"
          stack
          control={
            editingDate ? null : (
              <TextLink onClick={() => setEditingDate(true)}>{offAt ? 'Change' : 'Choose a date'}</TextLink>
            )
          }
        >
          {offAt ? `On ${dateAndTime(offAt)}, then the site opens to everyone.` : 'Not set: it stays on until you switch it off.'}
          {editingDate ? (
            <span className={styles.dateRow}>
              <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <Field label="Time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              <span className={a.links}>
                <Button size="xs" disabled={!date || busy === 'gate'} onClick={() => saveGate({ enabled: true, disableAt: fromLondonInputs(date, time) })}>
                  Save
                </Button>
                {offAt ? <TextLink onClick={() => saveGate({ enabled: true, disableAt: null })}>Don’t switch it off</TextLink> : null}
                <TextLink onClick={() => setEditingDate(false)}>Cancel</TextLink>
              </span>
            </span>
          ) : null}
        </SettingRow>
      ) : null}
      {line('gate')}

      <SettingRow id="app-access" title="App access" control={<TextLink href={pending.length ? '/admin/members?show=app' : '/admin/members?show=approved'}>{pending.length ? 'See who’s waiting' : 'See who’s approved'}</TextLink>}>
        While the app is in testing, members need your approval to use it. {approvedCount} approved so far.
        {pending.length ? ` ${pending.length} waiting for an answer.` : ' Nobody is waiting.'}
      </SettingRow>
      {pending.length ? (
        <Table label="App access requests">
          {pending.map((r) => (
            <tr key={r.id}>
              <td>
                <PersonLine name={r.person.name} line={r.instagramHandle ? `@${r.instagramHandle}` : r.email} src={r.person.face} seed={r.userId} href={r.person.href} note={r.message || null} />
              </td>
              <td data-label="Phone">{PLATFORM[r.platform]}</td>
              <td data-label="">Asked {ago(r.createdAt)}</td>
              <td data-align="end">
                <Button size="xs" disabled={Boolean(busy)} onClick={() => decide(r, 'approve')}>
                  {busy === r.id ? 'Approving…' : `Approve ${r.person.firstName}`}
                </Button>
                <TextLink disabled={Boolean(busy)} onClick={() => decide(r, 'decline')}>
                  Decline
                </TextLink>
              </td>
            </tr>
          ))}
        </Table>
      ) : null}
      {line('app')}

      <SectionHeading size="small">Photos</SectionHeading>
      <SettingRow title="Photography notice" control={<Switch checked={notice.enabled} onChange={toggleNotice} label="Photography notice" disabled={busy === 'notice'} />}>
        Members read and agree to the photography notice before they see the gallery.{' '}
        {notice.enabled
          ? `${notice.agreed} of ${notice.members} have agreed to the current version${notice.updatedAt ? `, from ${fullDate(notice.updatedAt)}` : ''}.`
          : 'It’s off, so nobody is asked.'}
      </SettingRow>
      {notice.enabled ? (
        <SettingRow
          sub
          stack
          title="Changed the notice?"
          control={
            <Button variant="ghost" size="xs" onClick={askAgain} disabled={busy === 'notice'}>
              Ask members to agree again
            </Button>
          }
        >
          Ask everyone to read it and agree again. Until they do, they’ll see it before the gallery, and the members list shows who hasn’t.
        </SettingRow>
      ) : null}
      {line('notice')}

      <SettingRow
        id="share-card"
        title="The club’s link preview"
        stack
        control={
          <a href="/opengraph-image" target="_blank" rel="noreferrer" className={styles.og} aria-label="Open the club’s link preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/opengraph-image" alt="" />
          </a>
        }
      >
        Used when someone shares a page that isn’t a night’s photos, such as the home page or a night’s page. It shows the club’s logo and is the same everywhere, so there’s nothing to change here. Each night’s photos link preview is on the night’s Sharing tab.
      </SettingRow>

      <DangerZone
        title="Log everyone out"
        action={
          <Button variant="danger" onClick={logEveryoneOut} disabled={busy === 'logout'}>
            {busy === 'logout' ? 'Logging everyone out…' : 'Log everyone out'}
          </Button>
        }
      >
        Every member and admin, on every device, will have to sign in again. Use it if a phone is lost or a password may have leaked.
      </DangerZone>
      {line('logout')}
      {dialog}
    </div>
  );
}
