'use client';

import { useEffect, useRef, useState } from 'react';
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
import styles from './support.module.css';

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

// One function for good, so React calls it once: when what it's on appears.
const takeFocus = (element) => element?.focus();

// A supporter's own panel, on /support-the-club and their profile: what they
// give and when, changing or stopping it, and whether it shows.
//   support     getSupport()'s answer
//   name, avatarUrl   as other members see them
//   justJoined  back from paying
//   inSection   under a section's own heading, in one column (the profile)
export default function SupporterPanel({ support, name, avatarUrl, justJoined = false, inSection = false }) {
  const Heading = inSection ? 'h3' : 'h2';
  const router = useRouter();
  // Our API's last answer. Until there is one, or once it may be out of date,
  // the page's own.
  const [answer, setAnswer] = useState(undefined);
  const view = answer === undefined ? support : answer;
  // Their support is over. In a section, the refreshed page would take this panel
  // away without a word, and the keyboard's place with it, so it stays and says so.
  const refresh = (over) => {
    if (!over || !inSection) router.refresh();
  };
  const [busy, setBusy] = useState(null); // 'amount', 'shown', 'resume' or 'portal'
  const [problem, setProblem] = useState(null); // { at: one of those, words }
  const [changing, setChanging] = useState(false);
  const [amount, setAmount] = useState(null);
  const changeButton = useRef(null);
  const mainButton = useRef(null);

  // Back from Stripe's page with the Back button: this page can be just as it
  // was left, and they may have changed something there.
  useEffect(() => {
    const onShow = (event) => {
      setBusy((was) => (was === 'portal' ? null : was));
      if (!event.persisted) return;
      setAnswer(undefined);
      router.refresh();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [router]);

  // One thing at a time. What they see next is what our API answered, never what
  // was asked for.
  const ask = async (what, work) => {
    if (busy) return;
    setBusy(what);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem({ at: what, words: friendlyError(error, 'That didn’t work. Please try again.') });
      setBusy(null);
      // Their support isn't as this page has it.
      if (error.status === 409) {
        // The amounts form goes, and stays gone if they change their mind.
        if (what === 'amount') {
          setChanging(false);
          mainButton.current?.focus();
        }
        const over = error.code === 'not_supporter';
        setAnswer(over ? null : undefined);
        refresh(over);
      }
    }
  };
  const change = (what, body) =>
    ask(what, async () => {
      const reply = await askSupport('PATCH', '', body);
      setAnswer(reply.support);
      setBusy(null);
      if (what === 'amount') {
        setChanging(false);
        changeButton.current?.focus();
      }
      // The wall, the count and the total are the server's.
      refresh(!reply.support);
    });
  // Stays busy: the page is on its way out.
  const openPortal = () =>
    ask('portal', async () => {
      const { url } = await askSupport('POST', '/portal');
      window.location.assign(url);
    });

  const toggleChanging = () => {
    setAmount(view.amountPence);
    setProblem(null);
    setChanging(!changing);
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

  if (!view) {
    return (
      <p ref={takeFocus} tabIndex={-1} className={styles.over}>
        You’re not a supporter at the moment.
      </p>
    );
  }

  const { state } = view;
  const [heading, line] = SAYS[state](view, justJoined);
  const trouble = (...places) => (places.includes(problem?.at) ? problem.words : null);
  // The main button: the same one in every state, so the keyboard keeps its
  // place when what it does changes.
  const main = {
    active: { at: 'portal', label: 'Manage or cancel', onClick: openPortal },
    failed: { at: 'portal', label: 'Update your card', onClick: openPortal, gold: true },
    ending: { at: 'resume', label: 'Change your mind', onClick: () => change('resume', { ending: false }) }
  }[state];
  const waiting = busy === main.at;

  return (
    <div className={inSection ? `${styles.two} ${styles.stacked}` : styles.two}>
      <div>
        <div aria-live="polite">
          <Heading>{heading}</Heading>
          <p className={styles.line}>{line}</p>
        </div>
        <div className={styles.pair}>
          {state === 'active' ? (
            <Button ref={changeButton} variant="line" className={styles.quieter} aria-expanded={changing} onClick={toggleChanging}>
              Change amount
            </Button>
          ) : null}
          {/* aria-disabled, not disabled: the keyboard would lose its place. */}
          <Button
            key="main"
            ref={mainButton}
            variant={main.gold ? 'gold' : 'line'}
            className={main.gold ? undefined : styles.quieter}
            onClick={main.onClick}
            aria-disabled={waiting || undefined}
          >
            {!waiting ? main.label : main.at === 'portal' ? 'Opening Stripe…' : 'One moment…'}
          </Button>
        </div>
        <FormMessage tone="error">{trouble('portal', 'resume')}</FormMessage>
        {state === 'active' && changing ? (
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
