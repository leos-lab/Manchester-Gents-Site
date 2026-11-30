import styles from './SectionHeading.module.css';

// A section's heading in plain type, with an optional count beside it and a
// sentence under it.
//   children, sub, count, size 'normal' | 'small', as (h2 default), id
export default function SectionHeading({ children, sub, count, size = 'normal', as: Tag = 'h2', id, className }) {
  return (
    <>
      <Tag id={id} className={[styles.title, size === 'small' ? styles.small : null, className].filter(Boolean).join(' ')}>
        {children}
        {count !== undefined && count !== null ? <span className={styles.count}>{count}</span> : null}
      </Tag>
      {sub ? <p className={styles.sub}>{sub}</p> : null}
    </>
  );
}
