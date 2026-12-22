'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import FormMessage from '@/components/ui/FormMessage';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import { friendlyError } from '@/lib/friendlyError';
import { cash } from '@/lib/support/money';
import AmountPicker, { BAD_AMOUNT } from './AmountPicker';
import { askSupport } from './askSupport';
import BadgePreview from './BadgePreview';
import CancelStep, { WOULD, endedWords } from './CancelStep';
import styles from './support.module.css';

const NOT_NOW = 'You’re not a supporter at the moment.';

// "14 February" and "January 2027", in London.
const dateFormat = (parts) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...parts });
  return (iso) => format.format(new Date(iso));
};
const dayOf = dateFormat({ day: 'numeric', month: 'long' });
const monthOf = dateFormat({ month: 'long', year: 'numeric' });

// What it says for each state of their support (supportView in
// lib/support/rules.js).
const SAYS = {
  active: ({ amountPence, since, nextPayment }, justJoined) => {
    const next = `Your next payment of ${cash(amountPence)} is on ${dayOf(nextPayment)}.`;
    return ['You’re a supporter.', justJoined ? `${next} Stripe has emailed your receipt.` : `Since ${monthOf(since)}. ${next}`];
  },
  failed: ({ endsAt }) => [
    'You’re a supporter.',
    endsAt
      ? `Your last payment didn’t go through. Stripe may try again until your support ends on ${dayOf(endsAt)}.`
      : 'Your last payment didn’t go through. Stripe will try again over the next few days, and your badge stays while it does.'
  ],
  ending: ({ endsAt }) => [
    'Your support is ending.',
    `It ends on ${dayOf(endsAt)}, and your badge stays until then. You won’t be charged again. Thank you for everything you’ve put in.`
  ]
};

// What a button says while its call is out.
const WAITING = { portal: 'Opening Stripe…', resume: 'One moment…' };

// A supporter's own panel, on /support-the-club and their profile: what they
// give and when, changing or stopping it, and whether it shows.
//   support     getSupport()'s answer
//   name, avatarUrl   as other members see them
//   justJoined  back from paying
//   inSection   under a section's own heading, in one column (the profile)
//   onOver      told what to say once they're not a supporter: this panel goes
export default function SupporterPanel({ support, name, avatarUrl, justJoined = false, inSection = false, onOver }) {
  const Heading = inSection ? 'h3' : 'h2';
  const router = useRouter();
  // Our API's last answer. Until there is one, or once it may be out of date,
  // the page's own.
  const [answer, setAnswer] = useState(null);
  const view = answer || support;
  const { state } = view;
  // True until the fresh page is here. What `along` sets appears with it, not before.
  const [refreshing, startRefresh] = useTransition();
  const refresh = (along) =>
    startRefresh(() => {
      along?.();
      router.refresh();
    });
  const [busy, setBusy] = useState(null); // 'amount', 'shown', 'resume', 'cancel' or 'portal'
  const [problem, setProblem] = useState(null); // { at: one of those, words }
  const [opened, setOpened] = useState(null); // 'amount' or 'cancel', never both
  const [amount, setAmount] = useState(null);
  // What our API says cancelling would do, when this page can't tell. Not for
  // "ends_later": its date is the page's own to say.
  const [told, setTold] = useState({ code: null, round: 0 });
  const [resumed, setResumed] = useState(false);
  const firstButton = useRef(null);
  const cancelLink = useRef(null);

  // Back from Stripe's page with the Back button: this page can be just as it
  // was left, and they may have changed something there.
  useEffect(() => {
    const onShow = (event) => {
      setBusy((was) => (was === 'portal' ? null : was));
      if (!event.persisted) return;
      startRefresh(() => {
        setAnswer(null);
        router.refresh();
      });
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [router]);

  // Their support is ending, so there's nothing left to cancel.
  useEffect(() => {
    if (state !== 'ending' || opened !== 'cancel') return;
    setOpened(null);
    firstButton.current.focus();
  }, [state, opened]);

  const over = (words) => {
    onOver(words);
    refresh();
  };

  // One thing at a time. What they see next is what our API answered, never what
  // was asked for.
  const ask = async (what, work) => {
    if (busy) return;
    setBusy(what);
    setProblem(null);
    setResumed(false);
    try {
      await work();
    } catch (error) {
      setBusy(null);
      if (error.code === 'not_supporter') {
        over(NOT_NOW);
        return;
      }
      // Not a failure: nothing has been done, and they're asked again.
      const again = Boolean(WOULD[error.code]);
      if (!again) setProblem({ at: what, words: friendlyError(error, 'That didn’t work. Please try again.') });
      if (error.status !== 409) return;
      // Their support isn't as this page has it.
      if (what === 'amount') {
        // The amounts form goes, and stays gone if they change their mind.
        setOpened(null);
        firstButton.current.focus();
      }
      refresh(() => {
        setAnswer(null);
        if (again) setTold(({ round }) => ({ code: error.code === 'ends_later' ? null : error.code, round: round + 1 }));
      });
    }
  };
  const change = (what, body) =>
    ask(what, async () => {
      const reply = await askSupport('PATCH', '', body);
      setBusy(null);
      if (!reply.support) {
        over(what === 'cancel' ? endedWords(reply.payment) : NOT_NOW);
        return;
      }
      setAnswer(reply.support);
      setResumed(what === 'resume');
      if (what === 'amount') {
        setOpened(null);
        firstButton.current.focus();
      }
      // The wall, the count and the total are the server's.
      refresh();
    });
  // Stays busy: the page is on its way out.
  const openPortal = () =>
    ask('portal', async () => {
      const { url } = await askSupport('POST', '/portal');
      window.location.assign(url);
    });

  const open = (what) => {
    if (busy === 'cancel') return;
    setAmount(view.amountPence);
    setTold({ code: null, round: 0 });
    setProblem(null);
    setResumed(false);
    setOpened(what);
  };
  const keepGoing = () => {
    flushSync(() => open(null));
    cancelLink.current.focus();
  };
  const saveAmount = (event) => {
    event.preventDefault();
    if (amount) {
      change('amount', { amountPence: amount });
      return;
    }
    setProblem({ at: 'amount', words: BAD_AMOUNT });
    event.currentTarget.elements.own.focus();
  };

  const [heading, line] = SAYS[state](view, justJoined);
  const trouble = (...places) => (places.includes(problem?.at) ? problem.words : null);
  // The first button: the same one in every state, so the keyboard keeps its
  // place when what it does changes.
  const first = {
    active: { label: 'Change amount', onClick: () => open(opened === 'amount' ? null : 'amount'), expanded: opened === 'amount' },
    failed: { at: 'portal', label: 'Update your card', onClick: openPortal, gold: true },
    ending: { at: 'resume', label: 'Change your mind', onClick: () => change('resume', { ending: false }) }
  }[state];
  const would = told.code || (state === 'failed' ? 'ends_now_failed' : 'ends_later');

  return (
    <div className={inSection ? `${styles.two} ${styles.stacked}` : styles.two}>
      <div>
        <div aria-live="polite">
          <Heading>{heading}</Heading>
          <p className={styles.line}>{line}</p>
        </div>
        <div className={styles.pair}>
          {/* aria-disabled, not disabled: the keyboard would lose its place. */}
          <Button
            ref={firstButton}
            variant={first.gold ? 'gold' : 'line'}
            className={first.gold ? undefined : styles.quieter}
            aria-expanded={first.expanded}
            onClick={first.onClick}
            aria-disabled={busy === first.at || undefined}
          >
            {busy === first.at ? WAITING[busy] : first.label}
          </Button>
          {state === 'failed' ? null : (
            <Button variant="line" className={styles.quieter} onClick={openPortal} aria-disabled={busy === 'portal' || undefined}>
              {busy === 'portal' ? WAITING.portal : 'Card and payments'}
            </Button>
          )}
        </div>
        <FormMessage tone="error">{trouble('portal', 'resume')}</FormMessage>
        {state === 'active' && opened === 'amount' ? (
          <form className={styles.change} onSubmit={saveAmount} noValidate>
            <AmountPicker
              start={view.amountPence}
              onChange={(pence) => {
                setAmount(pence);
                setProblem(null);
              }}
              error={trouble('amount')}
            />
            <Button type="submit" block aria-disabled={busy === 'amount' || undefined}>
              {busy === 'amount' ? 'Saving…' : amount ? `Change to ${cash(amount)} a month` : 'Change each month'}
            </Button>
            <p className={styles.after}>Starts with your next payment on {dayOf(view.nextPayment)}.</p>
          </form>
        ) : null}
        {state === 'ending' ? null : opened === 'cancel' ? (
          <CancelStep
            line={WOULD[would](dayOf(view.nextPayment))}
            round={told.round}
            heading={inSection ? 'h4' : 'h3'}
            sending={busy === 'cancel'}
            waiting={refreshing}
            problem={trouble('cancel')}
            onCancel={() => change('cancel', { ending: true, now: would !== 'ends_later' })}
            onKeep={keepGoing}
          />
        ) : (
          <button ref={cancelLink} type="button" className={`${styles.hint} ${styles.stop}`} onClick={() => open('cancel')}>
            Cancel my support
          </button>
        )}
        <FormMessage className={styles.said}>{resumed ? 'Your support carries on. Thank you.' : null}</FormMessage>
      </div>
      <div>
        <BadgePreview name={name} avatarUrl={avatarUrl} badge={view.shown}>
          How members see you
        </BadgePreview>
        <SettingRow
          title="Show that I’m a supporter"
          className={styles.setting}
          control={<Switch checked={view.shown} onChange={(shown) => change('shown', { shown })} label="Show that I’m a supporter" />}
        >
          Your badge on the website, and your name on the thank-you list.
        </SettingRow>
        <FormMessage tone="error">{trouble('shown')}</FormMessage>
      </div>
    </div>
  );
}
