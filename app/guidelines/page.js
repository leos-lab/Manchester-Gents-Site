import LongformPage, { LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Community guidelines | Manchester Gents'
};

// The five community terms every member agrees to when they join
// (lib/consentContent.js termsChecklist, the same in the app), in plain words.
const SECTIONS = [
  {
    id: 'short-version',
    title: 'The short version',
    text: 'Be kind, ask before you assume, and make sure every gent leaves feeling welcome. If something doesn’t feel right, tell whoever is hosting or on the door, or message us, and we’ll deal with it.'
  },
  {
    id: 'consent',
    title: 'Consent comes first',
    text: 'Full consent is needed before acting on shared interests. That includes anything intimate and any explicit messages or photos. If you’re not sure, ask. If the answer isn’t a clear yes, it’s a no.'
  },
  {
    id: 'welcoming',
    title: 'A welcoming room',
    text: 'Discrimination, harassment, kink shaming and hurtful criticism aren’t part of a Manchester Gents night. Anyone who behaves that way will be asked to leave, and may lose their membership.'
  },
  {
    id: 'no-hate',
    title: 'No room for hate',
    text: 'Racism, homophobia, transphobia and every other kind of hate are unacceptable, in person and in the chats. Anyone expressing hate will be asked to leave.'
  },
  {
    id: 'photos',
    title: 'Photos of other people',
    text: 'Don’t share photos or video of other members without asking them first, and if someone asks you not to post one, don’t. Photos taken by our photographers are covered by the photography notice.'
  },
  {
    id: 'chats',
    title: 'In the chats',
    text: 'The same rules apply in every chat and message. If someone crosses a line, report the message from the chat and an organiser will look at it.'
  }
];

export default async function GuidelinesPage() {
  const cover = await recentNightCover();
  return (
    <LongformPage
      title="Community guidelines"
      cover={cover}
      lede="How we look after each other, at the nights and in the chats. Every member agrees to these when they join."
      sections={SECTIONS}
      also={[
        { href: '/privacy', label: 'Privacy' },
        { href: '/photo-notice', label: 'Photography notice' }
      ]}
    >
      {SECTIONS.map((section) => (
        <LongformSection key={section.id} id={section.id} title={section.title}>
          <p>{section.text}</p>
        </LongformSection>
      ))}
    </LongformPage>
  );
}
