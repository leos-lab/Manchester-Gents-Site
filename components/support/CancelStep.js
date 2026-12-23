'use client';

import { useId } from 'react';
import Button from '@/components/ui/Button';
import FormMessage from '@/components/ui/FormMessage';
import styles from './support.module.css';
import { takeFocus } from './takeFocus';

// What cancelling would do, by our API's code for it (cancelSupport in
// lib/support/service.js). `day` is when the month they've paid for ends.
export const WOULD = {
  ends_now_refund: () => 'You’re in your first 14 days, so we’ll refund everything you’ve paid. Your support ends today, and so does your badge. You won’t be charged again.',
  ends_later: (day) => `It’ll end on ${day}, and your badge stays until then. You won’t be charged again.`,
  ends_now_failed: () => 'It’ll end straight away, and so will your badge. We won’t try your card again.',
  ends_now_renewal: () => 'This month’s payment won’t be taken, and your support ends today. So does your badge.'
};

const DISPUTED = 'Your support has ended. You’ve asked your bank for this payment back, so it’ll come from them. If it doesn’t, email billing@manchestergents.com.';
// It ended at once: what became of the payment (`payment` in our API's answer).
const ENDED = {
  none: 'Your support has ended, and we won’t try your card again.',
  stopped: 'Your support has ended, and this month’s payment won’t be taken.',
  refunded: 'Your support has ended. This month’s payment had just gone through, so we’ve refunded it in full. It can take a few days to reach you.',
  refund_due: 'Your support has ended. If this month’s payment still goes through, we’ll refund it in full.',
  disputed: DISPUTED,
  refund_failed:
    'Your support has ended. This month’s payment had just gone through, and we couldn’t refund it automatically. We’ll sort it out: email billing@manchestergents.com if it hasn’t reached you in a week.'
};
// The same in the first 14 days, when they were promised a refund.
const REFUND = {
  refunded: 'Your support has ended, and we’ve refunded you in full. It can take a few days to reach you.',
  refund_due: 'Your support has ended, and we’ll refund you in full. It can take a few days to reach you.',
  disputed: DISPUTED,
  refund_failed:
    'Your support has ended. We couldn’t refund you automatically, so we’ll sort it out: email billing@manchestergents.com if it hasn’t reached you in a week.'
};
export const endedWords = (payment, promised) =>
  promised ? `${REFUND[payment] || REFUND.refund_due} Thank you for giving it a go.` : `${ENDED[payment || 'none']} Thank you for everything you’ve put in.`;

// "Cancel your support?", in place of the link that opened it.
//   line      what would happen, one of WOULD
//   refund    it comes with their money back
//   round     goes up each time they're asked again
//   heading   its heading's tag
//   sending   they've agreed, and there's no answer yet
//   waiting   the line may not be true any more, or something else is on its way
export default function CancelStep({ line, refund = false, round, heading: Heading, sending, waiting, problem, onCancel, onKeep }) {
  const lineId = useId();
  const held = sending || waiting;
  const keep = () => {
    if (!sending) onKeep();
  };
  return (
    <div className={styles.step} onKeyDown={(event) => event.key === 'Escape' && keep()}>
      {/* A new one each round, so it takes the keyboard again and the new line is read out with it. */}
      <Heading key={round} ref={takeFocus} tabIndex={-1} aria-describedby={lineId}>
        Cancel your support?
      </Heading>
      <p id={lineId} className={styles.line}>
        {line}
      </p>
      <div className={styles.pair}>
        <Button variant="line" className={styles.quieter} onClick={() => held || onCancel()} aria-disabled={held || undefined}>
          {held ? 'One moment…' : refund ? 'Cancel and refund me' : 'Cancel my support'}
        </Button>
        <Button variant="line" className={styles.quieter} onClick={keep} aria-disabled={sending || undefined}>
          Keep it going
        </Button>
      </div>
      <FormMessage tone="error">{problem}</FormMessage>
    </div>
  );
}
