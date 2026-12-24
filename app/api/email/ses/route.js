import prisma from '@/lib/prisma';
import { secretMatches } from '@/lib/linkPreview';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const isAmazonLink = (link) => {
  const url = URL.canParse(link) ? new URL(link) : null;
  return url?.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(url.host);
};

// Amazon tells us here when someone marks a news email as spam (SES, through an
// SNS topic). Their news stops; all else they get from us stays. Amazon itself
// won't send to them again either.
//   POST /api/email/ses?k=<SES_EVENTS_SECRET>
// The most a stranger with the address could do is turn someone's news off.
export async function POST(request) {
  const secret = process.env.SES_EVENTS_SECRET;
  if (!secret) return reply({ error: 'Not set up.' }, 503);
  if (!secretMatches(`Bearer ${new URL(request.url).searchParams.get('k') || ''}`, secret)) return reply({ error: 'Not allowed.' }, 401);

  const notice = parsed(await request.text());

  // Sent once, when the topic is told this address: opening its link says yes.
  if (notice?.Type === 'SubscriptionConfirmation') {
    if (!isAmazonLink(notice.SubscribeURL)) return reply({ error: 'Not Amazon’s link.' }, 400);
    const res = await fetch(notice.SubscribeURL);
    return res.ok ? reply({ ok: true }) : reply({ error: 'Amazon didn’t accept it.' }, 502);
  }

  const event = parsed(notice?.Message);
  if (!event) return reply({ error: 'Not a notice we know.' }, 400);
  if (event.eventType !== 'Complaint') return reply({ ok: true });

  const addresses = (event.complaint?.complainedRecipients || []).map((each) => each?.emailAddress).filter(Boolean);
  const { count } = await prisma.user.updateMany({ where: { email: { in: addresses, mode: 'insensitive' } }, data: { emailNews: false } });
  console.log(`News marked as spam: turned off for ${count}.`);
  return reply({ ok: true });
}
