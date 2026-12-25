import Button from '@/components/ui/Button';
import Section from '@/components/ui/Section';
import TextLink from '@/components/ui/TextLink';
import { termsChecklist } from '@/lib/consentContent';
import { GUIDELINES_NEWS } from '@/lib/guidelinesVersion';
import styles from './profile.module.css';

const longDate = (value) =>
  value ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date(value)) : null;

// Agreed: the date (and the first one, if that was another day), and a link to
// read them again. If not, a button to the full guidelines, where they agree at
// the end and come back.
//   user.termsAgreed   to the guidelines as they are now (lib/guidelinesVersion.js)
export default function CommunityTerms({ user }) {
  const firstOn = longDate(user.termsSignedAt);
  const signedOn = longDate(user.guidelinesAgreedAt) || firstOn;

  if (!user.termsAgreed) {
    return (
      <Section
        id="community-terms"
        title="Community guidelines"
        intro={`${firstOn ? `We’ve updated these since you agreed to them on ${firstOn}. ${GUIDELINES_NEWS}` : 'They keep every night relaxed and respectful.'} Please read them, and agree at the end, before you next say you’re coming to a night.`}
      >
        <div className={styles.buttons}>
          <Button size="sm" href="/guidelines?next=/profile%23community-terms">
            Read and agree
          </Button>
        </div>
      </Section>
    );
  }

  const names = termsChecklist.map((term) => term.title.toLowerCase());
  // No count: sign-up shows one more tick (18 or over), so a number would disagree.
  const intro = `What every member agrees to: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
  return (
    <Section id="community-terms" title="Community guidelines" intro={intro}>
      <p className={styles.agreed}>
        <span>{signedOn ? `You agreed to them on ${signedOn}${firstOn && firstOn !== signedOn ? `, and first on ${firstOn}` : ''}.` : 'You’ve agreed to them.'}</span>
        <TextLink tone="gold" href="/guidelines">
          Read them again
        </TextLink>
      </p>
    </Section>
  );
}
