// A copy of the app's mobile/src/lib/useMentionPeople.js, shared by the website chat.
// test/chatMentions.test.mjs runs the app's cases against both copies: change both together.
//
import { useEffect, useRef, useState } from 'react';
import { foldName, knownAnswer, matching, PICKER_ROWS } from './chatMentions';

const TYPING_PAUSE_MS = 120;

// The people to offer for the "@…" being typed (at most PICKER_ROWS), asked of
// the chat server as you type. Answers are kept while the same "@" is being
// written, and narrowed here where they can be. None from a server that
// doesn't know the request, or while offline.
//   query  what's typed after the "@", or null when nothing is
export function useMentionPeople({ client, roomId, query }) {
  const answers = useRef(new Map());
  const [people, setPeople] = useState([]);
  const open = query !== null;
  useEffect(() => {
    answers.current = new Map();
    setPeople([]);
  }, [client, roomId, open]);
  useEffect(() => {
    if (query === null || !client || !roomId) return undefined;
    const known = knownAnswer(answers.current, query);
    if (known) {
      setPeople(known);
      return undefined;
    }
    const kept = answers.current;
    let cancelled = false;
    const timer = setTimeout(
      () =>
        client
          .mentionCandidates(roomId, query)
          .then((found) => {
            kept.set(foldName(query), found);
            if (!cancelled) setPeople(found);
          })
          .catch((error) => {
            // An older server: nobody matches anything, so it's asked once.
            if (error?.code === 'unknown_type') kept.set('', []);
            if (!cancelled) setPeople([]);
          }),
      query ? TYPING_PAUSE_MS : 0
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, roomId, query]);
  // Only those who match what's typed now, while a newer answer is coming.
  return open ? matching(people, query).slice(0, PICKER_ROWS) : [];
}
