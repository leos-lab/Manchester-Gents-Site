import styles from './Note.module.css';

// A quiet boxed note beside or inside a form: a short heading and a few
// lines. tone 'plain' (default), 'gold' (something that needs doing) or
// 'success'. role: pass 'status' or 'alert' when it appears in response to
// an action.
export default function Note({ title, tone = 'plain', as: Tag = 'div', headingAs: Heading = 'h3', className, children, ...rest }) {
  return (
    <Tag className={[styles.note, styles[tone], className].filter(Boolean).join(' ')} {...rest}>
      {title ? <Heading className={styles.title}>{title}</Heading> : null}
      {children}
    </Tag>
  );
}
