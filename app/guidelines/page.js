import LongformPage, { LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Community guidelines | Manchester Gents'
};

// The community guidelines every member agrees to when they join
// (lib/consentContent.js termsChecklist, the same in the app), in plain words.
const SECTIONS = [
  {
    id: 'short-version',
    title: 'The short version',
    text: 'Be kind, ask before you assume, and make sure every gent leaves feeling welcome. If something doesn’t feel right, tell whoever is hosting or on the door, or message us, and we’ll deal with it.'
  },
  {
    id: 'consent',
    title: 'Respect and consent',
    text: 'Treat every member with respect and take no for an answer. Keep the chats and galleries free of sexual or explicit content. If you’re not sure, ask. If the answer isn’t a clear yes, it’s a no.'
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
    title: 'Respect for privacy',
    text: 'Don’t share photos or video of other members without asking them first, and take one down if you’re asked. Photos taken by our photographers are covered by the photography notice. Ask us to take down any photo of you and we will.'
  },
  {
    id: 'chats',
    title: 'In the chats',
    text: 'The same rules apply in every chat, profile and photo. No sexual or explicit content, no harassment, no hate. If something crosses a line, choose Report on the message, profile or photo. The team gets an alert straight away and reviews every report within 24 hours. We remove anything that breaks these rules, and anyone who breaks them can lose chat access or their membership. You can also block a member at any time.'
  },
  // Google Play asks social apps for this on a public page (documentation/STORE-RECORDS.md 3.3).
  {
    id: 'protecting-children',
    title: 'Protecting children',
    text: 'Manchester Gents is for adults aged 18 and over. We don’t allow child sexual abuse or exploitation of any kind, in the app, on the website or at our nights. If we find it, we remove it, close the account and report it to the police and the authorities. To report a concern, use Report in the app or email hello@manchestergents.com.'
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
