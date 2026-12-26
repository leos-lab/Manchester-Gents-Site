'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import SettingRow from '@/components/ui/SettingRow';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { fullDate, ago } from '@/lib/adminTime';
import { call } from './request';
import a from './admin.module.css';
import styles from './MemberActions.module.css';
import { friendlyError } from '@/lib/friendlyError';

const PLATFORM = { IOS: 'iPhone', ANDROID: 'Android' };

// The admin actions on one member, each a sentence with one button: unblock
// (only someone who's said they're under 18), reset link, app access, chat ban,
// admin role, placeholder, remove.
// member { id, name, firstName, isPlaceholder, isAdmin, chatBannedAt, under18At,
//          betaApprovedAt, betaRequest { id, platform, createdAt } | null,
//          reportedThisWeek, isSelf }
export default function MemberActions({ member }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [link, setLink] = useState(null);
  const [copied, setCopied] = useState(false);
  const [dialog, confirm] = useConfirm();
  const n = member.firstName;

  async function run(key, fn, ask) {
    if (ask && !(await confirm(ask))) return;
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await fn();
      // Approved, but the mail server refused the address: say so.
      if (result?.notice) setNotice(result.notice);
      router.refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const makeLink = () =>
    run('reset', async () => {
      setLink(await call(`/api/admin/members/${member.id}/reset-link`, { method: 'POST' }));
      setCopied(false);
    });

  const rows = [];

  // First: until then they can't sign in at all (lib/adultsOnly.js).
  if (member.under18At) {
    rows.push(
      <SettingRow
        key="under18"
        stack
        control={
          <Button
            variant="ghost"
            size="xs"
            disabled={Boolean(busy)}
            onClick={() =>
              run('under18', () => call(`/api/admin/members/${member.id}/under-18`, { method: 'DELETE' }), {
                title: `Unblock ${n}?`,
                body: `Only if you’re sure ${n} is 18 or over. ${n} can sign in again, and is asked again when they do.`,
                action: `Unblock ${n}`
              })
            }
          >
            Unblock {n}
          </Button>
        }
      >
        {n} told us they’re under 18 on {fullDate(member.under18At)}, so their account is blocked and they can’t sign in. If that was a mistake, you can unblock it.
      </SettingRow>
    );
  }

  if (!member.isPlaceholder) {
    rows.push(
      <SettingRow
        key="reset"
        stack
        control={
          <Button variant="ghost" size="xs" onClick={makeLink} disabled={Boolean(busy)}>
            {busy === 'reset' ? 'Making a link…' : link ? 'Make a new link' : 'Make a reset link'}
          </Button>
        }
      >
        If {n}’s password emails aren’t arriving, make a reset link and send it to him yourself.
        {link ? (
          <span className={styles.link}>
            <input readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Password reset link" />
            <TextLink
              onClick={async () => {
                await navigator.clipboard.writeText(link.url);
                setCopied(true);
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </TextLink>
            <span className={styles.small}>Works until {fullDate(link.expiresAt)}. Making a new link cancels this one.</span>
          </span>
        ) : null}
      </SettingRow>
    );

    if (member.betaRequest) {
      const req = member.betaRequest;
      rows.push(
        <SettingRow
          key="app"
          stack
          control={
            <>
              <Button
                size="xs"
                disabled={Boolean(busy)}
                onClick={() => run('app', () => call(`/api/v1/admin/beta-requests/${req.id}`, { method: 'POST', body: { action: 'approve' } }))}
              >
                {busy === 'app' ? 'Approving…' : `Approve ${n}`}
              </Button>
              <TextLink
                disabled={Boolean(busy)}
                onClick={() => run('decline', () => call(`/api/v1/admin/beta-requests/${req.id}`, { method: 'POST', body: { action: 'decline' } }))}
              >
                Decline
              </TextLink>
            </>
          }
        >
          {n} asked for {PLATFORM[req.platform]} access {ago(req.createdAt)}. Approving emails him the install steps.
        </SettingRow>
      );
    } else {
      rows.push(
        <SettingRow
          key="app"
          stack
          control={
            member.betaApprovedAt ? (
              <Button
                variant="ghost"
                size="xs"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('app', () => call(`/api/v1/admin/members/${member.id}`, { method: 'PATCH', body: { appAccess: false } }), {
                    title: `Take away ${n}’s app access?`,
                    body: `${n} won’t be able to use the test app or the test site until an admin approves him again.`,
                    action: `Remove ${n}’s access`,
                    danger: true
                  })
                }
              >
                Remove {n}’s access
              </Button>
            ) : (
              <Button variant="ghost" size="xs" disabled={Boolean(busy)} onClick={() => run('app', () => call(`/api/v1/admin/members/${member.id}`, { method: 'PATCH', body: { appAccess: true } }))}>
                Give {n} app access
              </Button>
            )
          }
        >
          {member.betaApprovedAt ? `${n} has app access, approved on ${fullDate(member.betaApprovedAt)}.` : `${n} doesn’t have app access. He can ask for it on Get the app, or you can give it now.`}
        </SettingRow>
      );
    }

    rows.push(
      <SettingRow
        key="chat"
        stack
        control={
          member.chatBannedAt ? (
            <Button variant="ghost" size="xs" disabled={Boolean(busy)} onClick={() => run('chat', () => call(`/api/admin/members/${member.id}/chat-ban`, { method: 'DELETE' }))}>
              Let {n} post again
            </Button>
          ) : (
            <Button
              variant="danger"
              size="xs"
              disabled={Boolean(busy) || member.isSelf}
              onClick={() =>
                run('chat', () => call(`/api/admin/members/${member.id}/chat-ban`, { method: 'POST' }), {
                  title: `Stop ${n} posting in chats?`,
                  body: `${n} won’t be able to post in any chat until you let him again. He can still read them and come to nights.`,
                  action: `Stop ${n} posting`,
                  danger: true
                })
              }
            >
              Stop {n} posting
            </Button>
          )
        }
      >
        {member.chatBannedAt
          ? `${n} can’t post in any chat, since ${fullDate(member.chatBannedAt)}. He can still read them and come to nights.`
          : `${n} can post in every chat.${member.reportedThisWeek ? ` ${member.reportedThisWeek === 1 ? 'One of his messages was' : `${member.reportedThisWeek} of his messages were`} reported this week.` : ''}`}
      </SettingRow>
    );

    rows.push(
      <SettingRow
        key="role"
        stack
        control={
          member.isAdmin ? (
            member.isSelf ? null : (
              <Button
                variant="ghost"
                size="xs"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('role', () => call(`/api/v1/admin/members/${member.id}`, { method: 'PATCH', body: { role: 'MEMBER' } }), {
                    title: `Remove ${n} as an admin?`,
                    body: `${n} goes back to being a member: no admin pages, on the site or in the app.`,
                    action: `Remove ${n} as an admin`,
                    danger: true
                  })
                }
              >
                Remove {n} as an admin
              </Button>
            )
          ) : (
            <Button
              variant="ghost"
              size="xs"
              disabled={Boolean(busy)}
              onClick={() =>
                run('role', () => call(`/api/v1/admin/members/${member.id}`, { method: 'PATCH', body: { role: 'ADMIN' } }), {
                  title: `Make ${n} an admin?`,
                  body: `${n} will be able to do everything you can: guest lists, members, photos, messages, chat reports and settings, on the site and in the app.`,
                  action: `Make ${n} an admin`
                })
              }
            >
              Make {n} an admin
            </Button>
          )
        }
      >
        {member.isAdmin ? (member.isSelf ? 'You’re an admin. Another admin can remove your admin role.' : `${n} is an admin.`) : `${n} is a member.`}
      </SettingRow>
    );
  }

  rows.push(
    <SettingRow
      key="placeholder"
      stack
      control={
        <Button
          variant="ghost"
          size="xs"
          disabled={Boolean(busy) || member.isSelf}
          onClick={() =>
            run('placeholder', () => call(`/api/admin/members/${member.id}`, { method: 'PATCH', body: { isPlaceholder: !member.isPlaceholder } }), {
              title: member.isPlaceholder ? `Make ${n} a full member?` : `Mark ${n} as not signed up yet?`,
              body: member.isPlaceholder
                ? `Only do this if ${n} really has an account. Normally a profile we added becomes a full member when he signs up with the same handle.`
                : `Profiles we added for people not signed up yet can’t sign in, and don’t get emails or reminders.`,
              action: member.isPlaceholder ? `Make ${n} a full member` : `Mark ${n} as not signed up yet`
            })
          }
        >
          {member.isPlaceholder ? `Make ${n} a full member` : `Mark ${n} as not signed up yet`}
        </Button>
      }
    >
      {member.isPlaceholder
        ? `We added ${n}’s profile from Instagram before he signed up. He becomes a full member when he signs up with the same handle.`
        : `${n} signed up himself. Profiles we add are for people not signed up yet.`}
    </SettingRow>
  );

  if (!member.isSelf) {
    rows.push(
      <SettingRow
        key="remove"
        stack
        control={
          <Button
            variant="danger"
            size="xs"
            disabled={Boolean(busy)}
            onClick={async () => {
              const ok = await confirm({
                title: `Remove ${member.name}?`,
                body: `${n}’s account, their places on guest lists, and their profile and reference photos are deleted. Their chat messages stay, without a name. This can’t be undone.`,
                action: `Remove ${n}`,
                danger: true
              });
              if (!ok) return;
              setBusy('remove');
              try {
                await call(`/api/admin/members/${member.id}`, { method: 'DELETE' });
                router.push('/admin/members');
              } catch (e) {
                setError(friendlyError(e));
                setBusy(null);
              }
            }}
          >
            Remove {n}
          </Button>
        }
      >
        Remove {n}’s account and their photos. This can’t be undone.
      </SettingRow>
    );
  }

  return (
    <div className={styles.actions}>
      {rows}
      {error ? (
        <p className={a.error} role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className={a.status} role="status">
          {notice}
        </p>
      ) : null}
      {dialog}
    </div>
  );
}
