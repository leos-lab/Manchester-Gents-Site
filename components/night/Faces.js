import Link from 'next/link';
import styles from './Faces.module.css';

const tint = (i) => (i % 3 === 2 ? styles.t3 : i % 2 === 1 ? styles.t2 : null);

function Face({ person, index }) {
  const disc = person.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={[styles.disc, tint(index)].filter(Boolean).join(' ')} src={person.avatarUrl} alt="" loading="lazy" decoding="async" />
  ) : (
    <span className={[styles.disc, tint(index)].filter(Boolean).join(' ')} aria-hidden="true" />
  );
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
      {people.slice(0, max).map((person, i) =>
        person.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={person.id ?? i} className={[styles.stackDisc, tint(i)].filter(Boolean).join(' ')} src={person.avatarUrl} alt="" loading="lazy" decoding="async" />
        ) : (
          <i key={person.id ?? i} className={[styles.stackDisc, tint(i)].filter(Boolean).join(' ')} />
        )
      )}
    </span>
  );
}
