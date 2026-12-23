'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import { USUAL, cash } from '@/lib/support/money';
import { keyFacts, termsPath } from '@/lib/support/terms';
import AmountPicker, { BAD_AMOUNT } from './AmountPicker';
import PayWindow from './PayWindow';
import styles from './support.module.css';

// For members who don't support the club: what they'd be agreeing to, one button
// for the usual amount, and the choice of another. Paying opens a window. The
// facts have to stay together, just above the button, with nothing to open
// (lib/support/terms.js).
export default function SupportOffer({ publishableKey }) {
  const [picking, setPicking] = useState(false);
  const [amount, setAmount] = useState(USUAL); // null while it isn't one we take
  const [error, setError] = useState(null);
  const [paying, setPaying] = useState(null); // the amount, while the window is open
  const form = useRef(null);
  const button = useRef(null);

  // The link that opened the choice has gone, so the keyboard moves into it.
  useEffect(() => {
    if (picking) form.current.querySelector(':checked').focus();
  }, [picking]);

  const submit = (event) => {
    event.preventDefault();
    if (amount) {
      setPaying(amount);
      return;
    }
    setError(BAD_AMOUNT);
    form.current.elements.own.focus();
  };

  return (
    <>
      <div className={styles.two}>
        <div>
          <form ref={form} onSubmit={submit} noValidate>
            {picking ? (
              <AmountPicker
                start={USUAL}
                onChange={(pence) => {
                  setAmount(pence);
                  setError(null);
                }}
                error={error}
              />
            ) : null}
            <h3 className={styles.agree}>What you’re agreeing to</h3>
            <dl className={styles.facts}>
              {keyFacts(amount).map(([what, words]) => (
                <div key={what}>
                  <dt>{what}</dt>
                  <dd>{words}</dd>
                </div>
              ))}
            </dl>
            <Link href={termsPath(amount)} className={styles.terms}>
              Read the full terms
            </Link>
            <Button ref={button} type="submit" block>
              {amount ? `Chip in ${cash(amount)} a month` : 'Chip in each month'}
            </Button>
          </form>
          {picking ? null : (
            <button type="button" className={styles.hint} onClick={() => setPicking(true)}>
              Or choose another amount
            </button>
          )}
          <p className={styles.after}>Stop whenever you like. No hard feelings.</p>
        </div>
        <div className={styles.small}>
          <p>
            Stripe takes the payment, and we never see your card details. It goes to PinstripeHQ Ltd, which runs the website and app for the club. It’s a company,
            not a charity. Your statement will say MANCHESTER GENTS.
          </p>
          <p>We’d like to thank you by name on this page. You can turn that off any time.</p>
        </div>
      </div>
      {paying ? (
        <PayWindow
          amountPence={paying}
          publishableKey={publishableKey}
          onClose={() => {
            setPaying(null);
            button.current.focus();
          }}
        />
      ) : null}
    </>
  );
}
