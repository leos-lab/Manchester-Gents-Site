// Visits to the website, and where a new website member came from. A visit has
// its day but no time, and nothing of a member: see visitorCode.js for how
// people are counted. The IP address and User-Agent are never saved or logged.
// What's needed from a request is read before the reply; the rest happens after.
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getToken } from 'next-auth/jwt';
import prisma from '@/lib/prisma';
import { clientIp } from '@/lib/rateLimit';
import { requestHost } from '@/lib/stage';
import { afterReply } from './afterReply';
import { cleanTag, cutText, dayDate, deviceFrom, isBot, pagePattern, referrerSite, ukDay } from './clean';
import { runDaily } from './daily';
import { dayOrigin } from './origin';
import { countingOn, MOST_VISITS_A_DAY } from './settings';
import { visitorCode } from './visitorCode';

// Global Privacy Control. The switch on the privacy page stays in the browser.
const optedOut = (request) => request.headers.get('sec-gpc') === '1';
const whoIs = (request) => ({ ip: clientIp(request), userAgent: request.headers.get('user-agent') });

// From the sign-in cookie alone, as the middleware reads it: no database.
async function isAdmin(request) {
  if (!process.env.NEXTAUTH_SECRET) return false;
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET }).catch(() => null);
  return token?.role === 'ADMIN';
}

function cloudflare() {
  try {
    return getCloudflareContext().cf;
  } catch {
    return undefined; // not on Cloudflare
  }
}

const placeName = (value) => (typeof value === 'string' && cutText(value.trim(), 60).trim()) || null;

// Cloudflare's estimate from the connection: nothing more exact than the town.
function placeFrom(request) {
  const cf = cloudflare();
  return {
    country: cf?.country || request.headers.get('cf-ipcountry') || null,
    region: placeName(cf?.region),
    city: placeName(cf?.city)
  };
}

let fullDay = null; // the day this instance has found to be full

// About MOST_VISITS_A_DAY: requests at the same moment can each see room for one.
async function hasRoom(day) {
  if (fullDay === day) return false;
  if ((await prisma.pageVisit.count({ where: { day: dayDate(day) } })) < MOST_VISITS_A_DAY) return true;
  fullDay = day;
  console.warn('Analytics: no more visits are kept today');
  return false;
}

// `body` is whatever was sent: { page, referrer?, utm? }, or anything at all.
export async function saveVisit(request, body) {
  const who = whoIs(request);
  if (optedOut(request) || isBot(who.userAgent) || (await isAdmin(request))) return;
  const page = pagePattern(body?.page);
  if (!page) return;
  if (countingOn()) {
    const day = ukDay();
    const visit = {
      day: dayDate(day),
      page,
      referrer: typeof body.referrer === 'string' ? referrerSite(body.referrer, requestHost(request.headers)) : null,
      source: cleanTag(body.utm?.source),
      medium: cleanTag(body.utm?.medium),
      campaign: cleanTag(body.utm?.campaign),
      content: cleanTag(body.utm?.content),
      ...placeFrom(request),
      device: deviceFrom(who.userAgent)
    };
    afterReply(async () => {
      if (await hasRoom(day)) await prisma.pageVisit.create({ data: { ...visit, visitor: await visitorCode({ ...who, day }) } });
    });
  }
  // Even with counting off: it also deletes what's too old to keep.
  afterReply(() => runDaily());
}

// What brought today's visitor, if anything did: the same pick as the sums make.
async function cameFrom(who, day) {
  const rows = await prisma.pageVisit.findMany({
    where: { day: dayDate(day), visitor: await visitorCode({ ...who, day }) },
    select: { source: true, referrer: true, medium: true, campaign: true }
  });
  return dayOrigin(rows).visit;
}

// "Joined": the day, and what brought that day's visitor. No visitor code is
// kept. With Global Privacy Control it's still a join, but only its date.
export async function saveWebJoin(request) {
  try {
    if (!countingOn()) return;
    const who = optedOut(request) ? null : whoIs(request);
    const day = ukDay();
    afterReply(async () => {
      const from = who && (await cameFrom(who, day));
      await prisma.webJoin.create({
        data: {
          day: dayDate(day),
          referrer: from?.referrer ?? null,
          source: from?.source ?? null,
          medium: from?.medium ?? null,
          campaign: from?.campaign ?? null
        }
      });
    });
  } catch (error) {
    console.error('Analytics: noting a join failed', error?.code || error?.name);
  }
}
