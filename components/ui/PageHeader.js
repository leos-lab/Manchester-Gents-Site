import Link from 'next/link';
import styles from './PageHeader.module.css';

// A page's opening: an optional way back, the title in Thelorin, the main
// action on the right, and a sentence saying what needs doing.
//   title, lead, actions (node), back { href, label }
export default function PageHeader({ title, lead, actions = null, back = null, as: Tag = 'h1', className }) {
  return (
    <header className={[styles.header, className].filter(Boolean).join(' ')}>
      {back ? (
        <Link href={back.href} className={styles.back}>
          {back.label}
        </Link>
      ) : null}
      <div className={styles.row}>
        <Tag className={styles.title}>{title}</Tag>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      {lead ? <p className={styles.lead}>{lead}</p> : null}
    </header>
  );
}
