'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import { ago } from '@/lib/adminTime';
import { call } from './request';
import a from './admin.module.css';
import styles from './ContentReports.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { UNDER_18_STEPS } from '@/lib/reportReasons';

const WHAT = { member: 'A member', photo: 'A photo', room: 'A group chat' };

// "Other reports": members, gallery photos and group chats reported from the
// site or the app (GET /api/v1/admin/reports → contentReports). Each one is
// "Dealt with" or "Dismiss" (POST /api/v1/admin/content-reports/:id).
export default function ContentReports() {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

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
  }, [load]);

  async function act(id, action) {
    setBusy(`${id}:${action}`);
    setError(null);
    try {
      await call(`/api/v1/admin/content-reports/${encodeURIComponent(id)}`, { method: 'POST', body: { action } });
      setReports((list) => list.filter((r) => r.id !== id));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  if (!reports && !error) return null;
  if (reports && !reports.length && !error) return null;

  return (
    <section className={styles.section} aria-labelledby="other-reports">
      <SectionHeading id="other-reports" size="small" count={reports?.length || undefined}>
        Other reports
      </SectionHeading>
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
              {r.under18 ? (
                <ol className={styles.steps}>
                  {UNDER_18_STEPS.slice(0, 3).map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                  <li>Photo or member reference: {r.targetId}</li>
                </ol>
              ) : null}
              <div className={a.links}>
                <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => act(r.id, 'resolve')}>
                  {busy === `${r.id}:resolve` ? 'Saving…' : 'Dealt with'}
                </Button>
                <TextLink disabled={Boolean(busy)} onClick={() => act(r.id, 'dismiss')}>
                  {busy === `${r.id}:dismiss` ? 'Dismissing…' : 'Dismiss'}
                </TextLink>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
