import styles from './Section.module.css';

// One section of a calm single-column page (settings, a form in parts): a rule
// above, an Inter heading, a quieter line saying who sees it or what it's for.
//   id        used for the heading (aria-labelledby), optional
//   title     the heading (h2 by default; headingAs to change)
//   intro     the line under it, optional (string or node)
export default function Section({ id, title, intro, as: Tag = 'section', headingAs: Heading = 'h2', className, children }) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <Tag id={id} className={[styles.section, className].filter(Boolean).join(' ')} aria-labelledby={headingId}>
      {title ? (
        <Heading id={headingId} className={styles.title}>
          {title}
        </Heading>
      ) : null}
      {intro ? <p className={styles.intro}>{intro}</p> : null}
      {children}
    </Tag>
  );
}
