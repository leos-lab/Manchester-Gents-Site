import { v1 } from '@/lib/apiV1';
import { whatsNewStory } from '@/lib/whatsNew';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// What the app's "what's new" story shows that's this member's own (lib/whatsNew.js):
//   GET /api/v1/me/whats-new →
//   { firstName, initial, night: { sentence, sub } | null, met: [{ initial, avatarUrl }], photos: [url] }
// It's shown while `me.whatsNewSeenAt` is null; PATCH /api/v1/me { whatsNewSeen: true } ends it.
export const GET = v1(({ user }) => whatsNewStory(user.id), { emailCheck: true });
