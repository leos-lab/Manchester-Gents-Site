'use client';

import { useState } from 'react';

import AgreeToGuidelines from '@/components/AgreeToGuidelines';
import Section from '@/components/ui/Section';
import { termsChecklist } from '@/lib/consentContent';
import { GUIDELINES_NEWS } from '@/lib/guidelinesVersion';
import styles from './profile.module.css';
import TextLink from '@/components/ui/TextLink';

function formatDate(value) {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date(value));
  } catch {
    return null;
  }
}

// Agreed: the date (and the first one, if that was another day), and a link to
// read them again. Agreed to earlier ones: what's new, and a button. Never
// agreed: each term in full, ticked one by one, then agreed together.
//   user.termsAgreed   to the guidelines as they are now (lib/guidelinesVersion.js)
export default function CommunityTerms({ user }) {
  const allFive = termsChecklist.every((term) => user[term.key]);
  const agreed = Boolean(user.termsAgreed) && allFive;
  const [ticked, setTicked] = useState(() => Object.fromEntries(termsChecklist.map((term) => [term.key, Boolean(user[term.key])])));
  const firstOn = formatDate(user.termsSignedAt);
  const signedOn = formatDate(user.guidelinesAgreedAt) || firstOn;
  const allTicked = termsChecklist.every((term) => ticked[term.key]);
  const names = termsChecklist.map((term) => term.title.toLowerCase());
  // No count: sign-up shows one more tick (18 or over), so a number would disagree.
  const intro = `What every member agrees to: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;

  if (agreed) {
    return (
      <Section id="community-terms" title="Community guidelines" intro={intro}>
        <p className={styles.agreed}>
          <span>
            {signedOn ? `You agreed to them on ${signedOn}${firstOn && firstOn !== signedOn ? `, and first on ${firstOn}` : ''}.` : 'You’ve agreed to them.'}
          </span>
          <TextLink tone="gold" href="/guidelines">
            Read them again
          </TextLink>
        </p>
      </Section>
    );
  }

  if (allFive && firstOn) {
    return (
      <Section id="community-terms" title="Community guidelines" intro={`We’ve updated these since you agreed to them on ${firstOn}. ${GUIDELINES_NEWS}`}>
        <p className={styles.agreed}>
          <TextLink tone="gold" href="/guidelines">
            Read the full community guidelines
          </TextLink>
        </p>
        <div className={styles.buttons}>
          <AgreeToGuidelines />
        </div>
      </Section>
    );
  }

  return (
    <Section
      id="community-terms"
      title="Community guidelines"
      intro="Please read and tick each of these to keep saying you’re coming to nights. They keep every night relaxed and respectful."
    >
      <p className={styles.agreed}>
        <TextLink tone="gold" href="/guidelines">
          Read the full community guidelines
        </TextLink>
      </p>
      <ul className={styles.terms}>
        {termsChecklist.map((term) => (
          <li key={term.key}>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={ticked[term.key]}
                onChange={() => setTicked((current) => ({ ...current, [term.key]: !current[term.key] }))}
              />
              <span>
                <b className={styles.termTitle}>{term.title}</b>
                <span className={styles.termText}>{term.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className={styles.buttons}>
        <AgreeToGuidelines disabled={!allTicked}>Agree to the terms</AgreeToGuidelines>
      </div>
    </Section>
  );
}
