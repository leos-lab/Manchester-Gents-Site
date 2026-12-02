'use client';

import { useEffect, useRef, useState } from 'react';

import Section from '@/components/ui/Section';
import Avatar from '@/components/ui/Avatar';
import Field from '@/components/ui/Field';
import TextLink from '@/components/ui/TextLink';
import FormMessage from '@/components/ui/FormMessage';
import styles from './profile.module.css';
import { buttonClass } from '@/components/ui/Button';
import { friendlyError } from '@/lib/friendlyError';

const BIO_MAX = 300;

async function json(res) {
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.success === false) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

// "Your photo and bio": what other members see. The public photo is separate
// from the private reference photo. Reads as it appears until you choose to
// edit it; the photo changes save straight away, the bio with Save.
export default function ProfileHeader({ userId, name, handle, initialAvatarUrl, hasReferencePhoto, initialBio }) {
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl || null);
  const [canUseReference, setCanUseReference] = useState(Boolean(hasReferencePhoto));
  const [bio, setBio] = useState(initialBio || '');
  const [savedBio, setSavedBio] = useState(initialBio || '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(null);
  const [photoStatus, setPhotoStatus] = useState(null);
  const [bioStatus, setBioStatus] = useState(null);
  const fileRef = useRef(null);
  const editButton = useRef(null);
  const chooseButton = useRef(null);
  // Opening the editor moves focus to its first control.
  useEffect(() => {
    if (editing) chooseButton.current?.focus();
  }, [editing]);

  const refresh = async () => {
    const { me } = await json(await fetch('/api/v1/me', { cache: 'no-store' }));
    setAvatarUrl(me?.avatarUrl || null);
    setCanUseReference(Boolean(me?.referencePhotoUrl));
  };

  const runPhoto = async (label, fn, done) => {
    setBusy(label);
    setPhotoStatus(null);
    try {
      await fn();
      await refresh();
      setPhotoStatus({ ok: true, text: done });
    } catch (error) {
      setPhotoStatus({ ok: false, text: friendlyError(error) });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // Straight to Pinstripe with a short-lived upload token, then set it.
  const upload = (file) =>
    runPhoto(
      'upload',
      async () => {
        const { upload: target } = await json(await fetch('/api/v1/me/avatar', { method: 'POST' }));
        const form = new FormData();
        form.append('kind', target.kind);
        form.append(target.field || 'file', file);
        const { data: photo } = await json(
          await fetch(target.url, { method: 'POST', headers: { Authorization: `Bearer ${target.token}` }, body: form })
        );
        await json(
          await fetch('/api/v1/me/avatar', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ photoId: photo.id })
          })
        );
      },
      'Photo updated.'
    );

  const fromReference = () =>
    runPhoto('reference', async () => json(await fetch('/api/v1/me/avatar/from-reference', { method: 'POST' })), 'Now using your reference photo.');
  const remove = () => runPhoto('remove', async () => json(await fetch('/api/v1/me/avatar', { method: 'DELETE' })), 'Photo removed.');

  const saveBio = async (event) => {
    event.preventDefault();
    setBusy('bio');
    setBioStatus(null);
    try {
      const next = bio.trim();
      await json(
        await fetch('/api/v1/me', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bio: next || null })
        })
      );
      setBio(next);
      setSavedBio(next);
      setBioStatus({ ok: true, text: 'Bio saved.' });
    } catch (error) {
      setBioStatus({ ok: false, text: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const finish = () => {
    setEditing(false);
    setBio(savedBio);
    setBioStatus(null);
    setPhotoStatus(null);
    requestAnimationFrame(() => editButton.current?.focus());
  };

  return (
    <Section id="photo-and-bio" title="Your photo and bio" intro="Members see these on your profile and next to your messages.">
      <div className={`${styles.meCard} ${editing ? styles.meCardEditing : ''}`}>
        <div>
          <Avatar shape="portrait" src={avatarUrl} name={name || handle} alt={avatarUrl ? 'Your profile photo' : ''} />
        </div>
        <div className={styles.meWords}>
          {editing ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                hidden
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
              <div className={styles.photoActions}>
                <button
                  type="button"
                  ref={chooseButton}
                  className={buttonClass({ variant: 'line', size: 'sm' })}
                  onClick={() => fileRef.current?.click()}
                  disabled={Boolean(busy)}
                >
                  {busy === 'upload' ? 'Uploading…' : avatarUrl ? 'Choose a different photo' : 'Add a photo'}
                </button>
                {canUseReference ? (
                  <TextLink tone="gold" onClick={fromReference} disabled={Boolean(busy)}>
                    {busy === 'reference' ? 'Copying…' : 'Use my reference photo'}
                  </TextLink>
                ) : null}
                {avatarUrl ? (
                  <TextLink tone="quiet" onClick={remove} disabled={Boolean(busy)}>
                    {busy === 'remove' ? 'Removing…' : 'Remove photo'}
                  </TextLink>
                ) : null}
              </div>
              <FormMessage tone={photoStatus?.ok === false ? 'error' : 'ok'}>{photoStatus?.text}</FormMessage>

              <form onSubmit={saveBio} className={styles.bioForm}>
                <Field
                  as="textarea"
                  id="profile-bio"
                  label="Bio"
                  hint={`A line or two about you. ${bio.length} of ${BIO_MAX} characters.`}
                  value={bio}
                  onChange={(e) => {
                    setBio(e.target.value);
                    setBioStatus(null);
                  }}
                  maxLength={BIO_MAX}
                  rows={3}
                  placeholder="What you do, what you’re drinking, what you’d talk about all night"
                />
                <div className={styles.buttons}>
                  <button type="submit" className={buttonClass({ size: 'sm' })} disabled={Boolean(busy) || bio.trim() === savedBio}>
                    {busy === 'bio' ? 'Saving…' : 'Save bio'}
                  </button>
                  <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={finish} disabled={busy === 'bio'}>
                    Done
                  </button>
                </div>
                <FormMessage tone={bioStatus?.ok === false ? 'error' : 'ok'}>{bioStatus?.text}</FormMessage>
              </form>
            </>
          ) : (
            <>
              {savedBio ? <p className={styles.bio}>{savedBio}</p> : <p className={styles.quiet}>No bio yet. A line about you helps gents say hello.</p>}
              {handle ? (
                <p className={styles.instagram}>
                  On Instagram as{' '}
                  <a href={`https://instagram.com/${encodeURIComponent(handle)}`} target="_blank" rel="noopener noreferrer">
                    @{handle}
                  </a>
                </p>
              ) : null}
              <button
                type="button"
                ref={editButton}
                className={buttonClass({ variant: 'line', size: 'sm' })}
                onClick={() => {
                  setPhotoStatus(null);
                  setEditing(true);
                }}
              >
                Edit photo and bio
              </button>
              <FormMessage>{photoStatus?.ok ? photoStatus.text : bioStatus?.ok ? bioStatus.text : null}</FormMessage>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}
