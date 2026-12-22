'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Section from '@/components/ui/Section';
import KeyValue from '@/components/ui/KeyValue';
import TextLink from '@/components/ui/TextLink';
import FormMessage from '@/components/ui/FormMessage';
import Field from '@/components/ui/Field';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import { buttonClass } from '@/components/ui/Button';
import { friendlyError } from '@/lib/friendlyError';
import styles from './profile.module.css';
import { getDisplayName } from '@/lib/displayName';
import { REFERENCE_PHOTO_NOTE } from '@/lib/consentContent';
import ProfileForm from '../ProfileForm';
import ChangeEmailForm from '../ChangeEmailForm';
import { verifyEmailHref } from '@/lib/emailCheck';

// "Private details": what only the member and the organisers see, read as a
// list. Each "Change" opens that one detail in place (the existing details
// form and PATCH /api/profile); the email address has its own form, and the
// new address has to be confirmed. Instagram can't be changed here.
export default function ProfileDetails({ user }) {
  const router = useRouter();
  const { update: updateSession } = useSession();
  const [editing, setEditing] = useState(null); // 'name' | 'email' | 'phone' | 'contact' | 'photo' | null
  // The detail just saved: "Saved." shows on its own row, not at the foot.
  const [savedGroup, setSavedGroup] = useState(null);
  const returnTo = useRef(null);
  const openRef = useRef(null);
  // Opening a detail moves focus to its first field.
  useEffect(() => {
    if (!editing) return;
    const first = openRef.current?.querySelector('input:not([type="hidden"]):not([disabled]), textarea, select, button');
    first?.focus();
  }, [editing]);

  const fullName = [user.firstName, user.lastName].map((part) => part?.trim()).filter(Boolean).join(' ');
  const shownAs = getDisplayName(user);
  const hasInstagram = Boolean(user.instagramHandle && !user.instagramHandle.startsWith('noinsta_'));

  const change = (group, label) => (
    <TextLink
      tone="gold"
      onClick={(event) => {
        returnTo.current = event.currentTarget;
        setSavedGroup(null);
        setEditing(group);
      }}
      aria-label={`${label} ${group === 'photo' ? 'your reference photo' : `your ${group === 'contact' ? 'other way to reach you' : group}`}`}
    >
      {label}
    </TextLink>
  );
  const close = ({ saved }) => {
    setSavedGroup(saved ? editing : null);
    setEditing(null);
    requestAnimationFrame(() => returnTo.current?.focus?.());
  };
  // A changed address isn't confirmed yet: on to "Check your email".
  const emailDone = async (email) => {
    if (!email) return close({ saved: false });
    await updateSession().catch(() => null);
    router.push(verifyEmailHref('/profile'));
  };
  const form = (group) =>
    editing === group ? (
      <div ref={openRef}>
        <ProfileForm user={user} only={group} onDone={close} />
      </div>
    ) : null;
  // "Saved." under the row's value, keeping the value and its Change link.
  const noteFor = (group, note = null) =>
    savedGroup === group ? (
      <span role="status">
        Saved.{note ? ` ${note}` : ''}
      </span>
    ) : (
      note
    );

  return (
    <>
    <Section id="your-name" title="Your name on the site" intro="Members see this on your profile and next to your messages.">
      <NameShownRow user={user} />
    </Section>
    <Section id="private-details" title="Private details" intro="Only the organisers see these, to reach you about a night.">
      <KeyValue
        label="Private details"
        rows={[
          {
            key: 'name',
            label: 'Name',
            value: fullName,
            note: noteFor('name', fullName && shownAs && shownAs !== fullName ? `Members see you as ${shownAs}.` : null),
            action: change('name', 'Change'),
            open: form('name')
          },
          {
            key: 'email',
            label: 'Email',
            value: user.email,
            action: change('email', 'Change'),
            open: editing === 'email' ? <ChangeEmailForm onDone={emailDone} /> : null
          },
          { key: 'instagram', label: 'Instagram', value: hasInstagram ? `@${user.instagramHandle}` : null },
          { key: 'phone', label: 'Phone', value: user.phoneNumber?.trim(), note: noteFor('phone'), action: change('phone', user.phoneNumber?.trim() ? 'Change' : 'Add'), open: form('phone') },
          {
            key: 'contact',
            label: 'Other way to reach you',
            value: user.preferredContactMethod?.trim(),
            note: noteFor('contact'),
            action: change('contact', user.preferredContactMethod?.trim() ? 'Change' : 'Add'),
            open: form('contact')
          },
          {
            key: 'photo',
            label: 'Reference photo',
            value: user.profilePhotoUrl ? REFERENCE_PHOTO_NOTE : null,
            note: noteFor('photo', user.profilePhotoUrl ? null : REFERENCE_PHOTO_NOTE),
            action: change('photo', user.profilePhotoUrl ? 'Replace' : 'Add'),
            open: form('photo')
          }
        ]}
      />
    </Section>
    </>
  );
}

// "Show my full name to members": saved straight away (PATCH /api/v1/me).
// Off needs a name to show instead, so turning it off without one asks for
// it first.
function NameShownRow({ user }) {
  const router = useRouter();
  const fullName = [user.firstName, user.lastName].map((part) => part?.trim()).filter(Boolean).join(' ');
  const [on, setOn] = useState(user.shareFirstName !== false);
  const [preferred, setPreferred] = useState(user.preferredName || '');
  const [savedPreferred, setSavedPreferred] = useState(user.preferredName || '');
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (asking) document.getElementById('name-shown')?.focus();
  }, [asking]);

  const save = async (body) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'That didn’t save. Try again.');
      router.refresh();
      return true;
    } catch (err) {
      setError(friendlyError(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const change = async (next) => {
    if (!next) {
      if (!savedPreferred.trim()) {
        setAsking(true);
        return;
      }
      setOn(false);
      if (!(await save({ shareFirstName: false }))) setOn(true);
      return;
    }
    setAsking(false);
    setOn(true);
    if (!(await save({ shareFirstName: true }))) setOn(false);
  };

  const savePreferred = async (event) => {
    event.preventDefault();
    const name = preferred.trim();
    if (!name) return setError('Add the name members should see.');
    if (await save({ shareFirstName: false, preferredName: name })) {
      setSavedPreferred(name);
      setOn(false);
      setAsking(false);
    }
  };

  const shown = on ? fullName || savedPreferred : savedPreferred;
  return (
    <>
      <SettingRow
        title="Show my full name to members"
        control={<Switch checked={on && !asking} onChange={change} disabled={saving} label="Show my full name to members" />}
      >
        {shown ? `Members see you as ${shown}.` : null}
      </SettingRow>
      {asking || !on ? (
        <form onSubmit={savePreferred} className={styles.nameForm}>
          <Field
            id="name-shown"
            label="The name members see"
            hint={asking ? 'Add it, then save, and members won’t see your full name.' : undefined}
            value={preferred}
            maxLength={60}
            onChange={(e) => {
              setError(null);
              setPreferred(e.target.value);
            }}
          />
          <div className={styles.buttons}>
            <button type="submit" className={buttonClass({ size: 'sm' })} disabled={saving || !preferred.trim() || (!asking && preferred.trim() === savedPreferred)}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            {asking ? (
              <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={() => setAsking(false)} disabled={saving}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
      <FormMessage tone="error">{error}</FormMessage>
    </>
  );
}
