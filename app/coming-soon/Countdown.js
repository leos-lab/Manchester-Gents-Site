"use client";

import { useEffect, useState } from "react";
import styles from "./page.module.css";

// Counts down to the first night of 2027: Saturday 20 February, 8pm (UK time = UTC in February).
const FIRST_NIGHT = Date.UTC(2027, 1, 20, 20, 0, 0);

function partsUntil(target, now) {
  const ms = Math.max(0, target - now);
  const s = Math.floor(ms / 1000);
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    mins: Math.floor((s % 3600) / 60),
    secs: s % 60,
  };
}

const pad = (n) => String(n).padStart(2, "0");

export default function Countdown() {
  const [now, setNow] = useState(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (now === null || now >= FIRST_NIGHT) {
    // Keep the space so nothing jumps when it appears.
    return <div className={styles.countdown} aria-hidden="true" />;
  }

  const { days, hours, mins, secs } = partsUntil(FIRST_NIGHT, now);
  const units = [
    { value: String(days), label: days === 1 ? "day" : "days" },
    { value: pad(hours), label: "hrs" },
    { value: pad(mins), label: "mins" },
    { value: pad(secs), label: "secs" },
  ];

  return (
    <div className={styles.countdown}>
      <p className={styles.srOnly}>
        {days} days until the first night, Saturday 20 February at 8pm.
      </p>
      <div className={styles.countUnits} aria-hidden="true">
        {units.map((unit) => (
          <span key={unit.label} className={styles.countUnit}>
            <span key={unit.value} className={styles.countValue}>
              {unit.value}
            </span>
            <span className={styles.countLabel}>{unit.label}</span>
          </span>
        ))}
      </div>
      <p className={styles.countCaption} aria-hidden="true">
        until &lsquo;Back to Business&rsquo;
      </p>
    </div>
  );
}
