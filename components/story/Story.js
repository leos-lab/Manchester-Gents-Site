'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import { AVATAR_TYPES, copyReference, uploadAvatar } from '@/lib/avatarUpload';
import { friendlyError } from '@/lib/friendlyError';
import Lights from './Lights';
import { storySlides, storyWaits, unanswered } from './slides';
import styles from './story.module.css';

// A tap this short turns the page; longer is a hold, which pauses.
const TAP_MS = 260;

const save = (what) =>
  fetch('/api/v1/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(what), keepalive: true }).catch(() => {});

const Chevron = ({ d }) => (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d={d} />
  </svg>
);

// The "what's new" story (documentation/mockups/whats-new-story.html): full
// screen, over the page they were going to, once for each member. Slides move
// on by themselves; tap right or left (or the arrow keys) to turn, hold to
// pause. Skip or Escape leaves, once the questions (news emails, their photo)
// are answered. WhatsNew.js loads what it shows.
export default function Story({ mine, newMember = false, news = false, needsPhoto, referencePhoto, support, stores }) {
  const pathname = usePathname();
  const router = useRouter();
  const [done, setDone] = useState(false);
  const waiting = storyWaits(pathname);

  // Seen, however it ends. If that can't be saved it still closes, and comes
  // back another day.
  const finish = useCallback(() => {
    setDone(true);
    save({ whatsNewSeen: true });
  }, []);

  if (done || waiting) return null;
  return <Slides mine={mine} newMember={newMember} news={news} needsPhoto={needsPhoto} referencePhoto={referencePhoto} support={support} stores={stores} onFinish={finish} onPhoto={() => router.refresh()} />;
}

function Slides({ mine, newMember, news, needsPhoto, referencePhoto, support, stores, onFinish, onPhoto }) {
  // As it was when it opened: a new photo mustn't take its own slide away.
  const [slides] = useState(() => storySlides({ firstName: mine.firstName, newMember, news, needsPhoto, reference: Boolean(referencePhoto), support, stores }));
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState([]); // the questions they've answered
  const [skipped, setSkipped] = useState(false);
  const [paused, setPaused] = useState(false);
  const [still, setStill] = useState(false); // "reduce motion": nothing moves by itself
  const [busy, setBusy] = useState(null); // 'reference' | 'upload'
  const [problem, setProblem] = useState(null);
  const dialog = useRef(null);
  const words = useRef(null);
  const bar = useRef(null);
  const file = useRef(null);
  const held = useRef(false);
  const pressed = useRef(0);
  const pausedNow = useRef(false); // `paused`, for the clock
  useEffect(() => {
    pausedNow.current = paused;
  }, [paused]);

  const slide = slides[at];
  const last = at === slides.length - 1;
  const waits = last || slide.secs === 0;
  const question = unanswered(slides, answers);
  const asking = question === at;
  const lights = useMemo(() => ({ ...mine, referencePhoto }), [mine, referencePhoto]);

  const turn = useCallback(
    (by) => {
      if (busy || (by > 0 && asking)) return;
      // What had the keyboard is about to go.
      if (words.current?.contains(document.activeElement)) dialog.current?.focus();
      setProblem(null);
      setAt((now) => Math.max(0, Math.min(slides.length - 1, now + by)));
    },
    [asking, busy, slides.length]
  );

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    element.focus();
    // The page behind doesn't scroll.
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const follow = () => setStill(motion.matches);
    follow();
    motion.addEventListener('change', follow);
    return () => {
      document.documentElement.style.overflow = overflow;
      motion.removeEventListener('change', follow);
    };
  }, []);

  // On a very short window the words scroll: each slide starts at its top.
  useEffect(() => {
    if (words.current) words.current.scrollTop = 0;
  }, [at]);

  // The clock: fills this slide's bar, then turns the page. Stops while it's
  // paused or held, or the tab is in the background.
  useEffect(() => {
    if (waits || still) {
      bar.current?.style.setProperty('--p', 1);
      return undefined;
    }
    let spent = 0;
    let before = performance.now();
    let frame;
    const tick = (now) => {
      const passed = Math.min(100, now - before) / 1000;
      before = now;
      if (!pausedNow.current && !held.current && !document.hidden) spent += passed;
      bar.current?.style.setProperty('--p', Math.min(1, spent / slide.secs));
      if (spent >= slide.secs) turn(1);
      else frame = requestAnimationFrame(tick);
    };
    bar.current?.style.setProperty('--p', 0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [slide, waits, still, turn]);
  const onControl = (event) => Boolean(event.target.closest('a, button, input'));
  const press = (event) => {
    if (onControl(event) || event.button) return;
    pressed.current = performance.now();
    held.current = true;
  };
  const release = (event) => {
    const quick = pressed.current && performance.now() - pressed.current < TAP_MS;
    pressed.current = 0;
    held.current = false;
    if (!quick || event.type !== 'pointerup') return;
    const { left, width } = dialog.current.getBoundingClientRect();
    turn((event.clientX - left) / width < 0.32 ? -1 : 1);
  };
  const key = (event) => {
    if (event.key === 'ArrowRight') turn(1);
    else if (event.key === 'ArrowLeft') turn(-1);
    else if (event.key === ' ' && !onControl(event) && !waits && !still) {
      event.preventDefault();
      setPaused((on) => !on);
    }
  };

  // Skip and Escape: to the next question, or out if there are none left.
  const skip = () => {
    if (busy || asking) return;
    if (question < 0) onFinish();
    else {
      dialog.current?.focus();
      setSkipped(true);
      setAt(question);
    }
  };
  // They've answered: on to the next slide, or the end. Someone who skipped goes
  // only to the questions.
  const answered = (what = { avatarPromptDone: true }) => {
    save(what);
    const now = [...answers, slide.key];
    const next = skipped ? unanswered(slides, now) : at + 1;
    if (last || next < 0) onFinish();
    else {
      dialog.current?.focus();
      setAnswers(now);
      setAt(next);
    }
  };
  const setPhoto = async (how, work) => {
    setBusy(how);
    setProblem(null);
    try {
      await work();
      onPhoto();
      setBusy(null);
      answered();
    } catch (error) {
      setBusy(null);
      setProblem(friendlyError(error));
    }
  };

  const act = {
    app: stores ? (
      <>
        {stores.ios ? <Button href={stores.ios}>Get it for iPhone</Button> : null}
        {stores.android ? (
          <Button href={stores.android} variant={stores.ios ? 'line' : 'gold'}>
            Get it for Android
          </Button>
        ) : null}
      </>
    ) : null,
    news: (
      <>
        <Button onClick={() => answered({ emailNews: true })}>Yes, email me</Button>
        <button type="button" className={styles.quiet} onClick={() => answered({ emailNews: false })}>
          No thanks
        </button>
      </>
    ),
    photo: (
      <>
        {referencePhoto ? (
          <Button onClick={() => setPhoto('reference', copyReference)} disabled={Boolean(busy)}>
            {busy === 'reference' ? 'Saving…' : 'Use this photo'}
          </Button>
        ) : null}
        <Button variant={referencePhoto ? 'line' : 'gold'} onClick={() => file.current.click()} disabled={Boolean(busy)}>
          {busy === 'upload' ? 'Uploading…' : referencePhoto ? 'Choose another' : 'Choose a photo'}
        </Button>
        <button
          type="button"
          className={styles.quiet}
          onClick={() => answered()}
          disabled={Boolean(busy)}
          aria-label={mine.initial ? `Not now, show my initial, ${mine.initial}` : undefined}
        >
          {mine.initial ? (
            <i className={styles.initial} aria-hidden="true">
              {mine.initial}
            </i>
          ) : null}
          {mine.initial ? 'Not now, show my initial' : 'Not now'}
        </button>
        <input
          ref={file}
          type="file"
          accept={AVATAR_TYPES}
          hidden
          onChange={(event) => {
            const [chosen] = event.target.files;
            event.target.value = '';
            if (chosen) setPhoto('upload', () => uploadAvatar(chosen));
          }}
        />
      </>
    ),
    support: (
      <>
        <Button href="/support-the-club" onClick={onFinish}>
          Support the club
        </Button>
        <Button variant="line" onClick={onFinish}>
          Not now
        </Button>
      </>
    )
  };

  return (
    <dialog
      ref={dialog}
      className={still ? `${styles.story} ${styles.byHand}` : styles.story}
      aria-label={newMember ? 'Welcome to Manchester Gents' : 'What’s new at Manchester Gents'}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        skip();
      }}
      // A browser can close it on a second Escape, whatever we say above.
      onClose={() => {
        if (question < 0) onFinish();
        else {
          dialog.current.showModal();
          skip();
        }
      }}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={key}
    >
      <div className={styles.top}>
        <div className={styles.bars} aria-hidden="true">
          {slides.map(({ key: name }, n) => (
            // A new element for the slide in progress, so the clock's fill goes with it.
            <i key={`${name}${n === at}`} ref={n === at ? bar : null} style={n === at ? undefined : { '--p': n < at ? 1 : 0 }} />
          ))}
        </div>
        <div className={styles.tools}>
          <span className={styles.mark} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/Logo.svg" alt="" draggable={false} />
          </span>
          <span className={styles.name}>Manchester Gents</span>
          {waits || still ? null : (
            <button type="button" className={styles.tool} aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused((on) => !on)}>
              <svg viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
                <path d={paused ? 'M4.5 2.5 15 9 4.5 15.5z' : 'M4 3h3.4v12H4zM10.6 3H14v12h-3.4z'} />
              </svg>
            </button>
          )}
          {last || asking ? null : (
            <button type="button" className={styles.tool} onClick={skip} disabled={Boolean(busy)}>
              Skip
            </button>
          )}
        </div>
      </div>

      <div className={styles.view} aria-hidden="true">
        <Lights scene={slide.scene} mine={lights} />
      </div>

      <div className={styles.words} ref={words}>
        {slides.map(({ key: name, title, text }, n) => (
          <div key={name} className={n === at ? `${styles.slide} ${styles.on}` : styles.slide} inert={n !== at}>
            <h2>{title}</h2>
            <p>{text}</p>
            {act[name] || (n === slides.length - 1 && name === 'app') ? (
              <div className={name === 'news' ? `${styles.act} ${styles.stacked}` : styles.act}>
                {act[name]}
                {n === slides.length - 1 && name === 'app' ? (
                  <Button href="/dashboard" variant={stores ? 'line' : 'gold'} onClick={onFinish}>
                    See your evenings
                  </Button>
                ) : null}
              </div>
            ) : null}
            {name === 'photo' && problem ? (
              <p className={styles.problem} role="alert">
                {problem}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <button type="button" className={`${styles.turn} ${styles.back}`} aria-label="Back" onClick={() => turn(-1)} disabled={at === 0 || Boolean(busy)}>
        <Chevron d="M11.5 3 5.5 9l6 6" />
      </button>
      <button type="button" className={`${styles.turn} ${styles.next}`} aria-label="Next" onClick={() => turn(1)} disabled={last || asking || Boolean(busy)}>
        <Chevron d="m6.5 3 6 6-6 6" />
      </button>
      <p className={styles.spoken} aria-live="polite">
        {`${at + 1} of ${slides.length}. ${slide.title} ${slide.text}`}
      </p>
    </dialog>
  );
}
