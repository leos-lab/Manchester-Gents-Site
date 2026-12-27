// Client for the website's /api/v1 (see documentation/app-api.md).
import { API_URL } from '../config';
import { appStatsHeader } from './appStats';
import { filePart, uploadFile } from './filePart';
import { isEmailUnverified } from './emailCheck';
import { enterMaintenance, probeAfterServerError } from './maintenance';
import { newerToken } from './newToken.js';

export class ApiError extends Error {
  // `code`: the reply's machine-readable reason, if it has one.
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let authToken = null;
let signOuts = 0;
// Settles when every password change under way has its answer (or has taken too
// long); null when there's none.
let passwordChange = null;
const PASSWORD_WAIT_MS = 15_000;
let onUnauthorized = null;
let onEmailUnverified = null;

export function setAuthToken(token) {
  authToken = token;
  if (!token) signOuts += 1;
}

export const getAuthToken = () => authToken;

// X-MG-App: the phone's iOS or Android version and the app's, or "off"
// (src/lib/appStats.js). Only ever on requests to our own API.
function aboutApp() {
  const about = appStatsHeader();
  return about ? { 'X-MG-App': about } : {};
}

// Called when the server says the session is no longer valid (e.g. an admin
// logged everyone out), so the app can return to sign-in.
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

// Called when the server says the member hasn't confirmed their email (e.g.
// they changed it on the website), so the app can show "Check your email".
export function setEmailUnverifiedHandler(handler) {
  onEmailUnverified = handler;
}

export async function request(path, { method = 'GET', body, form, token = authToken, signal } = {}) {
  // X-MG-Client: lets the server tell the app from the website (sign-ups).
  const headers = { Accept: 'application/json', 'X-MG-Client': 'app', ...aboutApp() };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal
    });
  } catch {
    throw new ApiError(UNREACHABLE, 0);
  }
  // Every /api route answers JSON. An HTML page (the coming-soon or app-only
  // page, a captive wifi login) or a redirect means the reply isn't the API's,
  // so it's an error rather than an empty success.
  const isJson = /json/i.test(res.headers?.get?.('content-type') || '');
  const parsed = isJson ? await res.json().catch(() => null) : null;
  return answer({ ok: res.ok, status: res.status, redirected: res.redirected, parsed, token });
}

// A 401 signs the member out if it was for the session's own token. A password
// change ends that token on the server before its reply brings the new one, so
// while one is under way this waits for it and looks again. Nothing awaits this,
// so the change's own 401 can't wait for itself.
function sessionRefused(token) {
  if (passwordChange) passwordChange.then(() => sessionRefused(token));
  else if (token === authToken) onUnauthorized?.();
}

// { changed, token }: a fresh app token for this phone (the others are signed
// out). It's held as soon as it arrives (the newer one, if two changes answer out
// of order), unless the member has signed out since:
// then `signedOut` says so, with no token.
function changePassword(currentPassword, newPassword) {
  const before = signOuts;
  const change = request('/api/profile/password', { method: 'POST', body: { currentPassword, newPassword } }).then((reply) => {
    if (signOuts !== before) return { ...reply, token: null, signedOut: true };
    if (!reply.token) return reply;
    authToken = newerToken(authToken, reply.token);
    return { ...reply, token: authToken };
  });
  const answered = new Promise((resolve) => {
    const limit = setTimeout(resolve, PASSWORD_WAIT_MS);
    change
      .catch(() => {})
      .then(() => {
        clearTimeout(limit);
        resolve();
      });
  });
  // The sheet can be closed and the password changed again, so each wait takes
  // in the one before.
  const all = Promise.all([passwordChange, answered]).then(() => {
    if (passwordChange === all) passwordChange = null;
  });
  passwordChange = all;
  return change;
}

// A reply's JSON, or the error it means.
function answer({ ok, status, redirected = false, parsed, token }) {
  const json = parsed && typeof parsed === 'object' ? parsed : null;
  if (!ok) {
    // Only the session's own token signs the member out (not one being checked).
    if (status === 401 && token) sessionRefused(token);
    if (json?.maintenance) enterMaintenance(json.error);
    else if (status >= 500) probeAfterServerError();
    const error = new ApiError(json?.error || 'Something went wrong.', status, json?.code);
    if (isEmailUnverified(error) && token && token === authToken) onEmailUnverified?.();
    throw error;
  }
  if (status === 204) return {};
  if (redirected || !json) throw new ApiError(UNEXPECTED_REPLY, status);
  return json;
}

// One picture as a multipart form, saying how far it's got (fetch can't).
//   onProgress  (0 to 1) => void
//   signal      an AbortSignal: cancelled, it rejects with an AbortError
async function uploadPicture(path, asset, { onProgress, signal } = {}) {
  const token = authToken;
  const headers = { Accept: 'application/json', 'X-MG-Client': 'app', ...aboutApp() };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await uploadFile(`${API_URL}${path}`, asset, { headers, onProgress, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(UNREACHABLE, 0);
  }
  let parsed = null;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    // Not from the API: answer() says so.
  }
  return answer({ ok: res.status >= 200 && res.status < 300, status: res.status, parsed, token });
}

const UNREACHABLE = 'Can’t reach Manchester Gents. Check your connection.';

const UNEXPECTED_REPLY = 'Manchester Gents isn’t answering properly right now. Try again in a moment.';

const enc = encodeURIComponent;

export const api = {
  login: (identifier, password) => request('/api/v1/auth/login', { method: 'POST', body: { identifier, password }, token: null }),
  // `token`: check a token that isn't the session's yet (app/dev-sign-in.js).
  // A 1-hour token for the chat server; the sign-in token never leaves this API.
  chatToken: () => request('/api/v1/chat/token'),
  me: ({ token } = {}) => request('/api/v1/me', token ? { token } : undefined),
  updateMe: (changes) => request('/api/v1/me', { method: 'PATCH', body: changes }),
  deleteAccount: (password) => request('/api/v1/me', { method: 'DELETE', body: { password } }),
  changePassword,
  // Reporting a member, a gallery photo or a group chat to the team (chat
  // messages are reported through the chat server). 409 if already reported.
  //   kind: 'member' | 'photo' | 'room'
  //   picture: the address of the profile photo or group picture they saw
  // → { reported, hidden }: hidden when the picture has gone from everywhere.
  report: ({ kind, targetId, eventId, picture, reason }) =>
    request('/api/v1/reports', { method: 'POST', body: { kind, targetId, ...(eventId ? { eventId } : {}), ...(picture ? { picture } : {}), reason } }),

  events: (scope = 'upcoming') => request(`/api/v1/events?scope=${enc(scope)}`),
  event: (id) => request(`/api/v1/events/${enc(id)}`),
  rsvp: (id, specialRequests) => request(`/api/v1/events/${enc(id)}/rsvp`, { method: 'POST', body: { specialRequests: specialRequests || null } }),
  cancelRsvp: (id) => request(`/api/v1/events/${enc(id)}/rsvp`, { method: 'DELETE' }),
  // Night rooms' extras for the chat list: covers (with the venue fallback),
  // start time and venue. { nights: { [eventId]: { title, startTime, location, going, cover } } }
  chatNights: (eventIds) => request(`/api/v1/me/chat-nights?ids=${eventIds.map(enc).join(',')}`),
  gallery: (id, { assets = false } = {}) => request(`/api/v1/events/${enc(id)}/gallery${assets ? '?assets=1' : ''}`),

  member: (id) => request(`/api/v1/members/${enc(id)}`),
  // People to message or add to a group: only those who are on the app.
  searchMembers: (q) => request(`/api/v1/members?for=chat&q=${enc(q)}`),
  // The members wall: { members, filter, total, clubTotal, metCount, nextNight, nextCursor }.
  // filter: everyone | new | met | going (to the next night); q: 2+ letters.
  members: ({ filter = 'everyone', q = '', cursor = null, limit = 60 } = {}) => {
    const params = new URLSearchParams({ filter, limit: String(limit) });
    if (q) params.set('q', q);
    if (cursor) params.set('cursor', cursor);
    return request(`/api/v1/members?${params}`);
  },
  // Your evenings: { gentsMet: [{ member, nights }], gentsMetCount, nightsAttended, nightsAttendedCount }.
  evenings: () => request('/api/v1/me/evenings'),

  registerPushToken: (token, platform) => request('/api/v1/push-tokens', { method: 'POST', body: { token, platform } }),
  // Sent without the sign-in token, so it works after signing out (or once
  // the token has expired): the push token itself says which phone to forget.
  removePushToken: (token) => request('/api/v1/push-tokens', { method: 'DELETE', body: { token }, token: null }),

  // Avatar: get a direct-upload target, send the image to Pinstripe, then confirm.
  // What the "what's new" story shows that's theirs (app/whats-new.js):
  // { firstName, initial, night, met, photos }.
  whatsNew: () => request('/api/v1/me/whats-new'),
  avatarUploadTarget: () => request('/api/v1/me/avatar', { method: 'POST' }),
  setAvatar: (photoId) => request('/api/v1/me/avatar', { method: 'PUT', body: { photoId } }),
  removeAvatar: () => request('/api/v1/me/avatar', { method: 'DELETE' }),

  notifications: () => request('/api/v1/notifications'),
  markNotificationsRead: (ids) => request('/api/v1/notifications', { method: 'POST', body: ids ? { ids } : { all: true } }),

  // Guidelines, privacy policy, photography notice, welcome-screen covers.
  content: () => request('/api/v1/content', { token: null }),

  // Joining: the private reference photo is uploaded first (multipart), then
  // the account is created with the same fields as the website's form.
  uploadReferencePhoto: (asset) => {
    const form = new FormData();
    form.append('file', filePart(asset));
    form.append('variant', 'original');
    return request('/api/profile/photo', { method: 'POST', form });
  },
  // A photo for a chat message: returns { imageUrl } to send with it.
  uploadChatImage: (asset, options) => uploadPicture('/api/v1/chat/images', asset, options),
  // A group or community chat's picture (group admins / site admins).
  setChatPhoto: (roomId, asset) => {
    const form = new FormData();
    form.append('file', filePart(asset));
    return request(`/api/v1/chat/rooms/${enc(roomId)}/photo`, { method: 'POST', form });
  },
  removeChatPhoto: (roomId) => request(`/api/v1/chat/rooms/${enc(roomId)}/photo`, { method: 'DELETE' }),
  register: (details) => request('/api/register', { method: 'POST', body: details, token: null }),
  // The email check at sign-up. Resend: at most once a minute (429).
  resendConfirmation: () => request('/api/email/resend', { method: 'POST' }),
  // The link in the "Confirm your email" email (app/verify-email.js). Sent
  // without the sign-in token: the link may be for somebody else's address.
  verifyEmail: (token) => request('/api/email/verify', { method: 'POST', body: { token }, token: null }),
  changeEmail: (email, password) => request('/api/email/change', { method: 'POST', body: { email, password } }),
  // The "Reset your password" link: { valid }, then { identifier } to sign in with.
  checkResetLink: (token) => request(`/api/auth/reset-password?token=${enc(token)}`, { token: null }),
  resetPassword: (token, password) => request('/api/auth/reset-password', { method: 'POST', body: { token, password }, token: null }),
  // "Turn them off" at the foot of an email (`t`, the link's own token).
  unsubscribe: (t) => request(`/api/email/unsubscribe?t=${enc(t)}`, { method: 'POST', token: null }),
  forgotPassword: (identifier) => request('/api/auth/forgot-password', { method: 'POST', body: { identifier }, token: null }),

  // Admin: reads come from /api/v1/admin, changes go through the website's
  // existing admin routes (they accept the app token too).
  admin: {
    overview: () => request('/api/v1/admin/overview'),
    events: () => request('/api/v1/admin/events'),
    event: (id) => request(`/api/v1/admin/events/${enc(id)}`),
    createEvent: (fields) => request('/api/events', { method: 'POST', body: fields }),
    updateEvent: (id, fields) => request(`/api/events/${enc(id)}`, { method: 'PUT', body: fields }),
    deleteEvent: (id) => request(`/api/events/${enc(id)}`, { method: 'DELETE' }),
    setCover: (id, coverImageUrl, coverFocus = null) => request(`/api/events/${enc(id)}/cover`, { method: 'PATCH', body: { coverImageUrl, coverFocus } }),
    addGuests: (id, userIds) => request(`/api/admin/events/${enc(id)}/attendees`, { method: 'POST', body: { userIds } }),
    addGuestByHandle: (id, instagramHandle) => request(`/api/admin/events/${enc(id)}/attendees`, { method: 'POST', body: { instagramHandle } }),
    removeGuest: (id, userId) => request(`/api/admin/events/${enc(id)}/attendees/${enc(userId)}`, { method: 'DELETE' }),
    // status: 'CONFIRMED' (going) | 'WAITLISTED' | 'CANCELLED'
    setGuestStatus: (id, userId, status) => request(`/api/admin/events/${enc(id)}/attendees/${enc(userId)}`, { method: 'PATCH', body: { status } }),
    // The door list: { userId, checkedInAt } (null after undoing).
    door: (id, userId, arrived) => request(`/api/v1/admin/events/${enc(id)}/door`, { method: 'POST', body: { userId, arrived } }),
    // A new pass for a night's gallery, or its promo one: { gallery: { eventSlug, pass } }.
    galleryPass: (id, { assets = false } = {}) => request(`/api/v1/admin/events/${enc(id)}/gallery-pass${assets ? '?assets=1' : ''}`),
    // Photo curation: featured photos (in order), hiding a gallery photo, and
    // the share card's text (the image is /events/:slug/opengraph-image).
    setFeaturedPhotos: (id, photoIds) => request(`/api/admin/events/${enc(id)}/featured-photos`, { method: 'PUT', body: { photoIds } }),
    hidePhoto: (photoId) => request(`/api/admin/photos/${enc(photoId)}`, { method: 'DELETE' }),
    setShareCard: (id, fields) => request(`/api/events/${enc(id)}/og`, { method: 'PATCH', body: fields }),

    members: (q = '', { placeholders = false } = {}) => request(`/api/v1/admin/members?q=${enc(q)}${placeholders ? '&placeholders=1' : ''}`),
    member: (id) => request(`/api/v1/admin/members/${enc(id)}`),
    updateMember: (id, fields) => request(`/api/admin/members/${enc(id)}`, { method: 'PATCH', body: fields }),
    // role: 'ADMIN' | 'MEMBER'
    setRole: (id, role) => request(`/api/v1/admin/members/${enc(id)}`, { method: 'PATCH', body: { role } }),
    resetLink: (id) => request(`/api/admin/members/${enc(id)}/reset-link`, { method: 'POST' }),
    deleteMember: (id) => request(`/api/admin/members/${enc(id)}`, { method: 'DELETE' }),
    // Someone who'd said they're under 18: { ok, notice? }, notice being anything
    // the admin should know.
    unblockMember: (id) => request(`/api/admin/members/${enc(id)}/under-18`, { method: 'DELETE' }),
    unbanFromChat: (id) => request(`/api/admin/members/${enc(id)}/chat-ban`, { method: 'DELETE' }),
    addPlaceholders: (users) => request('/api/admin/placeholders', { method: 'POST', body: { users } }),

    reports: () => request('/api/v1/admin/reports'),
    betaRequests: () => request('/api/v1/admin/beta-requests'),
    actOnBetaRequest: (id, action) => request(`/api/v1/admin/beta-requests/${enc(id)}`, { method: 'POST', body: { action } }),
    actOnReport: (reportId, action) => request(`/api/admin/chat-reports/${enc(reportId)}`, { method: 'POST', body: { action } }),

    reminders: () => request('/api/v1/admin/reminders'),
    sendReminder: (eventId, userId) => request('/api/admin/rsvp-reminders/send', { method: 'POST', body: { eventId, userId } }),

    announcements: () => request('/api/v1/admin/announcements'),
    announce: (announcement) => request('/api/v1/admin/announcements', { method: 'POST', body: announcement }),
    photoReported: (id, reference) => request(`/api/admin/held-photos/${encodeURIComponent(id)}`, { method: 'POST', body: { action: 'reported', reference } }),
    // It was locked by mistake: who told us (`because`), what they said, and what
    // the admin was shown (`seen`). Replies with what happened (`said`).
    photoMistake: (id, { because, told, seen }) => request(`/api/admin/held-photos/${encodeURIComponent(id)}`, { method: 'POST', body: { action: 'mistake', because, told, seen } }),
    settings: () => request('/api/v1/admin/settings'),
    setComingSoon: (enabled, disableAt = null) => request('/api/admin/coming-soon', { method: 'POST', body: { enabled, disableAt } }),
    setPhotoNotice: (enabled) => request('/api/admin/photo-notice', { method: 'POST', body: { enabled } }),
    signEveryoneOut: () => request('/api/admin/sessions/invalidate', { method: 'POST' })
  }
};

// Private photos (reference photos) are served by the website only to the
// member and admins, so the image request carries the app token.
export function privateImage(path) {
  if (!path) return null;
  // An original is redirected to the photo server, which would get X-MG-App too
  // (the image loader drops only Authorization on the way).
  const about = /[?&]v=original\b/.test(path) ? {} : aboutApp();
  return { uri: `${API_URL}${path}`, headers: authToken ? { Authorization: `Bearer ${authToken}`, ...about } : undefined };
}

// An event's share image (public, 1200x630). `version` busts the image cache
// after the text changes.
export function shareImageUrl(slug, version = '') {
  return `${API_URL}/events/${enc(slug)}/opengraph-image${version ? `?v=${enc(version)}` : ''}`;
}

// Uploads a picked image straight to Pinstripe using the target from the API.
export async function uploadToPinstripe(target, { uri, mimeType = 'image/jpeg', fileName = 'avatar.jpg' }) {
  const form = new FormData();
  form.append('kind', target.kind);
  form.append(target.field || 'file', filePart({ uri, mimeType, fileName }));
  let res;
  try {
    res = await fetch(target.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${target.token}` },
      body: form
    });
  } catch (error) {
    console.warn('Pinstripe upload failed', target.url, error);
    throw new ApiError('The photo didn’t upload. Check your connection, then try again.', 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new ApiError(json.error || 'Upload failed.', res.status);
  return json.data;
}
