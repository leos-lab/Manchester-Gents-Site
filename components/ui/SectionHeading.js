import styles from './SectionHeading.module.css';

// A section's heading in plain type (Inter, 22px; 20px on a phone), with an
// optional count beside it and a quieter sentence under it. NightBand and
// Section use it for their titles.
//   children, sub, count, size 'normal' | 'small' (17px, for a form's parts),
//   as (h2 default), id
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
