import { EMAIL_UNVERIFIED } from './emailCheck.js';

// The website chat asking the website for its chat token
// (app/api/v1/chat/token). Apart from React, so it can be tested in Node.

// With no answer in this long, it counts as failed (and is tried again). Less
// than the 10 seconds the chat server gives a connection to send its token.
export const ANSWER_MS = 8_000;

// { token, chatUrl }, or { signedOut: true, unverified } when that's what the
// website says: a 401, or its 403 for an address that isn't confirmed.
// Anything else (no network, a 502 while the site restarts, a 503 while
// its database is away, a Wi-Fi sign-in page) throws, and means nothing about the member: try again.
export async function askChatToken(fetchImpl = fetch) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ANSWER_MS) : undefined;
  const res = await fetchImpl('/api/v1/chat/token', { cache: 'no-store', signal });
  if (res.status === 401) return { signedOut: true, unverified: false };
  const reply = await res.json();
  if (res.status === 403 && reply.code === EMAIL_UNVERIFIED) return { signedOut: true, unverified: true };
  if (!res.ok || !reply.token) throw new Error(`No chat token (${res.status}).`);
  return { token: reply.token, chatUrl: reply.chatUrl || null };
}

// Asks until there's an answer, further apart each time (as chatClient.js
// reconnects, with the same spread). now(): the tab is back, or the browser online, so ask at once.
const WAITS_MS = [500, 1000, 2000, 5000, 10000, 20000];
export function untilAnswered(ask, { onAnswer, onFail = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id), random = Math.random }) {
  let tries = 0;
  let timer = null;
  let asking = false;
  let over = false;
  const go = async () => {
    if (over || asking) return;
    clearTimer(timer);
    asking = true;
    let answer = null;
    try {
      answer = await ask();
    } catch {
      // asked again below
    }
    asking = false;
    if (over) return;
    if (answer) {
      over = true;
      onAnswer(answer);
      return;
    }
    onFail();
    timer = setTimer(go, Math.round(WAITS_MS[Math.min(tries, WAITS_MS.length - 1)] * (0.5 + random())));
    tries += 1;
  };
  go();
  return {
    now() {
      tries = 0;
      go();
    },
    stop() {
      over = true;
      clearTimer(timer);
    }
  };
}
