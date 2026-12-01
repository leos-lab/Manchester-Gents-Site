'use client';

import { useRef, useState } from 'react';
import Section from '@/components/ui/Section';
import KeyValue from '@/components/ui/KeyValue';
import TextLink from '@/components/ui/TextLink';
import FormMessage from '@/components/ui/FormMessage';
import { getDisplayName } from '@/lib/displayName';
import ProfileForm from '../ProfileForm';

// "Private details": what only the member and the organisers see, read as a
// list. Each "Change" opens that one detail in place (the existing details
// form and PATCH /api/profile). Email and Instagram can't be changed here.
export default function ProfileDetails({ user }) {
  const [editing, setEditing] = useState(null); // 'name' | 'phone' | 'contact' | 'photo' | null
  const [status, setStatus] = useState(null);
  const returnTo = useRef(null);

  const fullName = [user.firstName, user.lastName].map((part) => part?.trim()).filter(Boolean).join(' ');
  const shownAs = getDisplayName(user);
  const hasInstagram = Boolean(user.instagramHandle && !user.instagramHandle.startsWith('noinsta_'));

  const change = (group, label) => (
    <TextLink
      tone="gold"
      onClick={(event) => {
        returnTo.current = event.currentTarget;
        setStatus(null);
        setEditing(group);
      }}
      aria-label={`${label} ${group === 'photo' ? 'your reference photo' : `your ${group === 'contact' ? 'other way to reach you' : group}`}`}
    >
      {label}
    </TextLink>
  );
  const close = ({ saved }) => {
    setEditing(null);
    setStatus(saved ? 'Saved.' : null);
    requestAnimationFrame(() => returnTo.current?.focus?.());
  };
  const form = (group) => (editing === group ? <ProfileForm user={user} only={group} onDone={close} /> : null);

  return (
    <Section id="private-details" title="Private details" intro="Only the organisers see these, to reach you about a night.">
      <KeyValue
        label="Private details"
        rows={[
          {
            key: 'name',
            label: 'Name',
            value: fullName,
            note: fullName && shownAs && shownAs !== fullName ? `Members see you as ${shownAs}.` : null,
            action: change('name', 'Change'),
            open: form('name')
          },
          { key: 'email', label: 'Email', value: user.email },
          { key: 'instagram', label: 'Instagram', value: hasInstagram ? `@${user.instagramHandle}` : null },
          { key: 'phone', label: 'Phone', value: user.phoneNumber?.trim(), action: change('phone', user.phoneNumber?.trim() ? 'Change' : 'Add'), open: form('phone') },
          {
            key: 'contact',
            label: 'Other way to reach you',
            value: user.preferredContactMethod?.trim(),
            action: change('contact', user.preferredContactMethod?.trim() ? 'Change' : 'Add'),
            open: form('contact')
          },
          {
            key: 'photo',
            label: 'Reference photo',
            value: user.profilePhotoUrl
              ? 'A clear photo that shows your face, or something that makes you easy to recognise. Only the team sees it.'
              : null,
            note: user.profilePhotoUrl ? null : 'A clear photo that shows your face, or something that makes you easy to recognise. Suit optional. Only the team sees it.',
            action: change('photo', user.profilePhotoUrl ? 'Replace' : 'Add'),
            open: form('photo')
          }
        ]}
      />
      <FormMessage>{status}</FormMessage>
    </Section>
  );
}
