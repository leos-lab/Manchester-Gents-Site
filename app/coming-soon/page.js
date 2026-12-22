import Link from "next/link";
import localFont from "next/font/local";
import { redirect } from "next/navigation";
import { getComingSoonConfig } from "@/lib/comingSoonConfig";
import { LogoTrigger, WhatsComingButton, WhatsComingSheet } from "./WhatsComing";
import styles from "./page.module.css";

export const metadata = {
  title: "2027 dates | Manchester Gents",
  description:
    "Four Saturdays in 2027. The website is getting an upgrade, and there's an app on the way.",
};

// Wording as on the 2027 poster.
const NIGHTS = [
  { day: "20", suffix: "th", month: "February", theme: "Back to Business" },
  {
    day: "24",
    suffix: "th",
    month: "April",
    cohost: "@londonyorkexecutive",
    href: "https://www.instagram.com/londonyorkexecutive/",
  },
  { day: "24", suffix: "th", month: "July", theme: "Hot Gent Summer" },
  { day: "23", suffix: "rd", month: "October", theme: "Black Tie Elegance" },
];

// The poster's look: a high-contrast serif for the dates, bold spaced capitals for the titles.
// Kept here (Latin letters only, SIL Open Font License) so a build doesn't fetch them.
const posterSerif = localFont({
  src: "./fonts/PlayfairDisplay-latin.woff2",
  weight: "400 500",
  variable: "--font-poster-serif",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
const posterSans = localFont({
  src: "./fonts/Montserrat-latin.woff2",
  weight: "700",
  variable: "--font-poster-sans",
  display: "swap",
});

// Staggered entrance: each block gets its delay in ms.
const delay = (ms) => ({ "--d": ms });

// Neon tubes: each letter buzzes on in turn, starting `startMs` after load.
function Neon({ text, startMs, stepMs, flicker }) {
  let at = startMs;
  return [...text].map((ch, i) => {
    if (ch === " ") return <span key={i}> </span>;
    const style = { "--n": at };
    at += stepMs;
    return (
      <span key={i} className={i === flicker ? styles.tubeFlicker : styles.tube} style={style}>
        {ch}
      </span>
    );
  });
}

export default async function ComingSoonPage({ searchParams }) {
  const showAdminAccess = (await searchParams)?.admin !== undefined;
  const config = await getComingSoonConfig();

  const disableAtMs = config?.disableAt ? new Date(config.disableAt).getTime() : null;
  const hasExpired = disableAtMs !== null && !Number.isNaN(disableAtMs) && Date.now() >= disableAtMs;
  const gateActive = (config?.enabled ?? true) && !hasExpired;

  if (!gateActive) {
    redirect("/");
  }

  return (
    <main className={`${styles.page} ${posterSerif.variable} ${posterSans.variable}`}>
      {/* Art deco doors: closed on arrival, then they swing open onto the room. */}
      <div className={styles.doors} aria-hidden="true">
        <div className={styles.spill} />
        <div className={styles.seam} />
        {[styles.doorLeft, styles.doorRight].map((side) => (
          <div key={side} className={`${styles.door} ${side}`}>
            <div className={styles.doorFront}>
              <i className={styles.doorHandle} />
              <i className={styles.doorShade} />
            </div>
            <div className={styles.doorEdge} />
            <div className={styles.doorBack} />
          </div>
        ))}
        <div className={styles.plaque}>Manchester Gents</div>
      </div>

      <header className={styles.reveal} style={delay(1000)}>
        <LogoTrigger />
      </header>

      <section className={styles.intro}>
        <h1 className={styles.neon} aria-label="Get ready for 2027">
          <span className={styles.neonSmall} aria-hidden="true">
            <Neon text="Get ready for" startMs={1150} stepMs={80} flicker={12} />
          </span>
          <span className={styles.neonBig} aria-hidden="true">
            <Neon text="2027" startMs={2150} stepMs={150} />
          </span>
        </h1>
        <p className={`${styles.lede} ${styles.reveal}`} style={delay(1900)}>
          The website is getting an upgrade, and there&apos;s an app on the
          way. RSVPs open when the new site launches.
        </p>
      </section>

      <section className={styles.dates} aria-labelledby="dates-title">
        <h2 id="dates-title" className={styles.srOnly}>
          2027 dates
        </h2>
        <ol className={styles.nights}>
          {NIGHTS.map((night, i) => (
            <li
              key={night.month}
              className={`${styles.night} ${styles.pop}`}
              style={delay(2100 + i * 120)}
            >
              <span className={styles.when}>
                <span className={styles.weekday}>Saturday</span>
                <span className={styles.day}>
                  {night.day}
                  <sup className={styles.suffix}>{night.suffix}</sup>
                </span>
                <span className={styles.month}>{night.month}</span>
              </span>
              {night.cohost ? (
                <span className={styles.note}>
                  Co-hosted by
                  <a
                    href={night.href}
                    className={styles.handle}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {night.cohost}
                  </a>
                </span>
              ) : (
                <span className={styles.note}>&lsquo;{night.theme}&rsquo;</span>
              )}
            </li>
          ))}
        </ol>
      </section>

      <div className={`${styles.actions} ${styles.reveal}`} style={delay(2700)}>
        <WhatsComingButton />
        <Link
          href="https://www.instagram.com/manchestergents/"
          className={styles.secondary}
          target="_blank"
          rel="noreferrer"
        >
          Follow @manchestergents for the launch
        </Link>
      </div>

      {showAdminAccess && (
        <div className={styles.adminPanel}>
          <p className={styles.adminLabel}>Admin access</p>
          <p className={styles.adminHelp}>
            Use the admin login to preview the full site and turn off the
            coming-soon gate.
          </p>
          <Link href="/login?admin=1" className={styles.adminLink}>
            Go to admin login
          </Link>
        </div>
      )}

      <WhatsComingSheet />
    </main>
  );
}
