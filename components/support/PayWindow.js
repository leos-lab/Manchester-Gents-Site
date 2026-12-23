'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import { cash } from '@/lib/support/money';
import { openPayForm } from './payForm';
import styles from './support.module.css';

// Paying, in a window over the page (documentation/mockups/support-window.html).
// The head is ours; the form is Stripe's. Each opening asks for a new Checkout.
//   onClose  the window has closed: take it off the page
export default function PayWindow({ amountPence, publishableKey, onClose }) {
  const dialog = useRef(null);
  const shut = useRef(null);
  const place = useRef(null);
  const headingId = useId();
  const [attempt, setAttempt] = useState(1);
  const [step, setStep] = useState('loading'); // 'loading', 'ready' or 'lost'
  const [refusal, setRefusal] = useState(null);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  // Closing the window, or trying again, destroys the form first.
  useEffect(
    () =>
      openPayForm({
        amountPence,
        publishableKey,
        place: place.current,
        onReady: () => setStep('ready'),
        onFail: (words) => {
          setRefusal(words);
          setStep('lost');
        },
        onAlready: () => window.location.reload(),
        // The same way back as from a bank's page.
        onPaid: () => window.location.assign('/support-the-club?thanks=1')
      }),
    [amountPence, publishableKey, attempt]
  );

  const tryAgain = () => {
    setStep('loading');
    setAttempt((n) => n + 1);
    // This button goes, and the keyboard must keep its place in the window.
    shut.current.focus();
  };

  return (
    <dialog ref={dialog} className={styles.pay} aria-labelledby={headingId} onClose={onClose}>
      <div className={styles.payHead}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/Logo.svg" alt="" width={42} height={50} />
        <div>
          <h2 id={headingId}>Chip in {cash(amountPence)} a month</h2>
          <p>Renews every month. Stop whenever you like.</p>
        </div>
        <button ref={shut} type="button" className={styles.shut} aria-label="Close" onClick={() => dialog.current.close()} />
      </div>
      <div className={styles.payBody}>
        {step === 'loading' ? (
          <div className={styles.wait} role="status">
            <span className={styles.unseen}>Loading the payment form</span>
            <i />
            <i />
            <i />
            <i />
          </div>
        ) : null}
        {step === 'lost' ? (
          <div className={styles.lost} role="alert">
            <p>{refusal || 'The payment form didn’t load. You haven’t been charged. Check your connection and try again.'}</p>
            <Button block onClick={tryAgain}>
              Try again
            </Button>
          </div>
        ) : null}
        <div ref={place} />
      </div>
    </dialog>
  );
}
