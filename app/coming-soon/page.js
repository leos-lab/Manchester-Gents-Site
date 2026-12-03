import Link from "next/link";
import { Montserrat, Playfair_Display } from "next/font/google";
import { redirect } from "next/navigation";
import { getComingSoonConfig } from "@/lib/comingSoonConfig";
import Countdown from "./Countdown";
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
const posterSerif = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-poster-serif",
  display: "swap",
});
const posterSans = Montserrat({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-poster-sans",
  display: "swap",
});

// Staggered entrance: each block gets its delay in ms.
const delay = (ms) => ({ "--d": ms });

export default async function ComingSoonPage({ searchParams }) {
  const showAdminAccess = searchParams?.admin !== undefined;
  const config = await getComingSoonConfig();

  const disableAtMs = config?.disableAt ? new Date(config.disableAt).getTime() : null;
  const hasExpired = disableAtMs !== null && !Number.isNaN(disableAtMs) && Date.now() >= disableAtMs;
  const gateActive = (config?.enabled ?? true) && !hasExpired;

  if (!gateActive) {
    redirect("/");
  }

  return (
    <main className={`${styles.page} ${posterSerif.variable} ${posterSans.variable}`}>
      <div className={styles.bokeh} aria-hidden="true">
        <i /><i /><i /><i /><i /><i /><i /><i /><i />
      </div>

      <header className={styles.reveal} style={delay(0)}>
        <LogoTrigger />
      </header>

      <section className={styles.intro}>
        <h1 className={`${styles.headline} ${styles.reveal}`} style={delay(150)} aria-label="Get ready for 2027">
          <span aria-hidden="true">
            Get ready for 202
            <span className={styles.roll}>
              <span>6</span>
              <span>7</span>
            </span>
          </span>
        </h1>
        <p className={`${styles.lede} ${styles.reveal}`} style={delay(1300)}>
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
              style={delay(1600 + i * 120)}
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
        <div className={styles.reveal} style={delay(2150)}>
          <Countdown />
        </div>
      </section>

      <div className={`${styles.actions} ${styles.reveal}`} style={delay(2300)}>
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
