'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { CHOICES, LEAST, MOST, cash, parseAmount } from '@/lib/support/money';
import styles from './support.module.css';

export const BAD_AMOUNT = `Enter an amount from ${cash(LEAST)} to ${cash(MOST)}, like 6 or 7.50.`;

// "Choose what feels right": three amounts, or their own.
//   start     pence, chosen to begin with
//   onChange  told the amount in pence, or null while it isn't one we take
//   error     shown under it
// The box for their own amount is named "own", so a form can put them back in it.
export default function AmountPicker({ start, onChange, error }) {
  const id = useId();
  const known = CHOICES.includes(start);
  const [choice, setChoice] = useState(known ? start : 'other');
  const [own, setOwn] = useState(known ? '' : cash(start).slice(1));
  const box = useRef(null);
  const justChose = useRef(false);

  // Choosing "Other" goes straight to its box, once it's there.
  useEffect(() => {
    if (justChose.current && choice === 'other') box.current.focus();
    justChose.current = false;
  }, [choice]);

  const choose = (next) => {
    justChose.current = true;
    setChoice(next);
    onChange(next === 'other' ? parseAmount(own) : next);
  };
  const type = (event) => {
    setOwn(event.target.value);
    onChange(parseAmount(event.target.value));
  };

  return (
    <fieldset className={styles.pick}>
      <legend>Choose what feels right</legend>
      <p className={styles.any}>Any amount makes a difference.</p>
      <div className={styles.amounts}>
        {[...CHOICES, 'other'].map((value) => (
          <label key={value}>
            <input type="radio" name={id} value={value} checked={value === choice} onChange={() => choose(value)} />
            {value === 'other' ? 'Other' : cash(value)}
          </label>
        ))}
      </div>
      {choice === 'other' ? (
        <div className={styles.own}>
          <label htmlFor={`${id}-own`}>Your amount each month</label>
          <div className={styles.money}>
            <span aria-hidden="true">£</span>
            <input
              ref={box}
              id={`${id}-own`}
              name="own"
              inputMode="decimal"
              autoComplete="off"
              value={own}
              onChange={type}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-problem` : undefined}
            />
          </div>
        </div>
      ) : null}
      {/* Always there, as a screen reader only says what changes in it. */}
      <p id={`${id}-problem`} className={styles.problem} role="alert">
        {error}
      </p>
    </fieldset>
  );
}
