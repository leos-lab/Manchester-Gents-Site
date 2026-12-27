import { guidelinesShort } from '@/lib/guidelinesShort';
import styles from './GuidelinesShort.module.css';

// The short version's points, each with a line under it: where people agree to
// them (app/guidelines/short, and joining in components/AuthForm.js), and where
// a member booking a night looks at them again.
export default function GuidelinesShort() {
  return (
    <ul className={styles.points}>
      {guidelinesShort.points.map(({ title, text }) => (
        <li key={title}>
          <b>{title}</b>
          <span className={styles.text}>{text}</span>
        </li>
      ))}
    </ul>
  );
}
