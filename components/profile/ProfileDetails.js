'use client';

import { useRef, useState } from 'react';
import ProfileForm from '../ProfileForm';
import ui from './profile.module.css';

const notAdded = <span className={ui.muted}>Not added</span>;

// "Your details": private facts (only the member and admins see them), with
// the edit form opening in place.
export default function ProfileDetails({ user }) {
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState(null);
  const editButton = useRef(null);

  const fullName = [user.firstName, user.lastName].map((part) => part?.trim()).filter(Boolean).join(' ');
  const nameNote = user.shareFirstName === false
    ? user.preferredName
      ? `shown to members as ${user.preferredName}`
      : 'first name kept private'
    : 'first name shared';
  const hasInstagram = Boolean(user.instagramHandle && !user.instagramHandle.startsWith('noinsta_'));

  const open = () => {
    setStatus(null);
    setEditing(true);
  };
  const close = ({ saved }) => {
    setEditing(false);
    setStatus(saved ? 'Your details are saved.' : null);
    requestAnimationFrame(() => editButton.current?.focus());
  };

  return (
    <section className={ui.section} aria-labelledby="your-details">
      <h2 id="your-details" className={ui.sectionTitle}>
        Your details <span className={ui.sectionNote}>only you and admins see these</span>
      </h2>
      {editing ? (
        <ProfileForm user={user} onDone={close} />
      ) : (
        <>
          <dl className={ui.facts}>
            <dt>Name</dt>
            <dd>{fullName ? `${fullName} (${nameNote})` : notAdded}</dd>
            <dt>Email</dt>
            <dd>{user.email}</dd>
            <dt>Instagram</dt>
            <dd>{hasInstagram ? `@${user.instagramHandle}` : notAdded}</dd>
            <dt>Phone</dt>
            <dd>{user.phoneNumber?.trim() || notAdded}</dd>
            <dt>Preferred contact</dt>
            <dd>{user.preferredContactMethod?.trim() || notAdded}</dd>
            <dt>Reference photo</dt>
            <dd>
              {user.profilePhotoUrl ? 'Added (private)' : notAdded}
              {' · '}
              <button type="button" className={ui.textButton} onClick={open}>
                {user.profilePhotoUrl ? 'Replace' : 'Add'}
              </button>
            </dd>
          </dl>
          <p className={ui.hint} style={{ marginTop: '0.75rem', maxWidth: '40rem' }}>
            Your reference photo shows your face, or something that makes you easy to recognise. The team uses it if there’s a question about a photo or a review. Only the team can see it.
          </p>
          <div className={ui.row} style={{ marginTop: '1rem' }}>
            <button type="button" ref={editButton} className={ui.secondary} onClick={open}>
              Edit details
            </button>
          </div>
          {status ? (
            <p className={ui.status} role="status">
              {status}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
