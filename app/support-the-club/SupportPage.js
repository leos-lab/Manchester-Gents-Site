import Link from 'next/link';
import Footer from '@/components/Footer';
import NavBar from '@/components/NavBar';
import bokeh from '@/components/night/bokeh.module.css';
import BadgePreview from '@/components/support/BadgePreview';
import SupportEmblem from '@/components/support/SupportEmblem';
import SupportOffer from '@/components/support/SupportOffer';
import SupporterBadge from '@/components/support/SupporterBadge';
import VisitorOffer from '@/components/support/VisitorOffer';
import YourSupport from '@/components/support/YourSupport';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';
import { USUAL, cash, netPence } from '@/lib/support/money';
import styles from './page.module.css';

// The headline, a sentence or clause to a line.
const ASK = ['If the club means something to you,', 'you can help look after it.'];
const THANK = ['Thank you for looking after the club.'];
const JOINED = ['Thank you.', 'It means a lot.'];

// Who chose to help, to a supporter, who is one of the `count`.
const helpers = (count) => ({ 1: 'you', 2: 'you and one other member' })[count] || 'you and a few others';

// /support-the-club as it looks (documentation/mockups/support-window.html).
// Plain data in, no database: page.js does the asking.
//   board     supportBoard(): never passed on whole to a client component
//   support   this member's own, or null
//   me        { name, avatarUrl }, as other members see them
//   thanks    they're back from paying
//   visitor   signed out (documentation/mockups/support-signed-out.html): only
//             `board`, with nobody named in it
export default function SupportPage({ board, support = null, me = null, publishableKey, thanks = false, visitor = false }) {
  const { count, named, quiet, summary, costs } = board;
  const justJoined = thanks && support?.state === 'active';
  // Until there's a total to show, the price. A supporter already pays theirs.
  const under = summary.line || (support ? null : `Support us for ${cash(USUAL)} a month.`);
  const headline = justJoined ? JOINED : support ? THANK : ASK;

  return (
    <PageShell className={styles.stage}>
      <NavBar />
      <div className={`${bokeh.c3} ${styles.lights}`} aria-hidden="true" />
      <main className={visitor ? `${styles.page} ${styles.visitor}` : styles.page}>
        <div className={styles.hero}>
          <div>
            <h1>
              {headline.map((line) => (
                <span key={line}>{line} </span>
              ))}
            </h1>
            {thanks && !support ? (
              <p className={styles.unheard} role="status">
                We haven’t heard from Stripe yet. If you’ve just paid, refresh this page in a minute.
              </p>
            ) : null}
            <div className={styles.note}>
              {support ? (
                <p>
                  The website, the app and the chat keep going because {helpers(count)} chose to help. It’s a kind thing to do, and the whole club feels it.
                </p>
              ) : (
                <>
                  <p>
                    Manchester Gents is run by people who love a good night in good company. Keeping it going has a few costs: the website, the app and the chat.
                  </p>
                  {visitor ? (
                    <p>
                      Some of our members chip in each month to help with those. Nobody has to, and nobody’s treated differently. You’re just as much a part of it
                      either way.
                    </p>
                  ) : (
                    <p>If you’d like to help with those, thank you. If you can’t, or you’d rather not, nothing changes. You’re just as much a part of it.</p>
                  )}
                </>
              )}
            </div>
          </div>
          <SupportEmblem crowned={Boolean(support)} settle={justJoined} />
        </div>

        <section className={styles.fund} aria-labelledby="count">
          <h2 id="count">{count ? `${count} ${count === 1 ? 'member supports' : 'members support'} the club` : 'Supporting the club'}</h2>
          {summary.showTotal ? (
            <div className={styles.track} style={{ '--to': `${summary.fraction * 100}%` }} aria-hidden="true">
              <div className={styles.fill} />
              {summary.covered ? <div className={styles.more} /> : null}
            </div>
          ) : null}
          {under ? <p className={styles.under}>{under}</p> : null}
          {visitor ? (
            <VisitorOffer />
          ) : (
            <YourSupport support={support} name={me.name} avatarUrl={me.avatarUrl} justJoined={justJoined}>
              <SupportOffer publishableKey={publishableKey} />
            </YourSupport>
          )}
        </section>

        {named.length ? (
          <section className={styles.thanks} aria-labelledby="thanks">
            <h2 id="thanks">Thank you</h2>
            <p>
              To the members who help look after the club.
              {quiet ? ` That includes ${quiet === 1 ? 'one' : quiet} who’d rather not be named.` : null}
            </p>
            <ul className={styles.wall}>
              {named.map((member) => (
                <li key={member.id}>
                  <Link href={`/members/${member.id}`} aria-label={`${member.name}, Supporter`}>
                    <Avatar shape="portrait" src={member.avatarUrl} name={member.name} className={styles.portrait} />
                    <span className={member.name.startsWith('@') ? `${styles.nameRow} ${styles.handleRow}` : styles.nameRow}>
                      <b title={member.name}>{member.name}</b> <SupporterBadge />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className={styles.columns}>
          <section className={styles.does} aria-labelledby="where">
            <h2 id="where">Where it goes</h2>
            <h3>Keeping it running</h3>
            <p>
              {costs.firstYear
                ? `The website, app and chat cost about £${costs.pounds} a month in the first year, with the admin behind them, and about £${costs.laterPounds} after that. Any amount helps.`
                : `The website, app and chat cost about £${costs.pounds} a month, with the admin behind them. Any amount helps.`}
            </p>
            <h3>Extras for the club</h3>
            <p>
              Anything above that goes back into Manchester Gents, on things like club merch and extras for our nights. Got an idea for it?{' '}
              <a href="mailto:hello@manchestergents.com">Tell us</a>.
            </p>
            <h3>A small thank you</h3>
            {visitor ? (
              <>
                <p>
                  Supporters get a badge on their website profile and their name in a thank-you list, which only members can see. They can turn both off. The
                  badge is the same whatever they give, and we never show what each person gives.
                </p>
                <div className={styles.sample}>
                  <SupporterBadge withWord />
                </div>
              </>
            ) : (
              <>
                <p>
                  A badge on your website profile and your name in the thank-you list, or neither if you’d rather keep it quiet. The badge is the same whatever
                  you give, and we never show what each person gives. Everyone gets the same nights, places and chat, whether they chip in or not.
                </p>
                <div className={styles.sample}>
                  <BadgePreview name={me.name} avatarUrl={me.avatarUrl}>
                    How your badge will look
                  </BadgePreview>
                </div>
              </>
            )}
          </section>

          <section className={styles.costs} aria-labelledby="costs">
            <h2 id="costs">What it costs to run</h2>
            <table>
              <tbody>
                {costs.rows.map((row) => (
                  <tr key={row.name} style={{ '--part': row.part }}>
                    <th scope="row">
                      {row.name} <span>{row.what}</span>
                    </th>
                    <td>£{row.pounds}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">About, each month</th>
                  <td>£{costs.pounds}</td>
                </tr>
              </tfoot>
            </table>
            <p>
              Rounded to the nearest pound. Worked out in {costs.checked}. Card fees are about 20p plus 2p in every pound, so {cash(netPence(USUAL))} of {cash(USUAL)}{' '}
              reaches us.
            </p>
          </section>
        </div>

        {visitor ? (
          <section className={`${styles.thanks} ${styles.hello}`} aria-labelledby="hello">
            <h2 id="hello">New here?</h2>
            <p>Come to a night first. You don’t need to chip in to be part of it.</p>
            <Button href="/events" variant="line">
              See what’s on
            </Button>
          </section>
        ) : null}
      </main>
      <Footer />
    </PageShell>
  );
}
