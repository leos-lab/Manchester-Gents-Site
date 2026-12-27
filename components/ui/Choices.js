import { useId } from 'react';
import styles from './Choices.module.css';

// One choice from a few, as real radio buttons with gold rings.
//   legend   the question ("Can other members see your first name?")
//   hint     a quieter line under the question, optional
//   name     the radio group name
//   options  [{ value, label, text?, disabled? }]: text is a quieter line
//            under the label
//   value    the chosen value; onChange(value)
//   column   stack the options (default: side by side)
//   cards    each option a boxed card with a bold line and a quieter one,
//            stacked (admin: who a message is for, which night gets a cover)
//   id       given to the first option (to move focus to the question)
//   error    a message under the options
export default function Choices({ legend, hint, name, options = [], value, onChange, column = false, cards = false, id, error, className }) {
  const autoId = useId();
  const group = name || autoId;
  const errorId = error ? `${id || autoId}-error` : undefined;
  const tall = options.some((option) => option.text);
  return (
    <fieldset className={[styles.choices, className].filter(Boolean).join(' ')}>
      {legend ? <legend className={styles.legend}>{legend}</legend> : null}
      {hint ? <p className={styles.hint}>{hint}</p> : null}
      <div className={[styles.options, column || cards ? styles.column : null, cards ? styles.cards : null].filter(Boolean).join(' ')}>
        {options.map((option, index) => (
          <label key={String(option.value)} className={[styles.option, cards ? styles.card : tall ? styles.tall : null].filter(Boolean).join(' ')}>
            <input
              id={index === 0 ? id : undefined}
              type="radio"
              name={group}
              value={String(option.value)}
              checked={value === option.value}
              disabled={option.disabled}
              aria-describedby={errorId}
              onChange={() => onChange?.(option.value)}
            />
            <span className={styles.ring} aria-hidden="true" />
            {cards ? (
              <span>
                <b className={styles.cardTitle}>{option.label}</b>
                {option.text ? <span className={styles.cardText}>{option.text}</span> : null}
              </span>
            ) : (
              <span>
                {option.label}
                {option.text ? <span className={styles.text}>{option.text}</span> : null}
              </span>
            )}
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
