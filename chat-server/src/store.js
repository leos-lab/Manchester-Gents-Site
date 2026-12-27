// All database access for the chat server. Uses the same Postgres database
// (and Prisma-created tables) as the Manchester Gents site.
import { randomBytes } from 'node:crypto';
import { firstLink, previewImagePath } from './links.js';
import { MAX_CANDIDATES, foldName, shapeMentions } from './mentions.js';
import { REPORTED_AFTER, REPORTED_BEFORE, SEXUAL, UNDER_18 } from './reports.js';
import { SEARCH_PAGE, likePatterns } from './search.js';

// All a report says but its first reason (Postgres's own kind of pattern).
const WHAT_ELSE = '\\. Reported (?:before|after) that: (.*)';

export const PAGE_SIZE = 50;
// How many messages come either side of the one a member jumps to.
export const AROUND_SIDE = 25;
export const COMMUNITY_ROOM_ID = 'community';
// Event chats go read-only 48 hours after the event ends (an event with no end
// time is treated as lasting 6 hours).
export const EVENT_CHAT_OPEN_AFTER_MS = 48 * 3600 * 1000;
const DEFAULT_EVENT_MS = 6 * 3600 * 1000;

export function eventChatClosesAt(startTime, endTime) {
  if (!startTime) return null;
  const end = endTime ? new Date(endTime).getTime() : new Date(startTime).getTime() + DEFAULT_EVENT_MS;
  return new Date(end + EVENT_CHAT_OPEN_AFTER_MS);
}

export function newId() {
  return 'c' + Date.now().toString(36) + randomBytes(8).toString('hex');
}

export function directKey(a, b) {
  return [a, b].sort().join(':');
}

const SENDER_COLUMNS = `
  u."id" AS "senderId", u."firstName", u."lastName", u."preferredName",
  u."shareFirstName", u."name", u."instagramHandle", u."avatarUrl", u."role" AS "senderRole"`;

export function displayName(u) {
  if (!u) return '';
  const preferred = u.preferredName?.trim();
  const first = u.firstName?.trim();
  const last = u.lastName?.trim();
  if (u.shareFirstName === false) return preferred || first || u.instagramHandle || '';
  if (preferred) return preferred;
  if (first && last) return `${first} ${last}`;
  if (first) return first;
  return u.name?.trim() || u.instagramHandle || '';
}

function shapePerson(row, prefix = '') {
  const get = (k) => row[prefix + k];
  if (!get('Id')) return null;
  return {
    id: get('Id'),
    name: displayName({
      preferredName: get('PreferredName'),
      firstName: get('FirstName'),
      lastName: get('LastName'),
      shareFirstName: get('ShareFirstName'),
      name: get('Name'),
      instagramHandle: get('InstagramHandle')
    }),
    handle: get('InstagramHandle'),
    photoUrl: get('AvatarUrl')
  };
}

// The message a reply quotes, joined in as "rt" (message) and "ru" (its sender).
const REPLY_COLUMNS = `
  rt."id" AS "rtId", rt."kind" AS "rtKind", rt."body" AS "rtBody", rt."imageUrl" AS "rtImageUrl", rt."deletedAt" AS "rtDeletedAt",
  ru."id" AS "rtSenderId", ru."firstName" AS "rtSenderFirstName", ru."lastName" AS "rtSenderLastName", ru."preferredName" AS "rtSenderPreferredName",
  ru."shareFirstName" AS "rtSenderShareFirstName", ru."name" AS "rtSenderName", ru."instagramHandle" AS "rtSenderInstagramHandle"`;
const REPLY_JOIN = `
  LEFT JOIN "ChatMessage" rt ON rt."id" = m."replyToId" AND rt."roomId" = m."roomId"
  LEFT JOIN "User" ru ON ru."id" = rt."userId"`;

// The message's link preview, joined in as "lp". The row can go (the website
// deletes old or gone previews; linkPreviewId is then set null).
const PREVIEW_COLUMNS = `
  lp."id" AS "lpId", lp."url" AS "lpUrl", lp."kind" AS "lpKind", lp."title" AS "lpTitle", lp."description" AS "lpDescription",
  lp."siteName" AS "lpSiteName", lp."imageUrl" AS "lpImageUrl"`;
const PREVIEW_JOIN = `
  LEFT JOIN "LinkPreview" lp ON lp."id" = m."linkPreviewId"`;

// The card under a message, as every viewer sees it. The picture's own URL
// stays on the server: clients load it through the website (imagePath).
function shapePreview(row) {
  if (!row.lpId) return null;
  return {
    id: row.lpId,
    url: row.lpUrl,
    kind: row.lpKind,
    title: row.lpTitle,
    description: row.lpDescription ?? null,
    siteName: row.lpSiteName ?? null,
    imagePath: previewImagePath(row.lpId, row.lpImageUrl)
  };
}

const QUOTE_LENGTH = 200;
const segmenter = new Intl.Segmenter();

// First 200 characters as people see them (whole emoji, no cut ZWJ sequences).
function firstGraphemes(text, max = QUOTE_LENGTH) {
  if (!text) return null;
  const out = [];
  for (const { segment } of segmenter.segment(text)) {
    if (out.length === max) break;
    out.push(segment);
  }
  return out.join('');
}

// What a reply quotes, before the viewer's blocks are applied (the hub does
// that per viewer; see ChatHub.decorate).
function shapeReplyTo(row) {
  if (!row.replyToId || !row.rtId) return null;
  const deleted = Boolean(row.rtDeletedAt);
  return {
    id: row.rtId,
    kind: row.rtKind,
    sender: row.rtSenderId ? { id: row.rtSenderId, name: shapePerson(row, 'rtSender').name } : null,
    text: deleted || row.rtKind === 'LOCATION' ? null : firstGraphemes(row.rtBody),
    imageUrl: deleted ? null : row.rtImageUrl || null,
    deleted,
    blocked: false
  };
}

export function shapeMessage(row) {
  const deleted = Boolean(row.deletedAt);
  return {
    id: row.id,
    roomId: row.roomId,
    kind: row.kind,
    body: deleted ? null : row.body,
    imageUrl: deleted ? null : row.imageUrl,
    location: !deleted && row.kind === 'LOCATION' ? { latitude: row.latitude, longitude: row.longitude, name: row.placeName || null } : null,
    replyToId: row.replyToId,
    replyTo: shapeReplyTo(row),
    // None once the sender removed it, or the message was deleted.
    preview: deleted || row.previewRemoved ? null : shapePreview(row),
    clientId: row.clientId,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    // Who it @mentions: [{ userId, offset, length }] over body.
    mentions: deleted ? [] : shapeMentions(row.mentions),
    deleted,
    sender: row.senderId
      ? {
          id: row.senderId,
          name: displayName(row),
          handle: row.instagramHandle,
          photoUrl: row.avatarUrl,
          isAdmin: row.senderRole === 'ADMIN'
        }
      : null
  };
}

// A message's reactions as one viewer sees them.
export function emptyReactions() {
  return { counts: [], total: 0, mine: null };
}

// rows: one message's reactions, oldest first. Counts are by most used, ties
// going to the emoji reacted first.
export function summariseReactions(rows, viewerId) {
  const counts = new Map();
  for (const r of rows) counts.set(r.emoji, (counts.get(r.emoji) || 0) + 1);
  return {
    counts: [...counts].map(([emoji, count]) => ({ emoji, count })).sort((a, b) => b.count - a.count),
    total: rows.length,
    mine: rows.find((r) => r.userId === viewerId)?.emoji ?? null
  };
}

// Prisma stores DateTime in "timestamp" columns as UTC wall time. now() would
// be the database session's local time there, so the chat server writes this.
const NOW = `(now() AT TIME ZONE 'UTC')`;

// Member u hasn't told us they're under 18. Someone who has is blocked while an
// admin checks (the website's lib/under18.js), and until then other members don't
// see them listed anywhere: who's in a chat, mentions, reactions and read
// receipts. What they've already said stays. Read through to_jsonb, as the server
// can start before the website's migration has added the column.
const NOT_BLOCKED = `(COALESCE(to_jsonb(u)->'under18At', 'null'::jsonb) = 'null'::jsonb)`;
const NOT_BLOCKED_ID = (id) => `EXISTS (SELECT 1 FROM "User" u WHERE u."id" = ${id} AND ${NOT_BLOCKED})`;

// Reactions a viewer may see: none from people they've blocked ($2, the hub's
// copy of their blocks), from people who've blocked them ($3), or from anyone
// who's blocked from the club.
const VISIBLE_REACTION = `NOT (r."userId" = ANY($2::text[])) AND ${NOT_BLOCKED_ID('r."userId"')}
  AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = r."userId" AND b."blockedId" = $3)`;

// Read receipts. A member's read counts only while they have receipts on,
// and only from the club-wide launch time (the parameter `from`, an ISO
// string) or when they last switched receipts on, whichever is later. With
// no launch time set, nothing counts. u is the reader; readAt their read.
function countedRead(from, readAt = 'm."lastReadAt"') {
  const launch = `COALESCE(${from}::timestamptz AT TIME ZONE 'UTC', 'infinity'::timestamp)`;
  return `(u."readReceipts" AND ${readAt} >= GREATEST(${launch}, COALESCE(u."readReceiptsOnAt", ${launch})))`;
}

// Is member u one of the people receipts are about in chat r? A DM's or
// group's members, every member for the community chat, and for an event
// chat the night's attendees (everyone going, as the member list and pushes
// count them): site admins who can read an event chat but aren't going are
// left out, as readers and as "not yet". So is anyone who's blocked.
const IN_RECEIPTS = `(${NOT_BLOCKED} AND CASE r."kind"
    WHEN 'EVENT' THEN EXISTS (
      SELECT 1 FROM "EventSignup" s WHERE s."eventId" = r."eventId" AND s."userId" = u."id" AND s."status" = 'CONFIRMED')
    WHEN 'COMMUNITY' THEN NOT u."isPlaceholder"
    ELSE EXISTS (SELECT 1 FROM "ChatRoomMember" cm WHERE cm."roomId" = r."id" AND cm."userId" = u."id")
  END)`;

// Has member u confirmed their email? Until they have, chat is closed to them:
// no token from the website, no connection here (hub.auth) and no pushes.
// Read through to_jsonb, as the server can start before the website's
// migration has added the column (then everyone counts as confirmed).
const EMAIL_CONFIRMED = `(COALESCE(to_jsonb(u)->'emailVerifiedAt', 'true'::jsonb) <> 'null'::jsonb)`;

// Is member u on the app yet? They've finished or skipped the welcome story, in
// the app or on the website, or read a chat. Until then nobody can start a DM
// with them or add them to a group, and the community chat doesn't list or
// mention them; a night's chat still does. Nobody who's blocked counts as on it.
// It never closes anything to the member themselves. The same rule as the
// website's lib/onApp.js. Read through to_jsonb as above.
const ON_APP = `(NOT u."isPlaceholder" AND ${NOT_BLOCKED} AND (COALESCE(to_jsonb(u)->'whatsNewSeenAt', 'true'::jsonb) <> 'null'::jsonb
    OR EXISTS (SELECT 1 FROM "ChatRoomMember" seen WHERE seen."userId" = u."id" AND seen."lastReadAt" IS NOT NULL)))`;

// Can member u read chat r (e: its event, if it's an event chat)? The same
// answer as getAccess gives, for many members at once. Not for DMs. Leaves
// out members who haven't confirmed their email or are blocked, and from the
// community chat those who aren't on the app yet (so they can't be mentioned
// there).
const CAN_READ = `(NOT u."isPlaceholder" AND ${NOT_BLOCKED} AND ${EMAIL_CONFIRMED} AND CASE r."kind"
    WHEN 'EVENT' THEN u."role" = 'ADMIN' OR (e."chatEnabled" AND EXISTS (
      SELECT 1 FROM "EventSignup" s WHERE s."eventId" = r."eventId" AND s."userId" = u."id" AND s."status" = 'CONFIRMED'))
    WHEN 'COMMUNITY' THEN ${ON_APP}
    ELSE EXISTS (SELECT 1 FROM "ChatRoomMember" cm WHERE cm."roomId" = r."id" AND cm."userId" = u."id")
  END)`;

// Nobody blocked, either way, between member u and the member in $n.
const NOT_BLOCKED_WITH = (n) => `NOT EXISTS (SELECT 1 FROM "UserBlock" b
    WHERE (b."blockerId" = u."id" AND b."blockedId" = ${n}) OR (b."blockerId" = ${n} AND b."blockedId" = u."id"))`;

// When this member ("me") could first see chat r: since they joined the group
// or DM ("cm"), said they're coming to the night ("s"), or became a member.
// A site admin who isn't going to a night: since they became a member.
const VISIBLE_FROM = `CASE r."kind" WHEN 'COMMUNITY' THEN me."createdAt"
    WHEN 'EVENT' THEN COALESCE(s."createdAt", me."createdAt") ELSE cm."createdAt" END`;

// Not from anyone in $n, the people the viewer has blocked.
const NOT_FROM = (n) => `(m."userId" IS NULL OR NOT (m."userId" = ANY(${n}::text[])))`;

// Members without Instagram have a stand-in handle that's never shown (the
// website's lib/instagramHandle.js).
const shownHandle = (handle) => {
  const bare = handle?.replace(/^@/, '') || null;
  return bare && !bare.startsWith('noinsta_') ? bare : null;
};

const PERSON_COLUMNS = `u."id", u."firstName", u."lastName", u."preferredName", u."shareFirstName", u."name", u."instagramHandle", u."avatarUrl"`;

// displayName, shownHandle and foldName (mentions.js) in SQL, to find who a
// member is typing without loading everyone. test/mentions.test.js checks
// they agree.
const TRIMMED = (column) => `NULLIF(btrim(${column}, E' \\t\\r\\n'), '')`;
const SHOWN_NAME = `COALESCE(${TRIMMED('u."preferredName"')}, CASE WHEN u."shareFirstName" IS FALSE
    THEN COALESCE(${TRIMMED('u."firstName"')}, u."instagramHandle")
    ELSE COALESCE(${TRIMMED('u."firstName"')} || ' ' || ${TRIMMED('u."lastName"')}, ${TRIMMED('u."firstName"')}, ${TRIMMED('u."name"')}, u."instagramHandle")
  END)`;
const SHOWN_HANDLE = `NULLIF(regexp_replace(regexp_replace(u."instagramHandle", '^@', ''), '^noinsta_.*$', ''), '')`;
const FOLDED = (text) =>
  `regexp_replace(lower(regexp_replace(normalize(${text}, NFD), '[\\u0300-\\u036F]', '', 'g')), '[\\s-]+', ' ', 'g')`;

const RECEIPTS_FROM_TTL_MS = 60_000;
// How often to look again for the mentions column while it isn't there.
const MENTIONS_CHECK_MS = 30_000;

// The phones and browsers of the members in the CTE named `r` ("userId"),
// apart from anyone who hasn't confirmed their email. Every push to phones
// goes through here.
const PUSH_TARGETS_OF = (r) => `
  SELECT 'expo' AS "kind", t."userId", t."token", NULL AS "endpoint", NULL AS "p256dh", NULL AS "auth"
    FROM ${r} JOIN "User" u ON u."id" = ${r}."userId" AND ${EMAIL_CONFIRMED} JOIN "PushToken" t ON t."userId" = u."id"
  UNION ALL
  SELECT 'web', w."userId", NULL, w."endpoint", w."p256dh", w."auth"
    FROM ${r} JOIN "User" u ON u."id" = ${r}."userId" AND ${EMAIL_CONFIRMED} JOIN "WebPushSubscription" w ON w."userId" = u."id"`;

function shapePushTarget(row) {
  if (row.kind === 'web') return { kind: 'web', userId: row.userId, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth };
  return { kind: 'expo', userId: row.userId, token: row.token };
}

export function createStore(pool, { log = console } = {}) {
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0] || null;
  let receiptsFrom = null; // { at, promise }: the launch time, cached a minute
  let warnedReceiptsFrom = false;
  let mentionsColumn = null; // { at, promise }: is it there (true is kept)

  // The launch time as an ISO string, or null when it's missing or isn't a
  // time (said once in the log: receipts then show nothing, and nothing else
  // breaks, since only a valid ISO string reaches the SQL).
  const parseReceiptsFrom = (value) => {
    const time = value ? Date.parse(value) : NaN;
    if (!Number.isNaN(time)) return new Date(time).toISOString();
    if (value && !warnedReceiptsFrom) {
      warnedReceiptsFrom = true;
      log.warn?.('GlobalSetting readReceiptsFrom is not a time; read receipts show nothing until it is fixed:', JSON.stringify(value));
    }
    return null;
  };

  return {
    async getSessionVersion() {
      const row = await one(`SELECT "value" FROM "GlobalSetting" WHERE "key" = 'sessionVersion'`);
      return row?.value || '1';
    },

    async getUser(userId) {
      return one(
        `SELECT "id", "role", "chatBannedAt", "isPlaceholder", "firstName", "lastName", "preferredName",
                "shareFirstName", "name", "instagramHandle", "sessionVersion",
                "readReceipts", "readReceiptsOnAt", "readReceiptsNoteSeenAt", ${EMAIL_CONFIRMED} AS "emailConfirmed", ${ON_APP} AS "onApp", NOT ${NOT_BLOCKED} AS "blocked"
           FROM "User" u WHERE "id" = $1`,
        [userId]
      );
    },

    // Automated test accounts (the e2e members). Their reports don't alert
    // admins. Reads false where the column doesn't exist yet (an older DB).
    async isTestUser(userId) {
      try {
        return Boolean((await one(`SELECT "isTest" FROM "User" WHERE "id" = $1`, [userId]))?.isTest);
      } catch {
        return false;
      }
    },

    // Does ChatMessage have its mentions column yet? The server can start before
    // the website's migration has run: until then messages have no mentions,
    // and everything else works. Asked again every half minute until it's there.
    async hasMentions() {
      if (!mentionsColumn || Date.now() - mentionsColumn.at > MENTIONS_CHECK_MS) {
        const promise = one(
          `SELECT 1 AS x FROM pg_attribute WHERE "attrelid" = '"ChatMessage"'::regclass AND "attname" = 'mentions' AND NOT "attisdropped"`
        ).then(Boolean);
        const check = { at: Date.now(), promise };
        mentionsColumn = check;
        promise.then(
          (there) => there && (check.at = Infinity),
          () => mentionsColumn === check && (mentionsColumn = null)
        );
      }
      return mentionsColumn.promise;
    },

    // Of these members, who can be mentioned in this chat by this sender: they
    // can read it, and neither has blocked the other.
    async mentionable(roomId, senderId, userIds) {
      if (!userIds.length) return new Set();
      const { rows } = await pool.query(
        `SELECT u."id" FROM "User" u JOIN "ChatRoom" r ON r."id" = $1 LEFT JOIN "Event" e ON e."id" = r."eventId"
          WHERE u."id" = ANY($3::text[]) AND u."id" <> $2 AND ${CAN_READ} AND ${NOT_BLOCKED_WITH('$2')}`,
        [roomId, senderId, userIds]
      );
      return new Set(rows.map((r) => r.id));
    },

    // The first few people this member could mention in the chat whose name or
    // handle, as members see them, matches q (matchRank's rules, in SQL). The
    // names are matched first: whether someone can read the chat costs more.
    async mentionPeople(roomId, viewerId, q = '') {
      const { rows } = await pool.query(
        `WITH folded AS MATERIALIZED (
           SELECT u."id", ${FOLDED(SHOWN_NAME)} AS "name", ${FOLDED(SHOWN_HANDLE)} AS "handle"
             FROM "User" u WHERE u."id" <> $2 AND NOT u."isPlaceholder"
         ), matched AS MATERIALIZED (
           SELECT * FROM (
             SELECT "id", "name", CASE WHEN starts_with("name", $3) THEN 0 WHEN strpos("name", ' ' || $3) > 0 THEN 1
                                       WHEN starts_with("handle", $3) THEN 2 END AS "rank"
               FROM folded WHERE "name" <> ''
           ) ranked WHERE "rank" IS NOT NULL
         )
         SELECT ${PERSON_COLUMNS}
           FROM matched f JOIN "User" u ON u."id" = f."id" JOIN "ChatRoom" r ON r."id" = $1 LEFT JOIN "Event" e ON e."id" = r."eventId"
          WHERE ${CAN_READ} AND ${NOT_BLOCKED_WITH('$2')}
          ORDER BY f."rank", f."name" COLLATE "C", u."id" COLLATE "C"
          LIMIT ${MAX_CANDIDATES}`,
        [roomId, viewerId, foldName(q)]
      );
      return rows
        .map((u) => ({ id: u.id, name: displayName(u), handle: shownHandle(u.instagramHandle), photoUrl: u.avatarUrl || null }))
        .filter((u) => u.name);
    },

    async eventRoom(eventId) {
      const event = await one(`SELECT "id" FROM "Event" WHERE "id" = $1`, [eventId]);
      if (!event) return null;
      await pool.query(
        `INSERT INTO "ChatRoom" ("id", "kind", "eventId") VALUES ($1, 'EVENT', $2)
         ON CONFLICT ("eventId") DO NOTHING`,
        [newId(), eventId]
      );
      return one(`SELECT * FROM "ChatRoom" WHERE "eventId" = $1`, [eventId]);
    },

    async communityRoom() {
      await pool.query(`INSERT INTO "ChatRoom" ("id", "kind") VALUES ($1, 'COMMUNITY') ON CONFLICT ("id") DO NOTHING`, [COMMUNITY_ROOM_ID]);
      return one(`SELECT * FROM "ChatRoom" WHERE "id" = $1`, [COMMUNITY_ROOM_ID]);
    },

    async eventSummary(eventId) {
      return one(`SELECT "id", "slug", "title", "startTime" FROM "Event" WHERE "id" = $1`, [eventId]);
    },

    // Which of these members are on the app (ON_APP).
    async onApp(userIds) {
      const { rows } = await pool.query(`SELECT u."id" FROM "User" u WHERE u."id" = ANY($1::text[]) AND ${ON_APP}`, [userIds]);
      return rows.map((r) => r.id);
    },

    // Members' own group chats. Only people on the app can be added.
    async createGroup({ creatorId, title, userIds, regardingEventId }) {
      const id = newId();
      await pool.query(
        `INSERT INTO "ChatRoom" ("id", "kind", "title", "regardingEventId", "createdById")
         VALUES ($1, 'GROUP', $2, $3, $4)`,
        [id, title, regardingEventId || null, creatorId]
      );
      await this.addGroupMembers(id, [creatorId, ...userIds]);
      await this.setGroupAdmin(id, creatorId, true); // the creator is the first admin
      return one(`SELECT * FROM "ChatRoom" WHERE "id" = $1`, [id]);
    },

    // Adds members (skipping anyone not on the app, and existing ones); returns who was added.
    async addGroupMembers(roomId, userIds) {
      const { rows } = await pool.query(
        `INSERT INTO "ChatRoomMember" ("roomId", "userId", "createdAt")
         SELECT $1, u."id", ${NOW} FROM "User" u WHERE u."id" = ANY($2::text[]) AND (${ON_APP} OR u."id" = (SELECT "createdById" FROM "ChatRoom" WHERE "id" = $1))
         ON CONFLICT DO NOTHING
         RETURNING "userId"`,
        [roomId, [...new Set(userIds)]]
      );
      return rows.map((r) => r.userId);
    },

    async setGroupAdmin(roomId, userId, isAdmin) {
      await pool.query(`UPDATE "ChatRoomMember" SET "isAdmin" = $3 WHERE "roomId" = $1 AND "userId" = $2`, [roomId, userId, isAdmin]);
    },

    async renameGroup(roomId, title) {
      await pool.query(`UPDATE "ChatRoom" SET "title" = $2 WHERE "id" = $1 AND "kind" = 'GROUP'`, [roomId, title]);
    },

    // Who's in an event chat (everyone going) or the community chat (every
    // member who's on the app). Admins here are the site's admins.
    async roomMembers(room) {
      const people =
        room.kind === 'EVENT'
          ? `SELECT u.* FROM "EventSignup" s JOIN "User" u ON u."id" = s."userId"
              WHERE s."eventId" = $1 AND s."status" = 'CONFIRMED' AND ${NOT_BLOCKED}`
          : `SELECT u.* FROM "User" u WHERE ${ON_APP} AND $1::text IS NULL`;
      const { rows } = await pool.query(
        `SELECT p."id", p."firstName", p."lastName", p."preferredName", p."shareFirstName", p."name",
                p."instagramHandle", p."avatarUrl", p."role"
           FROM (${people}) p
          ORDER BY (p."role" = 'ADMIN') DESC, p."firstName", p."id"`,
        [room.kind === 'EVENT' ? room.eventId : null]
      );
      return rows.map((u) => ({ id: u.id, name: displayName(u), photoUrl: u.avatarUrl || null, isAdmin: u.role === 'ADMIN' }));
    },

    async removeGroupMember(roomId, userId) {
      await pool.query(`DELETE FROM "ChatRoomMember" WHERE "roomId" = $1 AND "userId" = $2`, [roomId, userId]);
    },

    // Anyone who's blocked is left out, though they're still in it.
    async groupMembers(roomId) {
      const { rows } = await pool.query(
        `SELECT u."id", u."firstName", u."lastName", u."preferredName", u."shareFirstName", u."name",
                u."instagramHandle", u."avatarUrl", m."isAdmin"
           FROM "ChatRoomMember" m JOIN "User" u ON u."id" = m."userId"
          WHERE m."roomId" = $1 AND ${NOT_BLOCKED} ORDER BY m."isAdmin" DESC, m."createdAt"`,
        [roomId]
      );
      return rows.map((u) => ({ id: u.id, name: displayName(u), photoUrl: u.avatarUrl || null, isAdmin: u.isAdmin }));
    },

    async directRoom(userA, userB) {
      const key = directKey(userA, userB);
      await pool.query(
        `INSERT INTO "ChatRoom" ("id", "kind", "directKey") VALUES ($1, 'DIRECT', $2)
         ON CONFLICT ("directKey") DO NOTHING`,
        [newId(), key]
      );
      const room = await one(`SELECT * FROM "ChatRoom" WHERE "directKey" = $1`, [key]);
      await pool.query(
        `INSERT INTO "ChatRoomMember" ("roomId", "userId", "createdAt") VALUES ($1, $2, ${NOW}), ($1, $3, ${NOW})
         ON CONFLICT DO NOTHING`,
        [room.id, userA, userB]
      );
      return room;
    },

    async roomIdForEvent(eventId) {
      return (await one(`SELECT "id" FROM "ChatRoom" WHERE "eventId" = $1`, [eventId]))?.id || null;
    },

    // Is either user blocking the other?
    async blockedBetween(a, b) {
      return Boolean(
        await one(
          `SELECT 1 AS x FROM "UserBlock"
            WHERE ("blockerId" = $1 AND "blockedId" = $2) OR ("blockerId" = $2 AND "blockedId" = $1)`,
          [a, b]
        )
      );
    },

    // { room, canRead, canPost, isAdmin, muted, title, otherUserId }
    async getAccess(user, roomId) {
      const row = await one(
        `SELECT r.*, e."title" AS "eventTitle", e."chatEnabled", e."chatLockedAt", e."startTime", e."endTime",
                s."status" AS "signupStatus", m."muted", m."userId" AS "memberId", m."isAdmin" AS "memberIsAdmin",
                r."kind" = 'DIRECT' AND EXISTS (SELECT 1 FROM "User" u
                  WHERE u."id" = ANY(string_to_array(r."directKey", ':')) AND u."id" <> $2 AND NOT ${NOT_BLOCKED}) AS "otherBlocked"
           FROM "ChatRoom" r
           LEFT JOIN "Event" e ON e."id" = r."eventId"
           LEFT JOIN "EventSignup" s ON s."eventId" = r."eventId" AND s."userId" = $2
           LEFT JOIN "ChatRoomMember" m ON m."roomId" = r."id" AND m."userId" = $2
          WHERE r."id" = $1`,
        [roomId, user.id]
      );
      const denied = { room: row, canRead: false, canPost: false };
      if (!row) return denied;
      const isAdmin = user.role === 'ADMIN';
      const muted = Boolean(row.muted);

      // GROUP: only its members (admins included), like DMs.
      if (row.kind === 'GROUP') {
        if (!row.memberId) return denied;
        const regarding = row.regardingEventId ? await this.eventSummary(row.regardingEventId) : null;
        return {
          room: row,
          canRead: true,
          canPost: !user.chatBannedAt,
          canManage: Boolean(row.memberIsAdmin), // group admin
          isAdmin,
          muted,
          title: row.title || 'Group',
          regarding
        };
      }

      if (row.kind === 'COMMUNITY') {
        const canRead = !user.isPlaceholder;
        // The community chat's admins are the site's admins.
        return { room: row, canRead, canPost: canRead && !user.chatBannedAt, canManage: isAdmin, isAdmin, muted, title: 'Community' };
      }

      if (row.kind === 'EVENT') {
        const isMember = row.signupStatus === 'CONFIRMED';
        const canRead = isAdmin || (isMember && row.chatEnabled);
        const canManage = isAdmin; // site admins manage event chats
        const closesAt = eventChatClosesAt(row.startTime, row.endTime);
        const closed = Boolean(closesAt && closesAt < new Date());
        const canPost = !closed && (isAdmin || (canRead && !row.chatLockedAt && !user.chatBannedAt));
        return { room: row, canRead, canPost, canManage, closed, closesAt, isAdmin, muted, title: row.eventTitle, eventId: row.eventId };
      }

      // DIRECT: only the two members; nobody else, admins included. Still there to
      // read, but not to write in, while the other is blocked.
      if (!row.memberId) return denied;
      const otherUserId = row.directKey.split(':').find((id) => id !== user.id) || user.id;
      const blocked = await this.blockedBetween(user.id, otherUserId);
      return {
        room: row,
        canRead: true,
        canPost: !blocked && !row.otherBlocked && !user.chatBannedAt,
        isAdmin,
        muted,
        otherUserId
      };
    },

    // Event chats the member can see plus their DMs, newest activity first.
    async listRooms(user) {
      const isAdmin = user.role === 'ADMIN';
      // Every event has a chat; make sure the member's events have their room
      // so it's listed before anyone has posted.
      await pool.query(
        `INSERT INTO "ChatRoom" ("id", "kind", "eventId")
         SELECT 'evt_' || e."id", 'EVENT', e."id" FROM "Event" e
           JOIN "EventSignup" s ON s."eventId" = e."id" AND s."userId" = $1 AND s."status" = 'CONFIRMED'
          WHERE e."chatEnabled" AND NOT EXISTS (SELECT 1 FROM "ChatRoom" r WHERE r."eventId" = e."id")
         ON CONFLICT DO NOTHING`,
        [user.id]
      );
      if (!user.isPlaceholder) await this.communityRoom();
      // Unread messages that mention this member (muted or not). Counted from
      // "mentionSince": the same as "since", except that a site admin who can
      // read a night's chat without going to it (whose "since" is now) still
      // sees theirs, from when they became a member.
      const unreadMentions = (await this.hasMentions())
        ? `(SELECT count(*)::int FROM "ChatMessage" m
                  WHERE m."roomId" = v."id" AND m."deletedAt" IS NULL
                    AND m."mentions" @> jsonb_build_array(jsonb_build_object('userId', $1::text))
                    AND (m."userId" IS NULL OR m."userId" <> $1)
                    AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = $1 AND b."blockedId" = m."userId")
                    AND m."createdAt" > GREATEST(COALESCE(me."lastReadAt", 'epoch'), COALESCE(v."mentionSince", 'epoch')))`
        : '0';
      const { rows } = await pool.query(
        `WITH viewer AS (SELECT u."createdAt" FROM "User" u WHERE u."id" = $1),
         visible AS (
           -- "since": when this member could first see the chat. Unread
           -- counts start there, not at the chat's first message, so a new
           -- member (or a chat never opened) isn't shown 99+.
           SELECT r.*, viewer."createdAt" AS "since", viewer."createdAt" AS "mentionSince"
             FROM "ChatRoom" r LEFT JOIN viewer ON true WHERE r."kind" = 'COMMUNITY' AND NOT $3::boolean
           UNION ALL
           SELECT r.*, COALESCE(s."createdAt", ${NOW}) AS "since",
                  COALESCE(s."createdAt", (SELECT "createdAt" FROM viewer)) AS "mentionSince" FROM "ChatRoom" r
             JOIN "Event" e ON e."id" = r."eventId"
             LEFT JOIN "EventSignup" s ON s."eventId" = e."id" AND s."userId" = $1
            WHERE r."kind" = 'EVENT' AND e."chatEnabled" AND ($2::boolean OR s."status" = 'CONFIRMED')
           UNION ALL
           SELECT r.*, m."createdAt" AS "since", m."createdAt" AS "mentionSince" FROM "ChatRoom" r
             JOIN "ChatRoomMember" m ON m."roomId" = r."id" AND m."userId" = $1
            WHERE (r."kind" = 'DIRECT' AND r."lastMessageAt" IS NOT NULL) OR r."kind" = 'GROUP'
         )
         SELECT v."id", v."kind", v."eventId", v."lastMessageAt", v."title" AS "groupTitle", v."createdAt", v."photoUrl",
                re."id" AS "regardingId", re."title" AS "regardingTitle", re."slug" AS "regardingSlug",
                e."title", e."slug", e."startTime", e."endTime", e."coverImageUrl",
                me."muted",
                o."id" AS "otherId", o."firstName" AS "otherFirstName", o."lastName" AS "otherLastName",
                o."preferredName" AS "otherPreferredName", o."shareFirstName" AS "otherShareFirstName",
                o."name" AS "otherName", o."instagramHandle" AS "otherInstagramHandle",
                o."avatarUrl" AS "otherAvatarUrl",
                lm."body" AS "lastBody", lm."kind" AS "lastKind", lm."createdAt" AS "lastShownAt",
                ls."id" AS "lastSenderId", ls."firstName" AS "lastSenderFirstName", ls."lastName" AS "lastSenderLastName",
                ls."preferredName" AS "lastSenderPreferredName", ls."shareFirstName" AS "lastSenderShareFirstName",
                ls."name" AS "lastSenderName", ls."instagramHandle" AS "lastSenderInstagramHandle",
                -- Unread: other members' messages since you last read the chat
                -- (or could first see it). Not "X joined"-style lines, and not
                -- from anyone you've blocked (you never see those).
                (SELECT count(*)::int FROM "ChatMessage" m
                  WHERE m."roomId" = v."id" AND m."deletedAt" IS NULL
                    AND m."kind" <> 'SYSTEM'
                    AND (m."userId" IS NULL OR m."userId" <> $1)
                    AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = $1 AND b."blockedId" = m."userId")
                    AND m."createdAt" > GREATEST(COALESCE(me."lastReadAt", 'epoch'), COALESCE(v."since", 'epoch'))) AS "unread",
                ${unreadMentions} AS "unreadMentions"
           FROM visible v
           LEFT JOIN "Event" e ON e."id" = v."eventId"
           LEFT JOIN "Event" re ON re."id" = v."regardingEventId"
           LEFT JOIN "ChatRoomMember" me ON me."roomId" = v."id" AND me."userId" = $1
           LEFT JOIN "User" o ON v."kind" = 'DIRECT'
                AND o."id" = (SELECT x FROM unnest(string_to_array(v."directKey", ':')) x WHERE x <> $1 LIMIT 1)
           LEFT JOIN LATERAL (
             -- Not one from someone you've blocked: the chat doesn't show it either.
             SELECT m."body", m."kind", m."createdAt", m."userId" FROM "ChatMessage" m
              WHERE m."roomId" = v."id" AND m."deletedAt" IS NULL
                AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = $1 AND b."blockedId" = m."userId")
              ORDER BY m."createdAt" DESC LIMIT 1
           ) lm ON true
           LEFT JOIN "User" ls ON ls."id" = lm."userId"
          ORDER BY (v."kind" = 'COMMUNITY') DESC, COALESCE(lm."createdAt", v."lastMessageAt", e."startTime", v."createdAt") DESC`,
        [user.id, isAdmin, Boolean(user.isPlaceholder)]
      );
      const now = new Date();
      return rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        eventId: r.eventId,
        title:
          r.kind === 'EVENT' ? r.title : r.kind === 'COMMUNITY' ? 'Community' : r.kind === 'GROUP' ? r.groupTitle || 'Group' : shapePerson(r, 'other')?.name,
        regarding: r.regardingId ? { id: r.regardingId, title: r.regardingTitle, slug: r.regardingSlug } : null,
        photoUrl: r.photoUrl || null,
        closed: r.kind === 'EVENT' ? (eventChatClosesAt(r.startTime, r.endTime) ?? now) < now : false,
        slug: r.slug,
        startTime: r.startTime,
        coverImageUrl: r.coverImageUrl,
        other: r.kind === 'DIRECT' ? shapePerson(r, 'other') : null,
        muted: Boolean(r.muted),
        // The newest message still showing: a deleted one shouldn't leave its
        // time (or its place in the order) behind in the chat list.
        lastMessageAt: r.lastShownAt ?? null,
        lastBody: r.lastBody,
        lastKind: r.lastKind,
        // Who sent it, by the name members see ("Bertie: Evening all").
        lastSender: r.lastSenderId ? { id: r.lastSenderId, name: shapePerson(r, 'lastSender').name } : null,
        unread: r.unread,
        unreadMentions: r.unreadMentions
      }));
    },

    // A page of messages, oldest first, and whether there are more past it:
    // the newest, those before a message ({ before, beforeId }) or those
    // after one ({ after, afterId }). A place is a message's createdAt, and
    // its id too for messages sent in the same millisecond (old clients send
    // only the time). Never from anyone in `blocked`.
    async historyPage(roomId, { before = null, beforeId = null, after = null, afterId = null, blocked = [], limit = PAGE_SIZE } = {}) {
      const [at, id] = after ? [after, afterId] : [before, beforeId];
      const sign = after ? '>' : '<';
      const order = after ? 'ASC' : 'DESC';
      const { rows } = await pool.query(
        `SELECT m.*, ${SENDER_COLUMNS}, ${REPLY_COLUMNS}, ${PREVIEW_COLUMNS}
           FROM "ChatMessage" m
           LEFT JOIN "User" u ON u."id" = m."userId"
           ${REPLY_JOIN}
           ${PREVIEW_JOIN}
          WHERE m."roomId" = $1 AND ${NOT_FROM('$2')}
            ${at ? (id ? `AND (m."createdAt", m."id" COLLATE "C") ${sign} ($4::timestamp, $5::text)` : `AND m."createdAt" ${sign} $4::timestamp`) : ''}
          ORDER BY m."createdAt" ${order}, m."id" COLLATE "C" ${order}
          LIMIT $3`,
        [roomId, blocked, limit + 1, ...(at ? (id ? [at, id] : [at]) : [])]
      );
      const messages = rows.slice(0, limit).map(shapeMessage);
      return { messages: after ? messages : messages.reverse(), more: rows.length > limit };
    },

    // The newest messages, or those before a time.
    async history(roomId, before, limit = PAGE_SIZE) {
      return (await this.historyPage(roomId, { before, limit })).messages;
    },

    // The messages either side of one (a search result or a quote), and
    // whether there are more each way. Null if it isn't in this chat, or is
    // from someone in `blocked`.
    async historyAround(roomId, messageId, { blocked = [], side = AROUND_SIDE } = {}) {
      const message = await this.messageWithSender(messageId);
      if (!message || message.roomId !== roomId || (message.sender && blocked.includes(message.sender.id))) return null;
      const at = new Date(message.createdAt).toISOString();
      const [older, newer] = await Promise.all([
        this.historyPage(roomId, { before: at, beforeId: messageId, blocked, limit: side }),
        this.historyPage(roomId, { after: at, afterId: messageId, blocked, limit: side })
      ]);
      return { messages: [...older.messages, message, ...newer.messages], hasOlder: older.more, hasNewer: newer.more };
    },

    // Messages in a chat with q (readQuery's) in their words, newest first,
    // and whether there are more. Only what's there to read now: not deleted
    // messages, "X joined"-style lines or earlier versions of edited ones,
    // and nobody's in `blocked`. The whole chat, like scrolling back: messages
    // from before the member joined it too (Leo, 2026-12-22). `before`: the
    // last message of the page above. Resolves null when that isn't one they
    // could have been given (another chat's, from someone in `blocked`), as
    // what comes before it would say when it was sent. Deleted since is fine:
    // the pages go on. Reads one chat through its (roomId, createdAt) index,
    // stopping at a full page.
    async searchMessages(roomId, q, { before = null, blocked = [], limit = SEARCH_PAGE } = {}) {
      if (before) {
        const given = await one(
          `SELECT 1 AS x FROM "ChatMessage" m
            WHERE m."id" = $1 AND m."roomId" = $2 AND m."kind" <> 'SYSTEM' AND ${NOT_FROM('$3')}`,
          [before, roomId, blocked]
        );
        if (!given) return null;
      }
      const { rows } = await pool.query(
        `SELECT m."id", m."kind", m."body", m."createdAt", m."imageUrl" IS NOT NULL AS "photo", ${SENDER_COLUMNS}
           FROM "ChatMessage" m
           LEFT JOIN "User" u ON u."id" = m."userId"
          WHERE m."roomId" = $1 AND m."deletedAt" IS NULL AND m."kind" <> 'SYSTEM' AND ${NOT_FROM('$2')}
            ${before ? `AND (m."createdAt", m."id" COLLATE "C") < ((SELECT b."createdAt" FROM "ChatMessage" b WHERE b."id" = $5), $5::text)` : ''}
            AND m."body" ILIKE ANY($3::text[])
          ORDER BY m."createdAt" DESC, m."id" COLLATE "C" DESC
          LIMIT $4`,
        [roomId, blocked, likePatterns(q), limit + 1, ...(before ? [before] : [])]
      );
      const results = rows.slice(0, limit).map((row) => ({
        id: row.id,
        kind: row.kind,
        body: row.body,
        photo: row.photo,
        createdAt: row.createdAt,
        sender: row.senderId ? { id: row.senderId, name: displayName(row), photoUrl: row.avatarUrl || null } : null
      }));
      return { results, more: rows.length > limit };
    },

    // mentions: already checked (hub.checkMentions).
    async insertMessage({ roomId, userId, kind = 'TEXT', body, imageUrl, replyToId, clientId, location, mentions = [] }) {
      const withMentions = mentions.length > 0 && (await this.hasMentions());
      const inserted = await one(
        `INSERT INTO "ChatMessage" ("id", "roomId", "userId", "kind", "body", "imageUrl", "replyToId", "clientId",
                                    "latitude", "longitude", "placeName", "createdAt"${withMentions ? ', "mentions"' : ''})
         VALUES ($1, $2, $3, $4::"ChatMessageKind", $5, $6, $7, $8, $9, $10, $11, ${NOW}${withMentions ? ', $12::jsonb' : ''})
         ON CONFLICT ("roomId", "clientId") DO NOTHING
         RETURNING "id"`,
        [
          newId(),
          roomId,
          userId,
          kind,
          body ?? null,
          imageUrl ?? null,
          replyToId ?? null,
          clientId ?? null,
          location?.latitude ?? null,
          location?.longitude ?? null,
          location?.name ?? null,
          ...(withMentions ? [JSON.stringify(mentions)] : [])
        ]
      );
      if (inserted) {
        await pool.query(`UPDATE "ChatRoom" SET "lastMessageAt" = ${NOW} WHERE "id" = $1`, [roomId]);
      }
      // No row = the client retried a send that already landed; return the original.
      const full = await one(
        `SELECT m.*, ${SENDER_COLUMNS}, ${REPLY_COLUMNS}, ${PREVIEW_COLUMNS} FROM "ChatMessage" m
           LEFT JOIN "User" u ON u."id" = m."userId"
           ${REPLY_JOIN}
           ${PREVIEW_JOIN}
          WHERE ${inserted ? `m."id" = $1` : `m."roomId" = $1 AND m."clientId" = $2`}`,
        inserted ? [inserted.id] : [roomId, clientId]
      );
      return { message: shapeMessage(full), duplicate: !inserted };
    },

    async messageWithSender(messageId) {
      const row = await one(
        `SELECT m.*, ${SENDER_COLUMNS}, ${REPLY_COLUMNS}, ${PREVIEW_COLUMNS} FROM "ChatMessage" m
           LEFT JOIN "User" u ON u."id" = m."userId"
           ${REPLY_JOIN}
           ${PREVIEW_JOIN}
          WHERE m."id" = $1`,
        [messageId]
      );
      return row ? shapeMessage(row) : null;
    },

    async getMessage(messageId) {
      return one(`SELECT * FROM "ChatMessage" WHERE "id" = $1`, [messageId]);
    },

    // Saves an edit: the old body goes into ChatMessageEdit and the message
    // takes the new one, in one statement (so one transaction). The row lock
    // makes a second edit at the same moment wait and save this edit's text as
    // its old body.
    // The link preview stays only when keepPreview (the hub found the same
    // first link in seenBody, the text it read) and seenBody is still the
    // text being replaced; if another edit got in between, the card can't be
    // trusted, so it goes (stale: true, and the hub asks again).
    // mentions (already checked) replace the old ones: their offsets are for
    // the old text.
    // Resolves { message, previewCleared, stale }, or null if the message is
    // gone or was deleted meanwhile.
    async editMessage(messageId, body, { keepPreview = false, seenBody = null, mentions = [] } = {}) {
      const withMentions = await this.hasMentions();
      const row = await one(
        `WITH old AS (
           SELECT "id", "body", "linkPreviewId" FROM "ChatMessage" WHERE "id" = $1 AND "deletedAt" IS NULL FOR UPDATE
         ), saved AS (
           INSERT INTO "ChatMessageEdit" ("id", "messageId", "body", "editedAt") SELECT $3, "id", "body", ${NOW} FROM old
         )
         UPDATE "ChatMessage" m SET "body" = $2, "editedAt" = ${NOW},${withMentions ? ' "mentions" = $6::jsonb,' : ''}
                "linkPreviewId" = CASE WHEN $4::boolean AND old."body" IS NOT DISTINCT FROM $5::text THEN old."linkPreviewId" END
           FROM old WHERE m."id" = old."id"
         RETURNING old."linkPreviewId" AS "hadPreview", m."linkPreviewId" AS "nowPreview",
                   old."body" IS DISTINCT FROM $5::text AS "stale"`,
        [messageId, body, newId(), keepPreview, seenBody, ...(withMentions ? [mentions.length ? JSON.stringify(mentions) : null] : [])]
      );
      if (!row) return null;
      const message = await this.messageWithSender(messageId);
      return message && { message, previewCleared: Boolean(row.hadPreview) && !row.nowPreview, stale: Boolean(row.stale) };
    },

    // Puts the website's preview on a message, if it's still wanted: the
    // message is there, not deleted, the sender hasn't removed its preview,
    // and its first link is still the one asked about (it may have been
    // edited while the website looked). The UPDATE is conditional on the text
    // checked, so an edit in between makes it miss and check again. Resolves
    // { roomId, senderId, preview } when it was set, else null.
    async setPreview(messageId, previewId, url) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const msg = await one(`SELECT "body", "deletedAt", "previewRemoved", "linkPreviewId" FROM "ChatMessage" WHERE "id" = $1`, [messageId]);
        if (!msg || msg.deletedAt || msg.previewRemoved || msg.linkPreviewId === previewId || firstLink(msg.body) !== url) return null;
        const row = await one(
          `UPDATE "ChatMessage" m SET "linkPreviewId" = lp."id"
             FROM "LinkPreview" lp
            WHERE m."id" = $1 AND lp."id" = $2
              AND m."deletedAt" IS NULL AND NOT m."previewRemoved" AND m."body" IS NOT DISTINCT FROM $3::text
          RETURNING m."roomId", m."userId", ${PREVIEW_COLUMNS}`,
          [messageId, previewId, msg.body]
        );
        if (row) return { roomId: row.roomId, senderId: row.userId, preview: shapePreview(row) };
      }
      return null;
    },

    // The sender doesn't want the card. Resolves true the first time.
    async removePreview(messageId) {
      const { rows } = await pool.query(
        `UPDATE "ChatMessage" SET "previewRemoved" = true, "linkPreviewId" = NULL WHERE "id" = $1 AND NOT "previewRemoved" RETURNING "id"`,
        [messageId]
      );
      return rows.length > 0;
    },

    // { id, kind, eventId }, or null.
    async roomById(roomId) {
      return one(`SELECT "id", "kind", "eventId" FROM "ChatRoom" WHERE "id" = $1`, [roomId]);
    },

    // The newest message still showing in a chat (what the chat list shows).
    async latestMessageId(roomId) {
      return (await one(`SELECT "id" FROM "ChatMessage" WHERE "roomId" = $1 AND "deletedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 1`, [roomId]))?.id ?? null;
    },

    // Whose chat list shows this chat: everyone for the community chat (null),
    // everyone going plus the admins for an event chat, the members otherwise.
    async listedTo(room) {
      if (room.kind === 'COMMUNITY') return null;
      const { rows } =
        room.kind === 'EVENT'
          ? await pool.query(
              `SELECT s."userId" FROM "EventSignup" s WHERE s."eventId" = $1 AND s."status" = 'CONFIRMED'
               UNION SELECT u."id" FROM "User" u WHERE u."role" = 'ADMIN'`,
              [room.eventId]
            )
          : await pool.query(`SELECT "userId" FROM "ChatRoomMember" WHERE "roomId" = $1`, [room.id]);
      return new Set(rows.map((r) => r.userId));
    },

    // One that's hidden with a reported photo is then no longer one to put back.
    async softDelete(messageId) {
      await pool.query(`UPDATE "HeldPhoto" SET "hiddenIds" = array_remove("hiddenIds", $1) WHERE $1 = ANY("hiddenIds")`, [messageId]);
      await pool.query(`UPDATE "ChatMessage" SET "deletedAt" = ${NOW} WHERE "id" = $1`, [messageId]);
    },

    // One reaction per member per message: a new emoji replaces the old one,
    // null takes it off. Resolves true when something changed.
    async setReaction(messageId, userId, emoji) {
      if (emoji === null) {
        const { rows } = await pool.query(`DELETE FROM "ChatReaction" WHERE "messageId" = $1 AND "userId" = $2 RETURNING "emoji"`, [messageId, userId]);
        return rows.length > 0;
      }
      const { rows } = await pool.query(
        `INSERT INTO "ChatReaction" ("messageId", "userId", "emoji", "createdAt") VALUES ($1, $2, $3, ${NOW})
         ON CONFLICT ("messageId", "userId") DO UPDATE SET "emoji" = EXCLUDED."emoji", "createdAt" = ${NOW}
          WHERE "ChatReaction"."emoji" IS DISTINCT FROM EXCLUDED."emoji"
         RETURNING "emoji"`,
        [messageId, userId, emoji]
      );
      return rows.length > 0;
    },

    // messageId -> summary, for every id asked about (empty when none).
    async reactionSummaries(messageIds, viewer) {
      const summaries = new Map(messageIds.map((id) => [id, emptyReactions()]));
      if (!messageIds.length) return summaries;
      const { rows } = await pool.query(
        `SELECT r."messageId", r."userId", r."emoji" FROM "ChatReaction" r
          WHERE r."messageId" = ANY($1::text[]) AND ${VISIBLE_REACTION}
          ORDER BY r."createdAt", r."userId"`,
        [messageIds, [...viewer.blocked], viewer.id]
      );
      const byMessage = new Map();
      for (const r of rows) byMessage.set(r.messageId, [...(byMessage.get(r.messageId) || []), r]);
      for (const [id, list] of byMessage) summaries.set(id, summariseReactions(list, viewer.id));
      return summaries;
    },

    // One message's reactions, oldest first, each with which of viewerIds its
    // reactor has blocked (the hub summarises per viewer from these).
    async reactionRows(messageId, viewerIds) {
      const { rows } = await pool.query(
        `SELECT r."userId", r."emoji",
                COALESCE(array_agg(b."blockedId") FILTER (WHERE b."blockedId" IS NOT NULL), '{}') AS "blocks"
           FROM "ChatReaction" r
           LEFT JOIN "UserBlock" b ON b."blockerId" = r."userId" AND b."blockedId" = ANY($2::text[])
          WHERE r."messageId" = $1 AND ${NOT_BLOCKED_ID('r."userId"')}
          GROUP BY r."userId", r."emoji", r."createdAt"
          ORDER BY r."createdAt", r."userId"`,
        [messageId, viewerIds]
      );
      return rows.map((r) => ({ userId: r.userId, emoji: r.emoji, blocks: r.blocks || [] }));
    },

    // Who reacted with what: the viewer first, then newest first.
    async reactionPeople(messageId, viewer) {
      const { rows } = await pool.query(
        `SELECT r."emoji", r."createdAt", u."id", u."firstName", u."lastName", u."preferredName",
                u."shareFirstName", u."name", u."instagramHandle", u."avatarUrl"
           FROM "ChatReaction" r JOIN "User" u ON u."id" = r."userId"
          WHERE r."messageId" = $1 AND ${VISIBLE_REACTION}
          ORDER BY (r."userId" = $3) DESC, r."createdAt" DESC, r."userId"`,
        [messageId, [...viewer.blocked], viewer.id]
      );
      return rows.map((u) => ({ user: { id: u.id, name: displayName(u), photoUrl: u.avatarUrl || null }, emoji: u.emoji, at: u.createdAt }));
    },

    // Which of these people have blocked the viewer? (Their words are hidden
    // from the viewer even in a quote.)
    async blockersAmong(viewerId, userIds) {
      if (!userIds.length) return new Set();
      const { rows } = await pool.query(`SELECT "blockerId" FROM "UserBlock" WHERE "blockedId" = $1 AND "blockerId" = ANY($2::text[])`, [viewerId, userIds]);
      return new Set(rows.map((r) => r.blockerId));
    },

    // Of these viewers, who has this author blocked?
    async blockedByAmong(authorId, viewerIds) {
      if (!viewerIds.length) return new Set();
      const { rows } = await pool.query(`SELECT "blockedId" FROM "UserBlock" WHERE "blockerId" = $1 AND "blockedId" = ANY($2::text[])`, [authorId, viewerIds]);
      return new Set(rows.map((r) => r.blockedId));
    },

    // Resolves { at, counted, cleared }: the new read position (ISO), whether
    // it counts for read receipts (see countedRead and IN_RECEIPTS), and
    // whether anything was unread before (as listRooms counts it).
    async markRead(roomId, userId) {
      const [from, hasMentions] = await Promise.all([this.readReceiptsFrom(), this.hasMentions()]);
      const mentioned = hasMentions ? `msg."mentions" @> jsonb_build_array(jsonb_build_object('userId', $2::text))` : 'false';
      // The whole statement sees the database as it was, so "before" is their
      // last read position. A site admin who isn't going to a night has only
      // mentions to read there. With nothing sent since a read that already
      // counts, the position stays put: "Read 9.41pm" is when they first saw
      // it, not when they last looked in.
      const row = await one(
        `WITH before AS (
           SELECT GREATEST(cm."lastReadAt", ${VISIBLE_FROM}) AS "from",
                  r."kind" <> 'EVENT' OR s."id" IS NOT NULL AS "countsAll",
                  ${countedRead('$3', 'cm."lastReadAt"')} AND NOT EXISTS (
                    SELECT 1 FROM "ChatMessage" newer WHERE newer."roomId" = r."id" AND newer."createdAt" > cm."lastReadAt") AS "seenAll"
             FROM "ChatRoom" r JOIN "User" me ON me."id" = $2 JOIN "User" u ON u."id" = me."id"
             LEFT JOIN "ChatRoomMember" cm ON cm."roomId" = r."id" AND cm."userId" = $2
             LEFT JOIN "EventSignup" s ON s."eventId" = r."eventId" AND s."userId" = $2
            WHERE r."id" = $1
         ), m AS (
           INSERT INTO "ChatRoomMember" ("roomId", "userId", "lastReadAt", "createdAt") VALUES ($1, $2, ${NOW}, ${NOW})
           ON CONFLICT ("roomId", "userId") DO UPDATE
             SET "lastReadAt" = CASE WHEN (SELECT "seenAll" FROM before) THEN "ChatRoomMember"."lastReadAt" ELSE ${NOW} END
           RETURNING "userId", "lastReadAt"
         )
         SELECT m."lastReadAt" AS "at", ${countedRead('$3')} AND ${IN_RECEIPTS} AS "counted",
                EXISTS (SELECT 1 FROM before b JOIN "ChatMessage" msg ON msg."roomId" = $1 AND msg."createdAt" > COALESCE(b."from", 'epoch')
                         WHERE msg."deletedAt" IS NULL AND (msg."userId" IS NULL OR msg."userId" <> $2)
                           AND ((b."countsAll" AND msg."kind" <> 'SYSTEM') OR ${mentioned})
                           AND NOT EXISTS (SELECT 1 FROM "UserBlock" x WHERE x."blockerId" = $2 AND x."blockedId" = msg."userId")) AS "cleared"
           FROM m JOIN "User" u ON u."id" = m."userId" JOIN "ChatRoom" r ON r."id" = $1`,
        [roomId, userId, from]
      );
      return { at: new Date(row.at).toISOString(), counted: Boolean(row.counted), cleared: Boolean(row.cleared) };
    },

    // When read receipts launched for the club (GlobalSetting readReceiptsFrom,
    // an ISO string), or null if it isn't set. Read once a minute at most.
    readReceiptsFrom() {
      if (!receiptsFrom || Date.now() - receiptsFrom.at >= RECEIPTS_FROM_TTL_MS) {
        const entry = {
          at: Date.now(),
          promise: one(`SELECT "value" FROM "GlobalSetting" WHERE "key" = 'readReceiptsFrom'`).then((row) => parseReceiptsFrom(row?.value))
        };
        entry.promise.catch(() => receiptsFrom === entry && (receiptsFrom = null));
        receiptsFrom = entry;
      }
      return receiptsFrom.promise;
    },

    // Where everyone else in a chat has read up to, as this viewer may see it:
    // only reads that count (see countedRead), only people receipts are
    // about (IN_RECEIPTS), nobody blocked either way, newest first. Nothing
    // at all for a viewer with receipts off.
    async readStates(roomId, viewer) {
      if (viewer.readReceipts === false) return [];
      const from = await this.readReceiptsFrom();
      const { rows } = await pool.query(
        `SELECT ${PERSON_COLUMNS}, m."lastReadAt" AS "at"
           FROM "ChatRoomMember" m
           JOIN "ChatRoom" r ON r."id" = m."roomId"
           JOIN "User" u ON u."id" = m."userId"
          WHERE m."roomId" = $1 AND m."userId" <> $2 AND m."lastReadAt" IS NOT NULL
            AND ${countedRead('$3')}
            AND ${IN_RECEIPTS}
            AND NOT (m."userId" = ANY($4::text[]))
            AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = m."userId" AND b."blockedId" = $2)
          ORDER BY m."lastReadAt" DESC, u."id"`,
        [roomId, viewer.id, from, [...viewer.blocked]]
      );
      return rows.map((u) => ({ userId: u.id, name: displayName(u), photoUrl: u.avatarUrl || null, at: new Date(u.at).toISOString() }));
    },

    // One member's read position in each of these chats, as others see it:
    // at is null when it doesn't count (receipts off, or not read since they
    // switched them on) or receipts are no longer about them there.
    async memberReadStates(userId, roomIds) {
      if (!roomIds.length) return [];
      const from = await this.readReceiptsFrom();
      const { rows } = await pool.query(
        `SELECT m."roomId", CASE WHEN ${countedRead('$3')} AND ${IN_RECEIPTS} THEN m."lastReadAt" END AS "at"
           FROM "ChatRoomMember" m
           JOIN "ChatRoom" r ON r."id" = m."roomId"
           JOIN "User" u ON u."id" = m."userId"
          WHERE m."userId" = $1 AND m."roomId" = ANY($2::text[]) AND m."lastReadAt" IS NOT NULL`,
        [userId, roomIds, from]
      );
      return rows.map((r) => ({ roomId: r.roomId, at: r.at ? new Date(r.at).toISOString() : null }));
    },

    // How many people the viewer's messages could be read by, as they see
    // it: the same people readStates and notYetRead can show (the other
    // person in a DM, the other members of a group, everyone else going to
    // an event), less anyone blocked either way with the viewer. So "Read by
    // everyone" is reached exactly when Message info's "not yet" is empty.
    // null for the community chat (not shown).
    async receiptAudience(access, viewer) {
      if (access.room.kind === 'COMMUNITY') return null;
      const row = await one(
        `SELECT count(*)::int AS "n" FROM "User" u JOIN "ChatRoom" r ON r."id" = $1
          WHERE ${IN_RECEIPTS}
            AND u."id" <> $2
            AND NOT (u."id" = ANY($3::text[]))
            AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = u."id" AND b."blockedId" = $2)`,
        [access.room.id, viewer.id, [...viewer.blocked]]
      );
      return row.n;
    },

    // Who receipts are about in the chat (IN_RECEIPTS) but isn't in
    // excludeIds (the sender and those who've read), leaving out anyone
    // blocked either way with the viewer.
    async notYetRead(roomId, viewer, excludeIds) {
      const { rows } = await pool.query(
        `SELECT ${PERSON_COLUMNS} FROM "User" u JOIN "ChatRoom" r ON r."id" = $1
          WHERE ${IN_RECEIPTS}
            AND NOT (u."id" = ANY($2::text[]))
            AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE b."blockerId" = u."id" AND b."blockedId" = $3)
          ORDER BY u."firstName", u."id"`,
        [roomId, [...excludeIds, ...viewer.blocked], viewer.id]
      );
      return rows.map((u) => ({ user: { id: u.id, name: displayName(u), photoUrl: u.avatarUrl || null } }));
    },

    async setMuted(roomId, userId, muted) {
      await pool.query(
        `INSERT INTO "ChatRoomMember" ("roomId", "userId", "muted", "createdAt") VALUES ($1, $2, $3, ${NOW})
         ON CONFLICT ("roomId", "userId") DO UPDATE SET "muted" = $3`,
        [roomId, userId, Boolean(muted)]
      );
    },

    // One report per member per message. Reported again while it's open, only
    // the reason changes. If they say someone may be under 18, now or before,
    // that's first, and what else they've picked stays with it (joinedReason in
    // lib/reportReasons.js). That they once picked "Sexual or explicit content"
    // always stays.
    // Once it's been closed it opens again as a new report, with its own 24
    // hours, unless there's nothing left to look at: a removed message, or a
    // photo the authorities already know about. A locked photo's does open, as
    // it has to be reported, and `lock` (someone in it may be under 18) opens
    // any removed photo's.
    async report(messageId, reporterId, reason, { lock = false } = {}) {
      const again = `("ChatReport"."status" <> 'OPEN' AND (SELECT "live" FROM msg))`;
      const isOpen = `"ChatReport"."status" = 'OPEN'`;
      const before = `COALESCE("ChatReport"."reason", '')`;
      const now = `COALESCE(EXCLUDED."reason", '')`;
      await pool.query(
        // bodyAtReport: the text as it was reported, kept through later edits
        // and a second report from the same member (which fills it in only
        // when an older report has none).
        `WITH msg AS (
           SELECT m."id", m."body",
                  (m."deletedAt" IS NULL OR (m."imageUrl" IS NOT NULL
                    AND ($5::boolean OR EXISTS (SELECT 1 FROM "HeldPhoto" h WHERE h."imageUrl" = m."imageUrl" AND h."lockedAt" IS NOT NULL))
                    AND NOT EXISTS (SELECT 1 FROM "HeldPhoto" h WHERE h."imageUrl" = m."imageUrl" AND h."reportedAt" IS NOT NULL))) AS "live"
             FROM "ChatMessage" m WHERE m."id" = $2
         )
         INSERT INTO "ChatReport" ("id", "messageId", "reporterId", "reason", "bodyAtReport")
         SELECT $1, msg."id", $3, $4, msg."body" FROM msg
         ON CONFLICT ("messageId", "reporterId") DO UPDATE
           SET "reason" = CASE
                 WHEN ${isOpen} AND starts_with(${before}, $8) AND NOT $5::boolean THEN
                   CASE WHEN strpos(${before}, split_part(${now}, ':', 1)) > 0 THEN ${before} ELSE ${before} || $9::text || ${now} END
                 WHEN ${isOpen} AND starts_with(${before}, $8) THEN concat_ws($7::text, ${now}, replace(substring(${before} FROM $10::text), $9::text, $7::text))
                 WHEN ${isOpen} AND $5::boolean THEN concat_ws($7::text, ${now}, NULLIF(${before}, ''))
                 WHEN strpos(${before}, $6) > 0 AND strpos(${now}, $6) = 0 THEN concat_ws($7::text, EXCLUDED."reason", $6::text)
                 ELSE EXCLUDED."reason" END,
               "bodyAtReport" = CASE WHEN ${again} THEN EXCLUDED."bodyAtReport" ELSE COALESCE("ChatReport"."bodyAtReport", EXCLUDED."bodyAtReport") END,
               "createdAt" = CASE WHEN ${again} THEN ${NOW} ELSE "ChatReport"."createdAt" END,
               "resolvedAt" = CASE WHEN ${again} THEN NULL ELSE "ChatReport"."resolvedAt" END,
               "remindedHours" = CASE WHEN ${again} THEN NULL ELSE "ChatReport"."remindedHours" END,
               "status" = CASE WHEN ${again} THEN 'OPEN' ELSE "ChatReport"."status" END`,
        [newId(), messageId, reporterId, reason ? String(reason).slice(0, 500) : null, Boolean(lock), SEXUAL, REPORTED_BEFORE, UNDER_18, REPORTED_AFTER, WHAT_ELSE]
      );
    },

    // A reported photo goes from every chat it's in, at once, until an admin
    // decides (HeldPhoto). With `lock` (someone in it may be under 18) nobody can
    // open it, and whoever sent it can't post: `stoppedAt` is then their
    // chatBannedAt, if this is what stopped them. One statement, so all or
    // nothing. A photo an admin has already put back stays, unless it's to be
    // locked, or it was put back only because it had been locked by mistake
    // (`unchecked`: nobody has looked at it). One that's locked already stays
    // so: `triedAt` tells an admin who's putting it back at this very moment not
    // to (lib/undoLock.js). That someone called it sexual is kept with it, as
    // their report goes with its chat.
    // Resolves { hidden: [{ id, roomId }], held, banned }: nothing for a
    // message without a photo.
    async holdPhoto(messageId, reporterId, reason, { lock = false } = {}) {
      const NAME = (u) => `COALESCE(NULLIF(TRIM(CONCAT_WS(' ', ${u}."firstName", ${u}."lastName")), ''), ${u}."name", ${u}."instagramHandle")`;
      const locks = `("HeldPhoto"."lockedAt" IS NULL AND $5::boolean)`;
      const returns = `("HeldPhoto"."releasedAt" IS NOT NULL AND "HeldPhoto"."unchecked")`; // it goes again
      const anew = (column) => `"${column}" = CASE WHEN ${locks} OR ${returns} THEN EXCLUDED."${column}" ELSE "HeldPhoto"."${column}" END`;
      const row = await one(
        `WITH msg AS (
           SELECT m.*, u."email", ${NAME('u')} AS "senderName", u."chatBannedAt" IS NULL AS "canPost",
                  CASE r."kind" WHEN 'EVENT' THEN COALESCE(e."title", 'Event') || ' chat' WHEN 'COMMUNITY' THEN 'Community chat'
                                WHEN 'GROUP' THEN COALESCE(r."title", 'Group chat') ELSE 'Direct message' END AS "place"
             FROM "ChatMessage" m
             JOIN "ChatRoom" r ON r."id" = m."roomId"
             LEFT JOIN "Event" e ON e."id" = r."eventId"
             LEFT JOIN "User" u ON u."id" = m."userId"
            WHERE m."id" = $1 AND m."imageUrl" IS NOT NULL
         ), hide AS (
           UPDATE "ChatMessage" c SET "deletedAt" = ${NOW} FROM msg
            WHERE c."imageUrl" = msg."imageUrl" AND c."deletedAt" IS NULL
              AND ($5::boolean OR NOT EXISTS (SELECT 1 FROM "HeldPhoto" h WHERE h."imageUrl" = msg."imageUrl" AND h."releasedAt" IS NOT NULL AND NOT h."unchecked"))
           RETURNING c."id", c."roomId"
         ), held AS (
           INSERT INTO "HeldPhoto" ("id", "imageUrl", "messageId", "hiddenIds", "roomId", "place", "senderId", "senderName", "senderEmail",
                                    "sentAt", "caption", "reporterId", "reporterName", "reason", "saidSexual", "heldAt", "lockedAt", "stoppedAt")
           SELECT $2, msg."imageUrl", msg."id", ARRAY(SELECT "id" FROM hide), msg."roomId", msg."place", msg."userId",
                  COALESCE(msg."senderName", 'A removed member'), CASE WHEN $5::boolean THEN msg."email" END, msg."createdAt", msg."body",
                  by."id", ${NAME('by')}, $4,
                  EXISTS (SELECT 1 FROM "ChatReport" r JOIN "ChatMessage" c ON c."id" = r."messageId" WHERE c."imageUrl" = msg."imageUrl" AND strpos(r."reason", $6) > 0),
                  ${NOW}, CASE WHEN $5::boolean THEN ${NOW} END, CASE WHEN $5::boolean THEN ${NOW} END
             FROM msg JOIN "User" by ON by."id" = $3
           ON CONFLICT ("imageUrl") DO UPDATE SET
             "hiddenIds" = "HeldPhoto"."hiddenIds" || EXCLUDED."hiddenIds",
             "saidSexual" = "HeldPhoto"."saidSexual" OR EXCLUDED."saidSexual",
             "lockedAt" = COALESCE("HeldPhoto"."lockedAt", EXCLUDED."lockedAt"),
             "senderEmail" = COALESCE("HeldPhoto"."senderEmail", EXCLUDED."senderEmail"),
             "stoppedAt" = CASE WHEN ${locks} OR ($5::boolean AND (SELECT "canPost" FROM msg)) THEN EXCLUDED."stoppedAt" ELSE "HeldPhoto"."stoppedAt" END,
             ${['reason', 'reporterId', 'reporterName'].map(anew).join(', ')},
             "heldAt" = CASE WHEN ${returns} THEN EXCLUDED."heldAt" ELSE "HeldPhoto"."heldAt" END,
             "triedAt" = CASE WHEN $5::boolean THEN ${NOW} ELSE "HeldPhoto"."triedAt" END,
             "releasedAt" = CASE WHEN $5::boolean OR "HeldPhoto"."unchecked" THEN NULL ELSE "HeldPhoto"."releasedAt" END
           RETURNING "id"
         ), ban AS (
           UPDATE "User" u SET "chatBannedAt" = ${NOW} FROM msg WHERE $5::boolean AND u."id" = msg."userId" AND u."chatBannedAt" IS NULL
           RETURNING u."id"
         )
         SELECT (SELECT COALESCE(json_agg(json_build_object('id', "id", 'roomId', "roomId")), '[]'::json) FROM hide) AS "hidden",
                EXISTS (SELECT 1 FROM held) AS "held", (SELECT "id" FROM ban) AS "banned"`,
        [messageId, newId(), reporterId, reason ? String(reason).slice(0, 500) : null, Boolean(lock), SEXUAL]
      );
      const again = row?.held ? await this.hideAgain(messageId, { lock }) : { hidden: [], banned: null };
      return { hidden: [...(row?.hidden || []), ...again.hidden], held: Boolean(row?.held), banned: row?.banned || again.banned };
    },

    // An admin may have put it back, and let its sender post again, at the very
    // moment it was reported. The statement above waits for them, but it chose
    // its messages before that. So a hidden photo's are looked for once more. Only
    // a `lock` stops anyone: an admin may have let them post since the last one.
    async hideAgain(messageId, { lock = false } = {}) {
      const row = await one(
        `WITH photo AS (
           SELECT h."id", h."imageUrl", h."senderId", h."stoppedAt" FROM "HeldPhoto" h JOIN "ChatMessage" m ON m."imageUrl" = h."imageUrl"
            WHERE m."id" = $1 AND h."releasedAt" IS NULL
         ), hide AS (
           UPDATE "ChatMessage" c SET "deletedAt" = ${NOW} FROM photo WHERE c."imageUrl" = photo."imageUrl" AND c."deletedAt" IS NULL
           RETURNING c."id", c."roomId"
         ), noted AS (
           UPDATE "HeldPhoto" h SET "hiddenIds" = h."hiddenIds" || ARRAY(SELECT "id" FROM hide) FROM photo
            WHERE h."id" = photo."id" AND EXISTS (SELECT 1 FROM hide)
         ), ban AS (
           UPDATE "User" u SET "chatBannedAt" = photo."stoppedAt" FROM photo
            WHERE $2::boolean AND u."id" = photo."senderId" AND u."chatBannedAt" IS NULL AND photo."stoppedAt" IS NOT NULL
           RETURNING u."id"
         )
         SELECT (SELECT COALESCE(json_agg(json_build_object('id', "id", 'roomId', "roomId")), '[]'::json) FROM hide) AS "hidden",
                (SELECT "id" FROM ban) AS "banned"`,
        [messageId, Boolean(lock)]
      );
      return { hidden: row.hidden, banned: row.banned };
    },

    // Reported, and not put back: it can't be sent again, nor can its kept copy.
    async isPhotoHeld(imageUrl) {
      return Boolean(await one(`SELECT 1 AS x FROM "HeldPhoto" WHERE ("imageUrl" = $1 OR "keptRef" = $1) AND "releasedAt" IS NULL LIMIT 1`, [imageUrl]));
    },

    async block(blockerId, blockedId) {
      await pool.query(`INSERT INTO "UserBlock" ("blockerId", "blockedId") VALUES ($1, $2) ON CONFLICT DO NOTHING`, [blockerId, blockedId]);
    },

    async unblock(blockerId, blockedId) {
      await pool.query(`DELETE FROM "UserBlock" WHERE "blockerId" = $1 AND "blockedId" = $2`, [blockerId, blockedId]);
    },

    async blockedIds(userId) {
      const { rows } = await pool.query(`SELECT "blockedId" FROM "UserBlock" WHERE "blockerId" = $1`, [userId]);
      return rows.map((r) => r.blockedId);
    },

    // Push targets for a new message, excluding the sender, muted members (unless
    // it's an announcement), anyone who blocked the sender, and people online in the room.
    // Each member's phones ({ kind: 'expo', token }) and browsers ({ kind: 'web',
    // endpoint, p256dh, auth }), under the same rules.
    async pushTargets(access, senderId, { includeMuted = false, excludeUserIds = [] } = {}) {
      // Every $n must be referenced: the pg driver rejects unused parameters.
      const isEvent = access.room.kind === 'EVENT';
      const recipients = isEvent
        ? `SELECT s."userId" FROM "EventSignup" s
            WHERE s."eventId" = $5 AND s."status" = 'CONFIRMED'`
        : access.room.kind === 'COMMUNITY'
          ? `SELECT u."id" AS "userId" FROM "User" u WHERE NOT u."isPlaceholder"`
          : `SELECT m."userId" FROM "ChatRoomMember" m WHERE m."roomId" = $1`;
      const args = [access.room.id, senderId, includeMuted, excludeUserIds];
      if (isEvent) args.push(access.room.eventId);
      const { rows } = await pool.query(
        `WITH r AS (
           SELECT r."userId"
             FROM (${recipients}) r
             LEFT JOIN "ChatRoomMember" me ON me."roomId" = $1 AND me."userId" = r."userId"
            WHERE r."userId" <> $2
              AND ($3::boolean OR COALESCE(me."muted", false) = false)
              AND NOT (r."userId" = ANY($4::text[]))
              AND NOT EXISTS (SELECT 1 FROM "UserBlock" b
                               WHERE b."blockerId" = r."userId" AND b."blockedId" = $2)
         )
         ${PUSH_TARGETS_OF('r')}`,
        args
      );
      return rows.map(shapePushTarget);
    },

    // The phones and browsers of members a new message mentions (already
    // checked: hub.checkMentions), muted or not. Never someone blocked either
    // way with the sender, or with the chat open now.
    async mentionPushTargets(userIds, senderId, { excludeUserIds = [] } = {}) {
      if (!userIds.length) return [];
      const { rows } = await pool.query(
        `WITH r AS (
           SELECT u."id" AS "userId" FROM "User" u
            WHERE u."id" = ANY($1::text[]) AND u."id" <> $2 AND NOT (u."id" = ANY($3::text[])) AND ${NOT_BLOCKED_WITH('$2')}
         )
         ${PUSH_TARGETS_OF('r')}`,
        [userIds, senderId, excludeUserIds]
      );
      return rows.map(shapePushTarget);
    },

    async adminPushTargets() {
      const { rows } = await pool.query(
        `WITH r AS (SELECT u."id" AS "userId" FROM "User" u WHERE u."role" = 'ADMIN')
         ${PUSH_TARGETS_OF('r')}`
      );
      return rows.map(shapePushTarget);
    },

    // Every browser these members have subscribed, for the website's sends
    // (none for anyone who hasn't confirmed their email).
    async webPushSubscriptions(userIds) {
      if (!userIds.length) return [];
      const { rows } = await pool.query(
        `SELECT 'web' AS "kind", w."userId", w."endpoint", w."p256dh", w."auth"
           FROM "WebPushSubscription" w JOIN "User" u ON u."id" = w."userId" AND ${EMAIL_CONFIRMED}
          WHERE w."userId" = ANY($1::text[])`,
        [userIds]
      );
      return rows.map(shapePushTarget);
    },

    // The push service said these browsers are gone (404 or 410).
    async deleteWebPushSubscriptions(endpoints) {
      if (!endpoints.length) return;
      await pool.query(`DELETE FROM "WebPushSubscription" WHERE "endpoint" = ANY($1::text[])`, [endpoints]);
    },

    // Copies to the members' in-app notification inbox (as the website does).
    async saveNotifications(userIds, { title, body, path }) {
      if (!userIds.length) return;
      await pool.query(
        `INSERT INTO "Notification" ("id", "userId", "title", "body", "path")
         SELECT 'n' || md5(random()::text || u), u, $2, $3, $4 FROM unnest($1::text[]) u`,
        [userIds, title, body, path]
      );
    },

    async adminIds() {
      const { rows } = await pool.query(`SELECT "id" FROM "User" WHERE "role" = 'ADMIN'`);
      return rows.map((r) => r.id);
    },

    async deletePushTokens(tokens) {
      if (!tokens.length) return;
      await pool.query(`DELETE FROM "PushToken" WHERE "token" = ANY($1::text[])`, [tokens]);
    }
  };
}
