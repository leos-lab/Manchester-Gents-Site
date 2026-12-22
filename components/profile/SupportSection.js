import SupporterPanel from '@/components/support/SupporterPanel';
import Button from '@/components/ui/Button';
import Section from '@/components/ui/Section';

// Supporting the club, on your profile: a supporter's own panel, or one line
// and the way to the page. The profile leaves it out while supporting is off.
//   support           getSupport()'s answer, or null
//   name, avatarUrl   as other members see them
export default function SupportSection({ support, name, avatarUrl }) {
  return (
    <Section id="supporting" title="Supporting the club" intro={support ? null : 'It’s optional, and nothing changes if you’d rather not.'}>
      {support ? (
        <SupporterPanel support={support} name={name} avatarUrl={avatarUrl} inSection />
      ) : (
        <Button href="/support-the-club" variant="line" size="sm">
          Support the club
        </Button>
      )}
    </Section>
  );
}
