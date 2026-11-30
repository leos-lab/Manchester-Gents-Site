'use client';

import styles from './RadioCards.module.css';

// Choose one, each choice a bold line and a quieter one.
//   legend, name, value, onChange(value)
//   options [{ value, title, text?, disabled? }]
export default function RadioCards({ legend, name, value, onChange, options = [], className }) {
  return (
    <fieldset className={[styles.group, className].filter(Boolean).join(' ')}>
      {legend ? <legend className={styles.legend}>{legend}</legend> : null}
      {options.map((option) => (
        <label key={option.value} className={styles.card}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={option.disabled}
            onChange={() => onChange?.(option.value)}
          />
          <span>
            <b className={styles.title}>{option.title}</b>
            {option.text ? <span className={styles.text}>{option.text}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
