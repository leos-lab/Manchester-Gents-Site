// What the private reference photo is for, wherever a member is asked for it
// (join, profile). The app says the same (mobile/).
export const REFERENCE_PHOTO_NOTE =
  'A clear photo that shows your face, or something that makes you easy to recognise. Only the team sees it. It helps us recognise you if there’s ever a problem with a photo, for example if you ask us to take one down.';

// The five promises an account keeps, from when people ticked each one as they
// joined. Now they agree to the short version (lib/guidelinesShort.js), which
// makes all five; copies of the app from before that still show these.
export const termsChecklist = [
  {
    key: 'termsConsentCulture',
    title: 'Respect and consent',
    description:
      'I’ll treat every member with respect, take no for an answer, and keep the chats and galleries free of sexual or explicit content.'
  },
  {
    key: 'termsSafeSpace',
    title: 'Safe space',
    description:
      'I will contribute to a welcoming community. Discrimination, harassment, kink shaming, or hurtful criticism is not tolerated and results in removal.'
  },
  {
    key: 'termsNoHate',
    title: 'Zero tolerance for hate',
    description:
      'I agree that racism, homophobia, transphobia, or any form of hate is unacceptable. Anyone expressing hate will be asked to leave the night.'
  },
  {
    key: 'termsPrivacy',
    title: 'Respect for privacy',
    description:
      'I won’t share photos or videos of other members without asking them first, and I’ll take one down if I’m asked.'
  },
  {
    key: 'termsGuidelines',
    title: 'The full guidelines',
    description: 'I agree to the community guidelines in full, and I’ll follow them.'
  }
];

export const photographyNotice = {
  title: 'Photography notice',
  paragraphs: [
    'Photography and video may take place at Manchester Gents events to capture the atmosphere of the night.',
    'Content may be used by Manchester Gents on social media, our website, and in promotional material for future events.',
    'By attending, you acknowledge that event photography and filming may take place.',
    'If you’d prefer not to be featured in a close-up or posed photograph, please let a member of the Manchester Gents team or our photographer know, and we’ll do our best to accommodate you. Ask us to take down any photo of you and we will.',
    'If you’re taking photos or videos of other members, please check with them before uploading to the shared photo album or posting on social media.'
  ],
  contact: {
    instagramHandle: 'manchestergents',
    email: 'hello@manchestergents.com'
  }
};

export const photoConsentQuestions = [
  {
    key: 'generalPhotoConsent',
    label: 'Do you consent to have photos/videos taken of you throughout the night?',
    helper: 'General Consent'
  },
  {
    key: 'groupFaceConsent',
    label: 'Would you like your face included in a group photo?',
    helper: 'Group Face Consent'
  },
  {
    key: 'otherFaceConsent',
    label: 'Would you like your face included in other pictures?',
    helper: 'Other Face Consent'
  },
  {
    key: 'taggingConsent',
    label: 'Would you like to be tagged on posts/stories?',
    helper: 'Tagging Consent'
  }
];


// The privacy policy, shown on /privacy (with its headings, lists and the
// retention table) and in the app (as plain paragraphs, from `paragraphs`).
// Words in [square brackets] are for Leo to fill in before launch; they stay
// visible until then.
//
// The apps' part of the counting is described only once it's on: `apps` is
// appCountingOn() (lib/analytics/settings.js), asked on each request.
//
// Each section's `body` is a list of blocks: a string is a paragraph,
// { list: [{ lead, text } | string] } a bulleted list, and
// { table: { columns: [a, b], rows: [[a, b], …] } } a two-column table.
export const PRIVACY_EMAIL = 'privacy@manchestergents.com';

// The date each wording is released: set to the real day when it ships.
const UPDATED = '29 December 2026'; // website counting
const UPDATED_APPS = '29 December 2026'; // app counting too

const sectionsFor = (apps) => [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: [
      'Manchester Gents is a social club for people aged 18 and over who like to dress up. People of all genders are welcome.',
      'The club is a community group, not a company. Its website and app are owned and run by PinstripeHQ Ltd (registered in England and Wales, company number 17553242, registered office 12 Costhorpe Villas, Worksop, S81 9QS). PinstripeHQ Ltd decides how your information is used, so it’s the “controller” under UK data protection law. In this policy, “we” means PinstripeHQ Ltd and the organisers who run the club’s nights with it.',
      `Questions or requests: ${PRIVACY_EMAIL}. We’ll reply within one month.`
    ]
  },
  {
    id: 'what-we-keep',
    title: 'What we keep and why',
    body: [
      {
        list: [
          {
            lead: 'Your account',
            text: 'name, the name you’d like shown, email, password (encrypted), Instagram username or how to reach you, and phone number if you add it. We need these to run your membership (our contract with you).'
          },
          {
            lead: 'Your reference photo',
            text: 'a clear photo that shows your face, or something that makes you easy to recognise. Only the team sees it. It helps us recognise you if there’s ever a problem with a photo, for example if you ask us to take one down. We keep it to keep nights safe (our legitimate interests).'
          },
          { lead: 'Your profile', text: 'your public photo and bio, shown to other members.' },
          {
            lead: 'Nights',
            text: 'your places at nights, waiting-list places, door check-ins and the note you leave when you say you’re coming. Please don’t put health details in notes. If you mention dietary needs, we use them only for that night; ask us and we’ll delete them.'
          },
          {
            lead: 'Chats',
            text: 'messages, photos and locations you send in event chats, the community chat, groups and direct messages.'
          },
          {
            lead: 'Reports, blocks and complaints',
            text: 'who reported or blocked whom, and why, and what you tell us in a complaint, so we can keep the community safe and answer you (legitimate interests, and our legal duties under the Online Safety Act). Reports are also emailed to the club’s inbox.'
          },
          {
            lead: 'Emails and notifications',
            text: 'we email you about your account and the nights you’re going to (contract). We only email you news and reminders about other nights if you say yes to them (your consent), and you can stop them in your profile or with the link in every one. Push notifications only arrive if you allow them on your phone.'
          },
          { lead: 'Your age', text: 'you confirm you’re 18 or over when you join.' },
          {
            lead: 'Payments on the website',
            text: 'if you make monthly payments there, or start to, we keep your references at Stripe (which takes the payments), the monthly amount, whether it’s still running, the dates, and whether you show your badge. We give Stripe your email address and your member reference. We need these to take your payments (our contract with you), and keep records of them because tax law requires it.'
          },
          {
            lead: 'How you sign in',
            text: apps
              ? 'whether you use the iPhone app, the Android app or the website, when you signed in, when you last used it and when you signed out. In the app we also keep your iOS or Android version and the app’s version. We don’t keep which phone or computer it was. It helps us see how the club uses them and decide what to improve (our legitimate interests). You can stop the app sending these versions in your profile.'
              : 'when you signed in to the website, when you last used it and when you signed out. We don’t keep which phone or computer it was. It helps us see how the club uses the site and decide what to improve (our legitimate interests).'
          },
          {
            lead: 'Visits to the website',
            text: 'we count visits: the page, the site or link that brought you, your country, region and nearest town (a rough guess from your internet connection), and whether you’re on a phone, tablet or computer. To count people rather than pages, we turn your internet address and browser type into a code that changes every day, and we don’t keep either of them. We don’t save your name or account with any of it (our legitimate interests). You can turn it off on the privacy page of our website. If you join on our website, we count that too, with only the day and what brought you.'
          },
          ...(apps
            ? [
                {
                  lead: 'App updates',
                  text: 'the app tells our update server which version of the app you have, with a random number for that copy of the app, so we can see that updates arrive. We keep whether it’s on an iPhone or Android, which updates it has had and which failed, when we first saw it on each version, and when we last saw it. We don’t save your name or account with any of it (our legitimate interests). You can turn it off in your profile in the app, and we then delete what we’ve kept the next time the app checks for updates.'
                }
              ]
            : [])
        ]
      }
    ]
  },
  {
    id: 'who-can-see-it',
    title: 'Who can see it',
    body: [
      'Other members see your shown name, profile photo, bio, Instagram username, the nights you’re going to, and what you post in chats you share with them. Organisers (admins) also see your contact details, reference photo and the notes left with places at nights, and run the door list.',
      'If you make monthly payments on the website, other members see a badge by your name in the members list and on your profile there, and your name and photo in a list of thanks, unless you turn the badge off. We never show them how much you pay. The people who look after the club’s payments can see what you’ve paid, and organisers are told if a refund to you doesn’t go through.',
      'Direct messages are private: organisers don’t read them, unless a member reports a message, in which case the team sees that message to deal with the report.',
      'Members can see when you’ve read their messages, unless you turn read receipts off in your profile.',
      'Only the people who run the website and app at PinstripeHQ see how you sign in and the visit numbers.'
    ]
  },
  {
    id: 'photos',
    title: 'Photos at our nights',
    body: [
      'Our photographer takes photos and video at nights. We put them in the members-only gallery and may use some on our website, social media and promotion for future nights (legitimate interests).',
      'If you’d rather not be in close-ups or promotional photos, tell the team or our photographer on the night. If you ask us to take down a photo of you, we will.',
      'Members can also add photos to a night’s gallery. Please ask people before sharing photos of them.'
    ]
  },
  {
    id: 'location',
    title: 'Location',
    body: [
      'The app only uses your location when you choose “Share my location” in a direct message. It’s sent as a message to that member and kept with the chat. We never track your location in the background.'
    ]
  },
  {
    id: 'who-helps',
    title: 'Who helps us run things',
    body: [
      'We don’t sell your information or use it for advertising, and we don’t use anyone else’s analytics or tracking tools. We keep a few simple counts of our own, described above. These services handle data for us, only to run the club, apart from Stripe’s own uses set out below:',
      {
        list: [
          'Cloudflare (website hosting, network and photo storage; photos are stored in the EU, with public ones copied for a short time to its servers around the world so they load quickly; the rest is USA and global)',
          'Vercel (website hosting until December 2026; USA)',
          'Hetzner (the server our database, chat and photo service run on; Germany)',
          'our own server in the UK (backup copies)',
          'Expo, Apple and Google (delivering push notifications, which can include a message preview; USA)',
          'Amazon Web Services (email delivery; UK)',
          'MXroute (our email inboxes, and email delivery when Amazon’s isn’t working; Finland)',
          'Google (Gmail, the club’s inbox: emails you send to any of our addresses, and our own alerts about reports; USA and other countries)',
          'Stripe (card payments made on the website; it holds the card details, we never see them; it also uses payment information under its own privacy policy, to prevent fraud, meet its legal duties, and improve and develop its products and services; Ireland, USA and other countries where it works)'
        ]
      },
      'The UK recognises the EU’s data protection as equal to its own. Where data goes further, we rely on the UK–US data bridge or the UK International Data Transfer Addendum in the provider’s terms. We share information with the police or other authorities only when the law requires it, or to protect someone’s safety.'
    ]
  },
  {
    id: 'how-long',
    title: 'How long we keep it',
    body: [
      {
        table: {
          columns: ['What', 'How long'],
          rows: [
            [
              'Your account, profile and reference photo',
              'Until you delete your account'
            ],
            ['Notes left with places at nights, and door walk-in names', 'With the night’s guest list. Ask us and we’ll delete them.'],
            [
              'Chat messages',
              'While the chat exists. Messages you delete are hidden from everyone straight away; ask us and we’ll erase them for good.'
            ],
            [
              'Reports',
              'As long as we need them to keep members safe. If you leave, we take your name off reports you made, except on our record of a reported photo. Ask us about a report you made.'
            ],
            [
              'Reported photos',
              'Hidden while we look into it. If we don’t put it back, we keep a hidden copy for as long as we need it to keep members safe, even if the member who added it leaves'
            ],
            [
              'Photos locked because they may show someone under 18',
              'At least one year after we report them, because the law requires it. That includes the sender’s name and email, and their messages, photos and locations from the two weeks before. The National Crime Agency’s reference number: five years'
            ],
            [
              'Emails and complaints you send us',
              'Two years after we last heard from you, or longer if we still need it to keep someone safe or deal with a legal claim'
            ],
            ['Event photos', 'Kept as the club’s archive; removed on request'],
            ['Records of payments made on the website', 'Six years, for tax. Card details are never stored by us.'],
            ['How you sign in', 'Until you delete your account, or 12 months after you last used it'],
            ['Visits to the website', '13 months'],
            ...(apps ? [['App versions and updates', '12 months after that copy of the app was last used, or sooner if you turn it off']] : []),
            [
              'Backups',
              'Up to 60 days, then overwritten. Photos added before 22 December 2026 may also be in an older backup, which we keep. You can ask us to delete yours from it.'
            ]
          ]
        }
      },
      'When you delete your account we delete your profile, contact details, reference and profile photos, places at nights and push registrations straight away. Some things stay:',
      {
        list: [
          'messages you’ve sent stay in their chats, without your name',
          'reports you’ve made stay, without your name, except on our record of a reported photo',
          'photos you added to a night’s gallery stay in the club’s archive, unless you ask us to remove them',
          'a photo of yours that was reported may be kept, with your name, while we look into it or because the law requires it',
          'emails you’ve sent us stay in our inbox for as long as the table above says',
          'backups are overwritten within 60 days, except an older one that may have photos added before 22 December 2026. You can ask us to delete yours from it.'
        ]
      },
      'If you’ve made payments on the website, any monthly payment ends first, and records of your payments stay at Stripe for six years, with your email address. If you only opened the payment window and never paid, your record at Stripe is deleted with your account.'
    ]
  },
  {
    id: 'your-rights',
    title: 'Your rights',
    body: [
      'You can ask for a copy of your information, ask us to correct it, delete it, restrict it or object to how we use it (for example, to remove a photo of you), and ask for it in a portable format.',
      'You can delete your account any time in the app (Profile, then Delete your account) or at manchestergents.com/delete-account.',
      'Ask us if you’d rather we didn’t keep how you sign in.',
      `If you’re unhappy with how we’ve used your information, email ${PRIVACY_EMAIL} and say it’s a complaint. We’ll tell you we have it within 30 days, look into it without delay, keep you up to date and tell you the result. You can also complain to the Information Commissioner’s Office (ico.org.uk, 0303 123 1113).`
    ]
  },
  {
    id: 'cookies',
    title: 'Cookies',
    body: [
      'The website uses only the cookies it needs to keep you signed in and secure. The one addition is the payment window on the website: it’s Stripe’s, and opening it sets Stripe’s own cookies, to take the payment and prevent fraud. We use no analytics or advertising cookies, so there’s nothing to accept.',
      'We count visits ourselves, without cookies. A few of your choices, such as not counting your visits, are saved on your own device.'
    ]
  },
  {
    id: 'changes',
    title: 'Changes',
    body: ['If we change this policy in a way that matters, we’ll tell members by email or in the app.']
  }
];

// One section's blocks as plain paragraphs (for the app).
function plainParagraphs(section) {
  const out = [section.title];
  for (const block of section.body) {
    if (typeof block === 'string') out.push(block);
    else if (block.list) {
      for (const item of block.list) out.push(typeof item === 'string' ? item : `${item.lead}: ${item.text}`);
    } else if (block.table) {
      for (const [what, howLong] of block.table.rows) out.push(`${what}: ${howLong}`);
    }
  }
  return out;
}

export function privacyPolicyFor({ apps }) {
  const sections = sectionsFor(apps);
  const updated = apps ? UPDATED_APPS : UPDATED;
  return {
    title: 'Privacy policy',
    updated,
    sections,
    // Older app builds show these: every section as plain text, headings included.
    paragraphs: [...sections.flatMap(plainParagraphs), `Last updated ${updated}.`]
  };
}
