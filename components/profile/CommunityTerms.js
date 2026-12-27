import Button from '@/components/ui/Button';
import Section from '@/components/ui/Section';
import TextLink from '@/components/ui/TextLink';
import styles from './profile.module.css';

const longDate = (value) =>
  value ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(new Date(value)) : null;

// Agreed: the date (and the first one, if that was another day), and a link to
// read them again. If not, a button to the short version, where they agree at the
// end and come back.
//   user.termsAgreed   to the guidelines as they are now (lib/guidelinesVersion.js)
export default function CommunityTerms({ user }) {
  const firstOn = longDate(user.termsSignedAt);
  const signedOn = longDate(user.guidelinesAgreedAt) || firstOn;

  if (!user.termsAgreed) {
    return (
      <Section
        id="community-terms"
        title="Community guidelines"
        intro={`${firstOn ? `We’ve updated these since you agreed to them on ${firstOn}. ` : ''}They help every gent feel safe and welcome, so you’ll need to agree to them to use the website.`}
      >
        <div className={styles.buttons}>
          <Button size="sm" href="/guidelines/short?next=/profile%23community-terms">
            See the short version
          </Button>
        </div>
      </Section>
    );
  }

  return (
    <Section id="community-terms" title="Community guidelines" intro="They help every gent feel safe and welcome. Everyone agrees to them.">
      <p className={styles.agreed}>
        <span>{signedOn ? `You agreed to them on ${signedOn}${firstOn && firstOn !== signedOn ? `, and first on ${firstOn}` : ''}.` : 'You’ve agreed to them.'}</span>
        <TextLink tone="gold" href="/guidelines/short">
          Read them again
        </TextLink>
      </p>
    </Section>
  );
}
