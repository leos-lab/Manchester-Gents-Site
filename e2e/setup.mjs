// One-off setup for the end-to-end tests, run against the dev (or UAT)
// database from DATABASE_URL in .env. Creates or refreshes:
//   - two beta-approved test members (A and B) from the e2e env file
//   - one published test event far in the future (slug E2E_EVENT_SLUG)
// Re-running only resets their passwords and RSVPs. Refuses to touch a
// database whose name doesn't end in _dev or _uat.
//
//   node e2e/setup.mjs
import bcrypt from 'bcryptjs';
import { loadSettings } from './lib.mjs';
import { createPrismaClient } from '../lib/prisma.js';

const s = loadSettings();
if (!s.ready) throw new Error(`Test members not set: fill E2E_A_* and E2E_B_* in ${s.file}`);

const prisma = createPrismaClient();
const [{ db }] = await prisma.$queryRaw`select current_database()::text as db`;
if (!/_(dev|uat)$/.test(db)) throw new Error(`Refusing to set up e2e data in database "${db}".`);

const now = new Date();
async function member(m, firstName, role = 'MEMBER') {
  const passwordHash = await bcrypt.hash(m.password, 12);
  const data = {
    passwordHash,
    firstName,
    lastName: 'E2E',
    shareFirstName: true,
    instagramHandle: m.handle,
    betaApprovedAt: now,
    emailVerifiedAt: now,
    // On the app (lib/onApp.js), so the tests can message them.
    whatsNewSeenAt: now,
    // Or the website and app would ask before anything else.
    ageConfirmedAt: now,
    under18At: null,
    welcomeEmailSentAt: now,
    termsAgreed: true,
    termsConsentCulture: true,
    termsSafeSpace: true,
    termsNoHate: true,
    termsPrivacy: true,
    termsGuidelines: true,
    termsSignedAt: now,
    photoNoticeAgreedAt: now,
    avatarPromptDoneAt: now,
    bio: 'Automated test account. Please ignore.',
    isTest: true,
    role
  };
  return prisma.user.upsert({
    where: { email: m.email },
    update: { ...data, chatBannedAt: null },
    create: { email: m.email, ...data }
  });
}

const a = await member(s.a, 'Alfie');
const b = await member(s.b, 'Bertie');
// Optional admin test member, for the admin e2e tests (dev and UAT only).
const admin = s.adminReady ? await member(s.admin, 'Archie', 'ADMIN') : null;

const event = await prisma.event.upsert({
  where: { slug: s.eventSlug },
  update: { published: true, chatEnabled: true, chatLockedAt: null, isTest: true },
  create: {
    slug: s.eventSlug,
    title: 'E2E test event (ignore)',
    subtitle: 'Used by automated tests',
    description: 'This event is used by automated tests on dev and UAT. It is not real.',
    location: 'Nowhere',
    startTime: new Date('2030-01-01T19:00:00Z'),
    published: true,
    chatEnabled: true,
    isTest: true
  }
});

// Start every run from "nobody has RSVPed", and no blocks between A and B.
await prisma.eventSignup.deleteMany({ where: { eventId: event.id, userId: { in: [a.id, b.id] } } });
await prisma.userBlock.deleteMany({
  where: { OR: [{ blockerId: a.id, blockedId: b.id }, { blockerId: b.id, blockedId: a.id }] }
});

console.log(`e2e setup done on ${db}: members ${a.id}, ${b.id}${admin ? `, admin ${admin.id}` : ''}; event ${event.id} (${event.slug})`);
await prisma.$disconnect();
