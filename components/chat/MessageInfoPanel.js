'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import UiAvatar from '@/components/ui/Avatar';
import { infoRefresher, reactionError } from '@/lib/chatReactions';
import { loadMessageInfo } from '@/lib/chatMessageInfo';
import { readAtLabel } from '@/lib/chatReceipts';
import { ReactionList } from './Reactions';
import styles from './ChatApp.module.css';

// Message info, as the app's app/message-info.js: what's known about one
// message, in sections. Opened from the read receipt under your latest
// message, Info in your own message's menu, or a reaction pill (scrolled to
// the reactions, `section: 'reactions'`).
//
// On a computer it's a panel beside the conversation (a non-modal dialog);
// on a phone (`sheet`) a modal sheet along the bottom. Focus moves into it,
// Escape (or the backdrop, on a phone) closes it, and ChatApp gives focus
// back to whatever opened it.
//
// Your own message: one `message_info` request gives who has read it (with
// when, newest first), who hasn't yet (groups and event chats; null in the
// community chat, so not shown) and the reactions. The read lists show only
// when `receipts` (receipts apply to the message: after the launch, not a
// blocked DM, and your receipts are on). Someone else's message: the
// reactions only (the server refuses `message_info` for it).
const SECTIONS = [
  { key: 'readBy', show: (info, ctx) => ctx.receipts && Boolean(info.readBy), Component: ReadBySection },
  { key: 'notYet', show: (info, ctx) => ctx.receipts && Boolean(info.notYet?.length), Component: NotYetSection },
  { key: 'reactions', show: () => true, Component: ReactionsSection }
];

// One request for everything shown (lib/chatMessageInfo.js): the reactions
// alone if it isn't yours after all, or the chat server is an older one.
const load = loadMessageInfo;

const personKey = (person, i) => person.user?.id ?? `former-${i}`;

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

//   client, messageId, roomId, roomKind, myId
//   mine          your own message (asks for message_info)
//   receipts      the read lists apply (see above)
//   section       'reactions' to start at the reactions
//   onRemoveReaction  takes your reaction off through the chat (so its pill
//                 changes too); resolves true if the server took it. Null
//                 where you can't react.
//   sheet         a modal sheet (phones) rather than the side panel
//   onClose
export default function MessageInfoPanel({ client, messageId, roomId, roomKind, myId, mine, receipts, section, onRemoveReaction, sheet, onClose }) {
  const dialogRef = useRef(null);
  const headingRef = useRef(null);
  const bodyRef = useRef(null);
  const titleId = useId();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const mounted = useRef(true);
  const asked = useRef(0);
  const scrolled = useRef(false);
  const context = { receipts: Boolean(mine && receipts), kind: roomKind };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The latest answer wins: an older request that comes back late is dropped.
  const refresh = useCallback(async () => {
    if (!client || !messageId) return null;
    const ask = ++asked.current;
    try {
      const next = await load(client, messageId, mine);
      if (!mounted.current || ask !== asked.current) return null;
      setInfo(next);
      setError(null);
      return next;
    } catch (e) {
      if (mounted.current && ask === asked.current) setError(e);
      return null;
    }
  }, [client, messageId, mine]);

  // Another message: "Loading…" until its own answer comes.
  useEffect(() => {
    setInfo(null);
    setError(null);
    scrolled.current = false;
    refresh();
  }, [refresh]);

  // Live: someone reacts (or takes one off), someone's read moves in this
  // chat, or the chat re-joins, while this is open. They come in bursts, so at most one request
  // every two seconds (infoRefresher in lib/chatReactions.js).
  useEffect(() => {
    if (!client) return undefined;
    const refresher = infoRefresher(refresh);
    const offs = [
      client.on('reaction', (event) => event.messageId === messageId && refresher.poke()),
      client.on('read_state', (event) => mine && event.roomId === roomId && refresher.poke()),
      // Back online, or the tab back after a while hidden (out of the room
      // meanwhile): whatever changed is fetched again.
      client.on('rejoined', (reply) => reply.roomId === roomId && refresher.poke())
    ];
    return () => {
      offs.forEach((off) => off());
      refresher.cancel();
    };
  }, [client, messageId, roomId, mine, refresh]);

  // Opened again on another section of the same message (a reaction pill
  // after Info): scroll to it once more.
  useEffect(() => {
    scrolled.current = false;
  }, [section]);

  // Open it (a sheet is modal), and put focus on its heading.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (!dialog.open) {
      if (sheet) dialog.showModal();
      else dialog.show();
    }
    headingRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [sheet]);

  const shown = info ? SECTIONS.filter((s) => s.show(info, context)) : [];

  // Opened from a pill: once loaded, scroll to the reactions (unless they're
  // the first thing anyway).
  useEffect(() => {
    if (!info || scrolled.current || !section || shown[0]?.key === section) return;
    scrolled.current = true;
    // The body is positioned, so a section's offsetTop is from its top.
    const target = bodyRef.current?.querySelector(`[data-section="${section}"]`);
    if (target && bodyRef.current) bodyRef.current.scrollTop = target.offsetTop;
  });

  return (
    <dialog
      ref={dialogRef}
      className={styles.messageInfo}
      data-sheet={sheet ? 'true' : undefined}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Closed by the browser itself (a close request it handles): the chat
      // follows. Not when it's open again (React's development re-run of the
      // effect above closes and reopens it).
      onClose={(e) => mounted.current && !e.currentTarget.open && onClose()}
      onKeyDown={(e) => {
        // A side panel isn't modal, so the browser doesn't close it on Escape.
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
      // A click on the backdrop (the dialog itself, outside its panel) closes it.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={styles.messageInfoPanel}>
        <div className={styles.messageInfoHead}>
          <h2 id={titleId} ref={headingRef} tabIndex={-1}>
            Message info
          </h2>
          <button type="button" className={styles.stripCancel} onClick={onClose} aria-label="Close message info" title="Close">
            <CloseIcon />
          </button>
        </div>
        <div className={styles.messageInfoBody} ref={bodyRef}>
          {error ? (
            <div className={styles.messageInfoNote} role="alert">
              <p>
                <b>{error.code === 'not_found' ? 'Couldn’t find that message' : 'Couldn’t load message info'}</b>
              </p>
              {error.code === 'not_found' ? null : <p>{reactionError(error)}</p>}
            </div>
          ) : !info ? (
            <p className={styles.messageInfoNote}>Loading…</p>
          ) : (
            shown.map(({ key, Component }) => (
              <section key={key} data-section={key} className={styles.infoSection}>
                <Component
                  info={info}
                  refresh={refresh}
                  myId={myId}
                  context={context}
                  onRemoveReaction={onRemoveReaction}
                  onlySection={shown.length === 1}
                  onClose={onClose}
                />
              </section>
            ))
          )}
        </div>
      </div>
    </dialog>
  );
}

function Person({ person, subtitle }) {
  return (
    <li className={styles.infoPerson}>
      <UiAvatar src={person.user?.photoUrl} name={person.user?.name || 'Former member'} size={36} />
      <span className={styles.whoName2}>
        {person.user?.name || 'Former member'}
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
    </li>
  );
}

// Who has read it, newest first, with when ("Today, 9.41pm"). "Seen by" in
// the community chat, as the line under the message says.
function ReadBySection({ info, context }) {
  const now = new Date();
  const people = info.readBy || [];
  return (
    <>
      <h3>{context.kind === 'COMMUNITY' ? 'Seen by' : 'Read by'}</h3>
      {people.length ? (
        <ul className={styles.infoPeople}>
          {people.map((person, i) => (
            <Person key={personKey(person, i)} person={person} subtitle={readAtLabel(person.at, now)} />
          ))}
        </ul>
      ) : (
        <p className={styles.messageInfoNote}>No one yet.</p>
      )}
    </>
  );
}

// Who could read it but hasn't yet (groups and event chats only).
function NotYetSection({ info }) {
  return (
    <>
      <h3>Not read yet</h3>
      <ul className={styles.infoPeople}>
        {info.notYet.map((person, i) => (
          <Person key={personKey(person, i)} person={person} />
        ))}
      </ul>
    </>
  );
}

// Who reacted with what. Taking yours off goes through the open chat, so the
// bubble's pill changes at once (and is put back if the server says no);
// then this list asks the server what's true rather than assuming it went
// (it may have been refused, or already gone). The last reaction gone, with
// nothing else to show: it closes.
function ReactionsSection({ info, refresh, myId, onRemoveReaction, onlySection, onClose }) {
  const [removing, setRemoving] = useState(false);
  const people = info.reactions || [];
  const remove = async () => {
    if (removing || !onRemoveReaction) return;
    setRemoving(true);
    try {
      await onRemoveReaction();
      const next = await refresh();
      if (onlySection && next && !next.reactions?.length) onClose();
    } finally {
      setRemoving(false);
    }
  };
  return (
    <>
      <h3>Reactions</h3>
      {people.length ? (
        <div className={styles.infoReactions}>
          <ReactionList people={people} myId={myId} onRemove={onRemoveReaction ? remove : null} removing={removing} />
        </div>
      ) : (
        <p className={styles.messageInfoNote}>No reactions yet.</p>
      )}
    </>
  );
}
