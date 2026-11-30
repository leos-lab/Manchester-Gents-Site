import Link from 'next/link';
import Avatar from '@/components/ui/Avatar';
import styles from './Faces.module.css';

function Face({ person, index }) {
  const disc = <Avatar src={person.avatarUrl} seed={person.id ?? `${person.name}-${index}`} size={64} className={styles.disc} />;
  const body = (
    <>
      {disc}
      <span className={styles.name}>{person.name}</span>
      {person.note ? <small className={styles.note}>{person.note}</small> : null}
    </>
  );
  return (
    <li className={styles.face}>
      {person.href ? (
        <Link href={person.href} className={styles.link}>
          {body}
        </Link>
      ) : (
        body
      )}
    </li>
  );
}

// A row of members: face, first name, optional second line ("4 nights").
// After `max` faces, the last place says "and 29 more".
//
// people  [{ id, name, avatarUrl?, href?, note? }]
// total   how many there are in all (defaults to people.length)
// max     faces to show before "and N more" (default 8 places, as in the mock-up)
// moreHref  where "and N more" goes, optional
// label   accessible name for the list, e.g. "Who's coming"
export default function Faces({ people = [], total, max = 8, moreHref, label, className }) {
  const count = Math.max(total ?? people.length, people.length);
  const overflow = count > max;
  const shown = overflow ? people.slice(0, Math.max(max - 1, 0)) : people.slice(0, max);
  const more = count - shown.length;
  return (
    <ul className={[styles.faces, className].filter(Boolean).join(' ')} aria-label={label}>
      {shown.map((person, i) => (
        <Face key={person.id ?? `${person.name}-${i}`} person={person} index={i} />
      ))}
      {overflow && more > 0 ? (
        <Face person={{ name: `and ${more} more`, href: moreHref }} index={shown.length} />
      ) : null}
    </ul>
  );
}

// A small overlapping stack of faces (beside "34 going" on a cover).
// people [{ id, avatarUrl? }], max 4 by default.
export function FaceStack({ people = [], max = 4, className }) {
  return (
    <span className={[styles.stack, className].filter(Boolean).join(' ')} aria-hidden="true">
      {people.slice(0, max).map((person, i) => (
        <Avatar key={person.id ?? i} src={person.avatarUrl} seed={person.id ?? i} ring={false} className={styles.stackDisc} />
      ))}
    </span>
  );
}
