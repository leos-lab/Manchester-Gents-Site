// A copy of the app's mobile/src/lib/replies.js, shared by the website chat.
// test/chatReplies.test.mjs runs the app's cases against both copies: change both together.
//
// Replies and edits in a chat: which messages offer them, and their words.
// Plain JS with no React Native imports so it can be tested in Node.
import { isPendingId } from './chatClient.js';

// The kinds the server lets you edit (chat-server/src/hub.js editMessage):
// your own text, a photo's caption, your own announcement. Never a location,
// a group event line or a deleted message.
export const EDITABLE_KINDS = ['TEXT', 'IMAGE', 'ANNOUNCEMENT'];

// The longest message the server takes (MAX_BODY).
export const MAX_BODY = 2000;

const sent = (message) => Boolean(message?.id) && !message.status && !isPendingId(message.id) && !message.deleted;

// Reply: any sent message that isn't a group event line, where you can post.
export function canReplyTo(message, room) {
  return Boolean(room?.canPost) && sent(message) && message.kind !== 'SYSTEM';
}

// Edit: your own sent text, caption or announcement, where you can post.
export function canEdit(message, myId, room) {
  return Boolean(room?.canPost) && sent(message) && Boolean(myId) && message.sender?.id === myId && EDITABLE_KINDS.includes(message.kind);
}

// Remove preview: your own message with a link card. Allowed in a chat you
// can only read (the server checks you can read it, not post).
export function canRemovePreview(message, myId) {
  return sent(message) && Boolean(myId) && message.sender?.id === myId && Boolean(message.preview);
}

// What the message box fills with to edit it (a photo's caption may be empty).
export function editText(message) {
  return message?.body || '';
}

// Whether an edit can be saved: a photo can lose its caption, text can't.
export function canSaveEdit(message, text) {
  return message?.kind === 'IMAGE' || Boolean((text || '').trim());
}

// The edit is the same words again: just leave edit mode (no request).
export function editUnchanged(message, text) {
  return (text || '').trim() === (message?.body || '').trim();
}

// The line for a refused edit, by the server's code.
export function editError(error) {
  switch (error?.code) {
    case 'empty':
      return 'A message needs some words. To take it away, delete it instead.';
    case 'too_long':
      return `Keep it under ${MAX_BODY.toLocaleString('en-GB')} characters.`;
    case 'not_editable':
      return 'This message can’t be edited any more.';
    case 'rate_limited':
      return 'You’re editing a little fast. Try again in a moment.';
    default:
      return 'Something went wrong. Try again in a moment.';
  }
}

// The line for a link card that couldn't be removed.
export function removePreviewError(error) {
  if (error?.code === 'not_found') return 'That message has been deleted.';
  if (error?.code === 'forbidden') return 'Only the person who sent it can remove its preview.';
  return 'Something went wrong. Try again in a moment.';
}

// "Replying to Sam" ("yourself" for your own; a member who's left has no name).
export function replyingTo(message, myId) {
  if (message?.sender?.id && message.sender.id === myId) return 'Replying to yourself';
  return `Replying to ${message?.sender?.name || 'a former member'}`;
}

// A message's first line, for the strip above the message box: its words
// (a photo's caption), else "Photo" or "Location".
export function firstLine(message) {
  const text = (message?.body || '').split('\n').find((line) => line.trim());
  if (text) return text.trim();
  if (message?.kind === 'LOCATION' || message?.location) return message?.location?.name ? `Location: ${message.location.name}` : 'Location';
  if (message?.kind === 'IMAGE' || message?.imageUrl || message?.localUri) return 'Photo';
  return '';
}

// What a quote in a bubble says (`replyTo` from the server):
//   { hidden, label, name, text, photo, location }
// hidden quotes (deleted, blocked) show only `label` and can't be opened
// when blocked.
export function quoteContent(replyTo) {
  if (!replyTo) return null;
  if (replyTo.blocked) return { hidden: true, label: 'Message from someone you’ve blocked', tappable: false };
  if (replyTo.deleted) return { hidden: true, label: 'Message deleted', tappable: true };
  const name = replyTo.sender?.name || 'Former member';
  if (replyTo.kind === 'LOCATION') return { hidden: false, name, text: 'Location', location: true, tappable: true };
  const photo = Boolean(replyTo.imageUrl) || replyTo.kind === 'IMAGE';
  return { hidden: false, name, text: replyTo.text || (photo ? 'Photo' : ''), photo, tappable: true };
}

// What VoiceOver and TalkBack read for a quote.
export function quoteLabel(replyTo) {
  const content = quoteContent(replyTo);
  if (!content) return '';
  if (content.hidden) return `Reply to: ${content.label}`;
  return `Reply to ${content.name}: ${content.text}`;
}

// How many pages of older messages a jump to a quoted message loads before
// giving up ("Couldn’t find that message").
export const JUMP_PAGES = 5;
