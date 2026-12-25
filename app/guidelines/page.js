import LongformPage, { LongformBlocks, LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Community guidelines | Manchester Gents'
};

// The community guidelines every member agrees to when they join
// (lib/consentContent.js termsChecklist, the same in the app), in plain words.
// The app has only that short list, and opens this page for the rest. These are
// promises the team has to keep: check with the club before changing one.
//   body  blocks for LongformBlocks
const SECTIONS = [
  {
    id: 'short-version',
    title: 'The short version',
    body: ['Be kind, ask before you assume, and make sure every gent leaves feeling welcome. If something doesn’t feel right, tell whoever is hosting or on the door, or message us, and we’ll deal with it.']
  },
  {
    id: 'consent',
    title: 'Respect and consent',
    body: ['Treat every member with respect and take no for an answer. Keep the chats and galleries free of sexual or explicit content. If you’re not sure, ask. If the answer isn’t a clear yes, it’s a no.']
  },
  {
    id: 'welcoming',
    title: 'A welcoming room',
    body: ['Discrimination, harassment, kink shaming and hurtful criticism aren’t part of a Manchester Gents night. Anyone who behaves that way will be asked to leave, and may lose their membership.']
  },
  {
    id: 'no-hate',
    title: 'No room for hate',
    body: ['Racism, homophobia, transphobia and every other kind of hate are unacceptable, in person and in the chats. Anyone expressing hate will be asked to leave.']
  },
  {
    id: 'photos',
    title: 'Respect for privacy',
    body: ['Don’t share photos or video of other members without asking them first, and take one down if you’re asked. Photos taken by our photographers are covered by the photography notice. Ask us to take down any photo of you and we will.']
  },
  {
    id: 'chats',
    title: 'In the chats',
    body: ['The same rules apply in every chat, profile and photo. No sexual or explicit content, no harassment, no hate. If something crosses a line, choose Report on the message, profile or photo. The team gets an alert straight away. We aim to look at every report within 24 hours, and always within 48. We remove anything that breaks these rules, and anyone who breaks them can lose chat access or their membership. You can also block a member at any time.']
  },
  // Google Play asks social apps for this on a public page (documentation/STORE-RECORDS.md
  // 3.3), and both stores link to it: the id stays as it is.
  {
    id: 'protecting-children',
    title: 'Protecting children',
    body: [
      'Manchester Gents is for adults aged 18 and over. We don’t allow child sexual abuse or exploitation of any kind, in the app, on the website or at our nights.',
      'If you see something that worries you, choose Report and then “Someone may be under 18”, or email hello@manchestergents.com. Please don’t save, share or screenshot it. If a child is in danger now, call 999.',
      'We hide a reported photo straight away while we look into it, and we take down any photo or message that breaks these rules. If something may show child sexual abuse, we take it out of members’ sight, stop the person who posted it from posting in the chats, and report it to the National Crime Agency, as the law requires. We can also close their account. We keep it, and the details we need, as evidence for as long as the law says.'
    ]
  },
  {
    id: 'illegal-content',
    title: 'Illegal content',
    body: [
      {
        list: [
          {
            lead: 'Terrorism',
            text: 'don’t post anything that supports or encourages terrorism, or a banned terrorist group. We take it down as soon as we know about it, and close the account of anyone posting for a banned group.'
          },
          { lead: 'Child sexual abuse', text: 'see “Protecting children” above. We act on these reports first.' },
          {
            lead: 'Other illegal content',
            text: 'this includes threats, stalking, harassment, hate crimes, sexual photos shared without consent, fraud, selling drugs or weapons, and encouraging suicide or self-harm. We aim to look at every report within 24 hours, and always within 48. We take down anything illegal as soon as we’ve decided that it is.'
          }
        ]
      },
      'We don’t use software to scan messages or photos for illegal content. We rely on people telling us, so please report anything that worries you.'
    ]
  },
  {
    id: 'outside-the-club',
    title: 'How you treat people outside the club',
    body: [
      'These rules cover how you treat other members anywhere, not just here. If someone tells us you’ve harassed, threatened or hurt somebody, we’ll look into it, even if it happened outside the club. We may stop you using the chats, close your account or turn you away from nights. We’ll usually ask for your side first, unless that could put someone at risk.'
    ]
  },
  {
    id: 'private-photos',
    title: 'If someone shares a private photo of you',
    body: [
      'If a nude or sexual photo or video of you has been shared here without your OK, or someone is threatening to share one, tell us. You don’t need to be a member, and someone can do it for you.',
      'Email hello@manchestergents.com with “urgent” in the subject. Please don’t send us the photo. Tell us:',
      {
        list: [
          'that it’s a nude or sexual image shared without consent',
          'whether it’s of you, or you’re acting for the person in it',
          'where it is: which night, chat or profile, who posted it and roughly when',
          'that you’re reporting in good faith, and what you’ve said is true as far as you know',
          'how we can reach you.'
        ]
      },
      'Members can use Report beside it too, and we treat that just as urgently.',
      'We’ll take it down as soon as we can, and always within 48 hours of your report, along with any copies we find. If we think it isn’t this kind of image, or that you’re not the person in it or acting for them, we’ll tell you why. If you complain about how we handled it, we deal with that first.'
    ]
  },
  {
    id: 'complaints',
    title: 'Complaints and appeals',
    body: [
      'You can complain to us if:',
      {
        list: [
          'you’ve seen something you think is illegal or breaks these guidelines',
          'we removed something you posted, and you think we were wrong',
          'we warned you, stopped you using the chats or closed your account, and you think we were wrong',
          'you think we’re not keeping people safe online, or not respecting free speech or privacy, as the law asks us to.'
        ]
      },
      'To report a message, photo, profile or group, use Report beside it. For anything else, email hello@manchestergents.com and tell us what happened and what you’d like us to do.',
      'We aim to look at every report within 24 hours, and always within 48. We’ll reply to a complaint or appeal within a week to say we have it, and aim to give you a decision within 14 days. If it’s going to take longer, we’ll tell you why and when to expect it. Someone who wasn’t part of the first decision will look at an appeal, if we can. If we got it wrong, we’ll put things back as they were as far as we can. Tell us if you’d rather not get replies.',
      'We don’t tell the person you’ve reported who reported them.'
    ]
  },
  {
    id: 'our-own-rules',
    title: 'If we don’t follow our own rules',
    body: [
      'We only remove things, stop someone using the chats or close an account when these guidelines are broken, or the law requires it. If we do any of those in a way that goes against these guidelines, you have the right to bring a claim against us for breach of contract.'
    ]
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
          <LongformBlocks blocks={section.body} />
        </LongformSection>
      ))}
    </LongformPage>
  );
}
