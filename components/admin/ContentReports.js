'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import { ago } from '@/lib/adminTime';
import { call } from './request';
import a from './admin.module.css';
import styles from './ContentReports.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { lockWords, pictureState, pictureWords, UNDER_18_STEPS } from '@/lib/reportReasons';

const WHAT = { member: 'A member', photo: 'A photo', room: 'A group chat' };

// "Other reports": members, gallery photos and group chats reported from the
// site or the app (GET /api/v1/admin/reports → contentReports). Each one is
// "Dealt with" or "Dismiss" (POST /api/v1/admin/content-reports/:id). A picture
// that was hidden when it was reported is put back or removed for good instead,
// as a chat photo is (ReportActions.js). Or it's locked, because someone in it
// may be under 18. None of that needs the picture opened: looking is a choice,
// after a warning.
//   locked  the photos locked at the moment: once that changes, there may be
//           others to show
export default function ContentReports({ locked }) {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const router = useRouter();
  const [dialog, confirm] = useConfirm();
  const [shown, setShown] = useState(null); // the report whose picture an admin chose to look at

  const load = useCallback(async () => {
    try {
      const data = await call('/api/v1/admin/reports');
      setReports(data?.contentReports || []);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, locked]);

  // `ask`: what to confirm first. Others about the same picture are dealt with
  // too, and a locked one is then at the top of the page.
  async function act(r, action, ask) {
    if (ask && !(await confirm(ask))) return;
    setBusy(`${r.id}:${action}`);
    setError(null);
    try {
      await call(`/api/v1/admin/content-reports/${encodeURIComponent(r.id)}`, { method: 'POST', body: { action } });
      setReports((list) => list.filter((each) => each.id !== r.id));
      if (action === 'lock') router.refresh();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const look = async (r) => {
    if (await confirm({ ...pictureWords(r.kind, 'look'), danger: true })) setShown(r.id);
  };

  if (!reports && !error) return null;
  if (reports && !reports.length && !error) return null;

  return (
    <section className={styles.section} aria-labelledby="other-reports">
      <SectionHeading id="other-reports" size="small" count={reports?.length || undefined}>
        Other reports
      </SectionHeading>
      {dialog}
      {error ? <p className={a.error}>{error}</p> : null}
      <ul className={styles.list}>
        {(reports || []).map((r) => {
          const name = r.target?.name || `${WHAT[r.kind] || 'Something'} that’s since been removed`;
          const now = new Date();
          return (
            <li key={r.id} className={styles.report}>
              <div className={styles.head}>
                {r.kind === 'member' ? <Avatar src={r.target?.imageUrl} name={r.target?.name} size={28} /> : null}
                <b>
                  {r.target?.href ? (
                    <Link href={r.target.href} className={styles.name}>
                      {name}
                    </Link>
                  ) : (
                    name
                  )}
                </b>
              </div>
              <p className={styles.why}>
                {r.reason ? `“${r.reason}”` : 'No reason given.'} Reported by {r.reporter?.name || 'a removed member'},{' '}
                {ago(r.createdAt, now)}.
              </p>
              {r.picture ? <p className={styles.why}>{pictureState(r.picture)}</p> : null}
              {shown === r.id ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className={styles.photo}
                  src={`/api/v1/admin/content-reports/${encodeURIComponent(r.id)}/photo`}
                  alt="The reported photo"
                  onError={() => {
                    setShown(null);
                    setError('That photo can’t be shown.');
                  }}
                />
              ) : null}
              {r.under18 ? (
                <ol className={styles.steps}>
                  {UNDER_18_STEPS.slice(0, 3).map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                  <li>Photo or member reference: {r.targetId}</li>
                </ol>
              ) : null}
              <div className={a.links}>
                {r.picture ? (
                  <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => act(r, 'remove', { ...pictureWords(r.kind, 'remove'), danger: true })}>
                    {busy === `${r.id}:remove` ? 'Removing…' : 'Remove for good'}
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => act(r, 'resolve')}>
                    {busy === `${r.id}:resolve` ? 'Saving…' : 'Dealt with'}
                  </Button>
                )}
                {r.canLock ? (
                  <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => act(r, 'lock', { ...lockWords(r.kind, r.target?.name), danger: true })}>
                    {busy === `${r.id}:lock` ? 'Locking…' : 'May be under 18'}
                  </Button>
                ) : null}
                {r.picture?.hidden ? null : (
                  <TextLink disabled={Boolean(busy)} onClick={() => act(r, 'dismiss')}>
                    {busy === `${r.id}:dismiss` ? 'Dismissing…' : 'Dismiss'}
                  </TextLink>
                )}
                {r.picture?.canPutBack ? (
                  <TextLink disabled={Boolean(busy)} onClick={() => act(r, 'dismiss', pictureWords(r.kind, 'dismiss'))}>
                    {busy === `${r.id}:dismiss` ? 'Putting it back…' : 'Put it back'}
                  </TextLink>
                ) : null}
                {r.picture?.canLook && !r.under18 && shown !== r.id ? (
                  <TextLink disabled={Boolean(busy)} onClick={() => look(r)}>
                    Look at the photo
                  </TextLink>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
