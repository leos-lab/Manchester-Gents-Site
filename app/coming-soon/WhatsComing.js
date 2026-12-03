"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

// "See what's coming" opens a sheet about the new site and the app.
// Still hidden for the curious: tap the logo five times, or type "gents".
const SHEET_ID = "whats-coming";
const TAPS_NEEDED = 5;
const TAP_WINDOW_MS = 2500;
const SECRET_WORD = "gents";

// Gold sparks that burst out when the sheet opens: an angle and a distance each.
const SPARKS = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * 360 + (i % 2 ? 8 : -6);
  const distance = 110 + ((i * 37) % 90);
  return {
    "--a": `${angle}deg`,
    "--r": `${distance}px`,
    "--s": `${4 + (i % 3) * 2}px`,
    "--t": `${(i % 4) * 40}ms`,
  };
});

function openSheet() {
  const dialog = document.getElementById(SHEET_ID);
  if (dialog && !dialog.open) dialog.showModal();
}

export function WhatsComingButton() {
  return (
    <button type="button" className={styles.cta} onClick={openSheet}>
      <span className={styles.ctaPhone} aria-hidden="true" />
      See what&apos;s coming
    </button>
  );
}

export function LogoTrigger() {
  const taps = useRef([]);
  const [nudge, setNudge] = useState(0);

  const onTap = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < TAP_WINDOW_MS), now];
    setNudge((n) => n + 1);
    if (taps.current.length >= TAPS_NEEDED) {
      taps.current = [];
      openSheet();
    }
  };

  return (
    <button type="button" className={styles.mark} onClick={onTap} aria-label="Manchester Gents">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={nudge}
        src="/images/Horizontal%20Logo.svg"
        alt=""
        width={340}
        height={39}
        className={nudge ? styles.markNudge : undefined}
      />
    </button>
  );
}

export function WhatsComingSheet() {
  const dialogRef = useRef(null);
  const typed = useRef("");

  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.length !== 1) return;
      typed.current = (typed.current + event.key.toLowerCase()).slice(-SECRET_WORD.length);
      if (typed.current === SECRET_WORD) {
        typed.current = "";
        openSheet();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      id={SHEET_ID}
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby="sheet-title"
      onClick={(event) => {
        if (event.target === dialogRef.current) close();
      }}
    >
      <div className={styles.burst} aria-hidden="true">
        {SPARKS.map((spark, i) => (
          <i key={i} style={spark} />
        ))}
      </div>
      <div className={styles.sheetInner}>
        <div className={styles.phone} aria-hidden="true">
          <div className={styles.phoneScreen}>
            <div className={styles.phoneIsland} />
            <p className={styles.phoneApp}>MCR Gents</p>
            <div className={styles.phoneCover}>
              <p className={styles.phoneWhen}>Saturday 20th February</p>
              <p className={styles.phoneTitle}>Back to Business</p>
              <span className={styles.phoneButton}>
                <span className={styles.phoneButtonIn}>Count me in</span>
                <span className={styles.phoneButtonGoing}>You&apos;re going ✓</span>
                <span className={styles.phoneTap} />
              </span>
            </div>
            <div className={styles.phoneRow}>
              <span className={styles.phoneFaces}>
                <i /><i /><i /><i className={styles.phoneFaceNew} />
              </span>
              <span className={styles.phoneCount}>
                <span>38</span>
                <span>39</span>
              </span>
              <span>gents going</span>
            </div>
            <div className={styles.phoneChat}>
              <span>Who&apos;s in for a drink before?</span>
              <span className={styles.phoneChatMine}>Always.</span>
            </div>
            <div className={styles.phoneTabs}>
              <i /><i /><i /><i />
            </div>
          </div>
        </div>

        <div className={styles.sheetCopy}>
          <h2 id="sheet-title" className={`${styles.sheetTitle} ${styles.sheetIn}`} style={{ "--d": 150 }}>
            What&apos;s coming in 2027
          </h2>

          <div className={`${styles.plan} ${styles.sheetIn}`} style={{ "--d": 300 }}>
            <h3 className={styles.planTitle}>A new website</h3>
            <p>
              RSVP to every night in one place, see who else is going, and
              find the photos from each night.
            </p>
          </div>

          <div className={`${styles.plan} ${styles.sheetIn}`} style={{ "--d": 450 }}>
            <h3 className={styles.planTitle}>The MCR Gents app</h3>
            <p>
              For iPhone and Android. RSVP in one tap, chat with the gents
              going on the night, and see the photos the morning after.
            </p>
          </div>

          <p className={`${styles.sheetNote} ${styles.sheetIn}`} style={{ "--d": 600 }}>
            We&apos;ll announce both on Instagram. Your existing account comes
            with you.
          </p>

          <button
            type="button"
            className={`${styles.sheetClose} ${styles.sheetIn}`}
            style={{ "--d": 700 }}
            onClick={close}
          >
            Got it
          </button>
        </div>
      </div>
    </dialog>
  );
}
