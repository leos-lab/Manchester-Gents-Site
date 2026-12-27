import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { Cover, NightSentence } from '@/components/night';
import OnThisPage from './OnThisPage';
import styles from './LongformPage.module.css';
import PageShell from '@/components/ui/PageShell';

// A reading page (guidelines, privacy, the photography notice): a short cover
// band with the title, then the text at a comfortable width with the
// sections listed alongside.
//
// title     the page title (Thelorin, on the cover band)
// cover     from recentNightCover() ({ cover, seed })
// lede      the opening paragraph, larger
// updated   the quieter line under the lede ("Last updated 3 March 2025"), optional
// sections  [{ id, title }] for "On this page" (the headings carry the same ids)
// aside     extra content at the top of the side column (replaces "On this page")
// also      [{ href, label }] for "Also worth reading"
export default function LongformPage({ title, cover, lede, updated, sections = [], aside = null, also = [], children }) {
  return (
    <PageShell>
      <Cover cover={cover?.cover ?? null} seed={cover?.seed ?? title} size="band" top={<NavBar />} credit={false} className={styles.band}>
        <NightSentence size="page" className={styles.title}>
          {title}
        </NightSentence>
      </Cover>
      <main className={styles.doc}>
        <div className={styles.text}>
          {lede ? <p className={styles.lede}>{lede}</p> : null}
          {updated ? <p className={styles.updated}>{updated}</p> : null}
          {children}
        </div>
        <aside className={styles.side}>
          {aside}
          {!aside && sections.length ? <OnThisPage sections={sections} /> : null}
          {also.length ? (
            <nav className={styles.also} aria-labelledby="also-reading">
              <h2 id="also-reading" className={styles.sideTitle}>
                Also worth reading
              </h2>
              <ul className={styles.links}>
                {also.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href}>{item.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </aside>
      </main>
      <Footer />
    </PageShell>
  );
}

// A section of the text: an h2 the "On this page" list can link to.
export function LongformSection({ id, title, children }) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className={styles.heading}>
        {title}
      </h2>
      {children}
    </section>
  );
}

// The quiet side-column block: a heading and a short paragraph.
export function LongformNote({ title, children }) {
  return (
    <div className={styles.note}>
      <h2 className={styles.sideTitle}>{title}</h2>
      <p className={styles.why}>{children}</p>
    </div>
  );
}

// The row at the foot of the text with the one thing to do ("I agree").
export function LongformActions({ children }) {
  return <div className={styles.agree}>{children}</div>;
}

// Email addresses in a line of text, as links.
const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/;
const withEmailLinks = (text) =>
  text.split(EMAIL).map((part, i) =>
    i % 2 ? (
      <a key={i} href={`mailto:${part}`}>
        {part}
      </a>
    ) : (
      part
    )
  );

// Text blocks in the shape lib/consentContent.js uses: a string is a
// paragraph, { list } a bulleted list (items are strings or { lead, text }),
// { table: { columns, rows } } a two-column table.
export function LongformBlocks({ blocks }) {
  return blocks.map((block, i) => {
    if (typeof block === 'string') return <p key={i}>{withEmailLinks(block)}</p>;
    if (block.list) {
      return (
        <ul key={i} className={styles.list}>
          {block.list.map((item, j) =>
            typeof item === 'string' ? (
              <li key={j}>{withEmailLinks(item)}</li>
            ) : (
              <li key={j}>
                <b>{item.lead}:</b> {withEmailLinks(item.text)}
              </li>
            )
          )}
        </ul>
      );
    }
    if (block.table) {
      const [first, second] = block.table.columns;
      return (
        <table key={i} className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{first}</th>
              <th scope="col">{second}</th>
            </tr>
          </thead>
          <tbody>
            {block.table.rows.map(([a, b]) => (
              <tr key={a}>
                <th scope="row">{a}</th>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    return null;
  });
}
