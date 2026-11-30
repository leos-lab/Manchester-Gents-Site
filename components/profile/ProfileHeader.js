'use client';

import { useRef, useState } from 'react';
import ui from './profile.module.css';
import styles from './ProfileHeader.module.css';

const BIO_MAX = 300;

async function json(res) {
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.success === false) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

// What other members see: the public profile photo (separate from the private
// reference photo), name, and bio.
export default function ProfileHeader({ name, handle, memberSince, eventsAttended, initialAvatarUrl, hasReferencePhoto, initialBio }) {
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl || null);
  const [canUseReference, setCanUseReference] = useState(Boolean(hasReferencePhoto));
  const [bio, setBio] = useState(initialBio || '');
  const [savedBio, setSavedBio] = useState(initialBio || '');
  const [busy, setBusy] = useState(null);
  const [photoStatus, setPhotoStatus] = useState(null);
  const [bioStatus, setBioStatus] = useState(null);
  const fileRef = useRef(null);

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
      setPhotoStatus({ ok: false, text: error.message });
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
      setBioStatus({ ok: false, text: error.message });
    } finally {
      setBusy(null);
    }
  };

  const meta = [handle ? `@${handle}` : null, memberSince ? `Member since ${memberSince}` : null, `${eventsAttended} ${eventsAttended === 1 ? 'event' : 'events'}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className={styles.header} aria-labelledby="profile-name">
      <div className={styles.photoColumn}>
        <div className={styles.portrait}>
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="Your profile photo" />
          ) : (
            <span aria-hidden="true">{(name?.[0] || 'M').toUpperCase()}</span>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          hidden
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
        <div className={ui.row} style={{ marginTop: '0.9rem' }}>
          <button type="button" className={ui.secondary} onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
            {busy === 'upload' ? 'Uploading…' : avatarUrl ? 'Change photo' : 'Add a photo'}
          </button>
        </div>
        <p className={`${ui.hint} ${styles.photoNote}`}>
          Members see this photo.
          {canUseReference ? (
            <>
              {' '}
              <button type="button" className={ui.textButton} onClick={fromReference} disabled={Boolean(busy)}>
                {busy === 'reference' ? 'Copying…' : 'Use my reference photo'}
              </button>
            </>
          ) : null}
          {avatarUrl ? (
            <>
              {canUseReference ? ' · ' : ' '}
              <button type="button" className={ui.textButton} onClick={remove} disabled={Boolean(busy)}>
                {busy === 'remove' ? 'Removing…' : 'Remove'}
              </button>
            </>
          ) : null}
        </p>
        {photoStatus ? (
          <p className={photoStatus.ok ? ui.status : ui.error} role={photoStatus.ok ? 'status' : 'alert'}>
            {photoStatus.text}
          </p>
        ) : null}
      </div>

      <div className={styles.details}>
        <h1 id="profile-name" className={`heading-font ${styles.name}`}>
          {name}
        </h1>
        <p className={styles.meta}>{meta}</p>
        <form onSubmit={saveBio} className={styles.bioForm}>
          <div className={ui.field}>
            <label htmlFor="profile-bio" className={ui.label}>
              Bio (shown on your profile)
            </label>
            <textarea
              id="profile-bio"
              className={ui.textarea}
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setBioStatus(null);
              }}
              maxLength={BIO_MAX}
              rows={3}
              placeholder="A line about you"
              aria-describedby="profile-bio-count"
            />
          </div>
          <p id="profile-bio-count" className={ui.counter}>
            {bio.length} of {BIO_MAX}
          </p>
          <div className={ui.row} style={{ marginTop: '0.6rem' }}>
            <button type="submit" className={ui.primary} disabled={Boolean(busy) || bio.trim() === savedBio}>
              {busy === 'bio' ? 'Saving…' : 'Save'}
            </button>
          </div>
          {bioStatus ? (
            <p className={bioStatus.ok ? ui.status : ui.error} role={bioStatus.ok ? 'status' : 'alert'}>
              {bioStatus.text}
            </p>
          ) : null}
        </form>
      </div>
    </section>
  );
}
