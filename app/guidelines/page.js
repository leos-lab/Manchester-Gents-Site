import LongformPage, { LongformActions, LongformBlocks, LongformSection } from '@/components/longform/LongformPage';
import { recentNightCover } from '@/components/longform/recentCover';
import { guidelinesSections } from '@/lib/guidelinesContent';
import { agreedToGuidelines } from '@/lib/guidelinesVersion';
import prisma from '@/lib/prisma';
import { safeNext } from '@/lib/safeNext';
import { getConfirmedSession } from '@/lib/session';
import AgreeButton from './AgreeButton';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Community guidelines | Manchester Gents'
};

const longDate = (value) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(value);

// The full community guidelines, for everyone. A member who hasn't agreed to
// them as they are now can agree at the end, which is the only place on the
// website that asks: the story, their profile and booking a night all lead here
// with ?next=, and they go straight back.
export default async function GuidelinesPage(props) {
  const [cover, session, searchParams] = await Promise.all([recentNightCover(), getConfirmedSession(), props?.searchParams]);
  const member = session?.user?.id
    ? await prisma.user
        .findUnique({ where: { id: session.user.id }, select: { termsAgreed: true, termsSignedAt: true, guidelinesVersion: true, guidelinesAgreedAt: true } })
        .catch(() => null)
    : null;
  const asks = Boolean(member) && !agreedToGuidelines(member);
  let said = null;
  if (asks) said = `${member.termsSignedAt ? `We’ve updated these since you agreed to them on ${longDate(member.termsSignedAt)}. ` : ''}Please read them, then agree at the end.`;
  else if (member?.guidelinesAgreedAt) said = `You agreed to these on ${longDate(member.guidelinesAgreedAt)}.`;

  return (
    <LongformPage
      title="Community guidelines"
      cover={cover}
      lede="How we look after each other, at the nights and in the chats. Every member agrees to these when they join."
      updated={said}
      sections={guidelinesSections}
      also={[
        { href: '/privacy', label: 'Privacy' },
        { href: '/photo-notice', label: 'Photography notice' }
      ]}
    >
      {guidelinesSections.map((section) => (
        <LongformSection key={section.id} id={section.id} title={section.title}>
          <LongformBlocks blocks={section.body} />
        </LongformSection>
      ))}
      {asks ? (
        <LongformActions>
          <AgreeButton next={safeNext(searchParams?.next, '/guidelines')} />
        </LongformActions>
      ) : null}
    </LongformPage>
  );
}
