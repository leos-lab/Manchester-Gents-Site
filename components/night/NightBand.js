import SectionHeading from '@/components/ui/SectionHeading';
import styles from './night.module.css';

// A section of a night page under the cover, with the page's side gutters:
// "Later this season", "Who you'll see on Thursday".
// title  the section heading (components/ui/SectionHeading), optional
// sub    the quieter line under it, optional
// as     the wrapper element, default 'section'; headingAs default 'h2'
export default function NightBand({ title, sub, as: Tag = 'section', headingAs: Heading = 'h2', className, children, ...rest }) {
  return (
    <Tag className={[styles.band, className].filter(Boolean).join(' ')} {...rest}>
      {title ? (
        <SectionHeading as={Heading} sub={sub}>
          {title}
        </SectionHeading>
      ) : sub ? (
        <p className={styles.bandSub}>{sub}</p>
      ) : null}
      {children}
    </Tag>
  );
}

// The quiet side panel on an event page: Thelorin headings (h4), short paragraphs.
export function NightPanel({ as: Tag = 'aside', className, children, ...rest }) {
  return (
    <Tag className={[styles.panel, className].filter(Boolean).join(' ')} {...rest}>
      {children}
    </Tag>
  );
}
