'use client';

import { useRef, useState } from 'react';
import Button, { ButtonRow } from '@/components/ui/Button';
import FormMessage from '@/components/ui/FormMessage';
import Meter from '@/components/ui/Meter';
import { NightSentence } from '@/components/night';
import { call } from '@/components/admin/request';
import { TASKS, TASK_GROUPS } from '@/lib/testerTasks';
import { friendlyError } from '@/lib/friendlyError';
import FeedbackForm from './FeedbackForm';
import styles from './page.module.css';

const TOTAL = TASKS.length;
const lower = (text) => text.replace(/^./, (c) => c.toLowerCase());
const Warning = () => (
  <svg viewBox="0 0 18 16" width="18" height="16" aria-hidden="true">
    <path d="M9 1.2 17 15H1Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="miter" />
    <path d="M9 6v4.2M9 11.6v1.6" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

function Task({ task, where, done, told, userAgent, onTick, onTold }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <li id={`task-${task.key}`} className={done ? `${styles.task} ${styles.done}` : styles.task}>
      <div className={styles.line}>
        <button type="button" role="checkbox" aria-checked={done} aria-label={`${task.title}: it works`} className={styles.tick} onClick={() => onTick(task.key, !done)}>
          <i>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 8.5l3.4 3.4L13 4.8" />
            </svg>
          </i>
        </button>
        <div className={styles.words}>
          <h4>{task.title}</h4>
          <p>{task.text}</p>
        </div>
        <button ref={button} type="button" className={told ? `${styles.wrong} ${styles.told}` : styles.wrong} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Warning />
          {told ? 'Sent. Add more' : 'Something’s wrong'}
          <span className={styles.srOnly}>: {task.title}</span>
        </button>
      </div>
      {open ? (
        <FeedbackForm
          task={task.key}
          where={where}
          userAgent={userAgent}
          onCancel={close}
          onSent={() => {
            onTold(task.key);
            close();
          }}
        />
      ) : null}
    </li>
  );
}

// The page once someone's in the test: a welcome, how to install the app, the
// list with its ticks (saved as they go), and room for anything else.
export default function TesterPage({ name, ticks, told: toldBefore, started, userAgent, install }) {
  const [done, setDone] = useState(() => new Set(ticks));
  const [told, setTold] = useState(() => new Set(toldBefore));
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  // One save at a time, so ticking and unticking arrive in order.
  const saving = useRef(Promise.resolve());

  const mark = (key, on) =>
    setDone((before) => {
      const after = new Set(before);
      if (on) after.add(key);
      else after.delete(key);
      return after;
    });

  const tick = (key, on) => {
    setError('');
    mark(key, on);
    saving.current = saving.current
      .then(() => call('/api/v1/tester/progress', { method: 'POST', body: { task: key, done: on } }))
      .catch((err) => {
        mark(key, !on);
        setError(`That tick wasn’t saved. ${friendlyError(err, 'Try again.')}`);
      });
  };

  const next = TASKS.find((task) => !done.has(task.key));
  const goTo = (id) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: id.startsWith('task-') ? 'center' : 'start' });
  };

  return (
    <>
      {started ? (
        <section className={styles.back}>
          <NightSentence size="page" tone="gold">
            {name ? `Welcome back, ${name}.` : 'Welcome back.'}
          </NightSentence>
          <p>{next ? `You’ve done ${done.size} of ${TOTAL}. Next up: ${lower(next.title)}.` : 'You’ve done the whole list. Thank you.'}</p>
          <ButtonRow>
            {next ? <Button onClick={() => goTo(`task-${next.key}`)}>Carry on</Button> : null}
            <Button variant="line" onClick={() => goTo('anything')}>
              Tell us something else
            </Button>
          </ButtonRow>
          <details className={styles.again}>
            <summary>How to install the app</summary>
            {install}
          </details>
        </section>
      ) : (
        <>
          <section className={styles.hero}>
            <div className={styles.heroWords}>
              <NightSentence tone="gold" className={styles.selected}>
                You’ve been selected.
              </NightSentence>
              <p>
                <b>You’re one of the first to try the brand new Manchester Gents app and website.</b> Have a proper look round, then tell us what works
                and what doesn’t.
              </p>
              <ButtonRow>
                <Button onClick={() => goTo('install')}>Get the app</Button>
                <Button variant="line" onClick={() => goTo('list')}>
                  See what to test
                </Button>
              </ButtonRow>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/tester-devices.webp" width={1100} height={958} alt="The new app on an iPhone, an iPhone Duo and an iPad" />
          </section>
          {install}
        </>
      )}

      <div id="list" className={styles.list}>
        <div className={styles.bar}>
          <b role="status">{done.size === TOTAL ? 'All done. Thank you!' : `${done.size} of ${TOTAL} done`}</b>
          <Meter value={done.size} max={TOTAL} className={styles.meter} />
        </div>
        <section className={styles.todo} aria-labelledby="what-to-test">
          <h2 id="what-to-test">What to test</h2>
          <p className={styles.quiet}>
            Do as much as you like, in any order. Tick what works. If something’s wrong or confusing, tell us right there on the line. Your ticks are
            saved, so come back whenever you have ten minutes.
          </p>
          <FormMessage tone="error">{error}</FormMessage>
          {TASK_GROUPS.map((group) => (
            <div key={group.title} className={styles.group}>
              <h3>
                {group.title}
                <small>{group.hint}</small>
              </h3>
              <ul>
                {group.tasks.map((task) => (
                  <Task
                    key={task.key}
                    task={task}
                    where={group.where}
                    done={done.has(task.key)}
                    told={told.has(task.key)}
                    userAgent={userAgent}
                    onTick={tick}
                    onTold={(key) => setTold((before) => new Set(before).add(key))}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>

      <section className={styles.last}>
        <div id="anything">
          <h2>Anything else?</h2>
          <p className={styles.quiet}>An idea, a word that reads badly, something you loved. It all helps.</p>
          {sent ? (
            <div role="status">
              <p className={styles.sentLine}>Thanks, that’s sent. We read every one.</p>
              <button type="button" className={styles.textButton} onClick={() => setSent(false)}>
                Send another
              </button>
            </div>
          ) : (
            <FeedbackForm userAgent={userAgent} onSent={() => setSent(true)} />
          )}
        </div>
        <div>
          <h2>Good to know</h2>
          <ul className={styles.facts}>
            <li>
              <b>This is a test copy.</b> Messages, places and photos here won’t carry over to the real app and website.
            </li>
            <li>
              <b>Please keep it to yourself.</b> The members you’ll see are real, so don’t share this page or post screenshots.
            </li>
            <li>
              <b>Never pay with your own card.</b> Use the test card number on the list.
            </li>
            <li>
              <b>Stuck?</b> Email <a href="mailto:hello@manchestergents.com">hello@manchestergents.com</a>.
            </li>
          </ul>
        </div>
      </section>
    </>
  );
}
