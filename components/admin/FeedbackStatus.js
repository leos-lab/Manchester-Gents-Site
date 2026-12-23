'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FEEDBACK_STATUSES } from '@/lib/testerTasks';
import { friendlyError } from '@/lib/friendlyError';
import { call } from './request';
import styles from './Testers.module.css';

export default function FeedbackStatus({ id, status, about }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const change = async (next) => {
    const before = value;
    setValue(next);
    setBusy(true);
    setProblem('');
    try {
      await call(`/api/v1/admin/tester-feedback/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: next } });
      router.refresh();
    } catch (error) {
      setValue(before);
      setProblem(friendlyError(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <select className={styles.select} aria-label={`Where “${about}” has got to`} value={value} disabled={busy} onChange={(e) => change(e.target.value)}>
        {FEEDBACK_STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      {problem ? (
        <span className={styles.problem} role="alert">
          {problem}
        </span>
      ) : null}
    </div>
  );
}
