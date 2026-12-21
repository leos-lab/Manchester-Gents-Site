import { getDisplayName } from './displayName';
import { isFallbackHandle } from './instagramHandle';

// What other members may see. Never includes email, phone, consents or the
// private reference photo (profilePhotoUrl).
export const PUBLIC_MEMBER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  preferredName: true,
  shareFirstName: true,
  name: true,
  instagramHandle: true,
  avatarUrl: true,
  bio: true,
  role: true,
  createdAt: true
};

export function toPublicMember(user, extra = {}) {
  // noinsta_… stands in for members without Instagram: not a handle to show.
  const raw = user.instagramHandle?.replace(/^@/, '') || null;
  const handle = raw && !isFallbackHandle(raw) ? raw : null;
  return {
    id: user.id,
    name: getDisplayName(user),
    avatarUrl: user.avatarUrl || null,
    bio: user.bio || null,
    isAdmin: user.role === 'ADMIN',
    memberSince: user.createdAt,
    instagram: handle ? { handle, url: `https://instagram.com/${encodeURIComponent(handle)}` } : null,
    ...extra
  };
}

export function eventsAttendedWhere(userId) {
  return { userId, status: 'CONFIRMED', event: { startTime: { lt: new Date() } } };
}
