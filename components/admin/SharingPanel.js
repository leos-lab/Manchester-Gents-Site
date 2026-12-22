'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Field from '@/components/ui/Field';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import PhotoTiles from '@/components/ui/PhotoTiles';
import EmptyState from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { fetchGallery, uploadToGallery } from './gallery';
import { call } from './request';
import a from './admin.module.css';
import styles from './SharingPanel.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { samePhoto } from '@/lib/photoUrls';

// A night's Sharing tab: the cards people see when they share the night or
// its photos, the photos card's three lines, and the night's promo photos
// (its own admin-only gallery, never in the members' gallery) with "use as
// the cover".
export default function SharingPanel({ event, defaultDetail, apiBase, siteSlug, assetsSlug, assetsPass, uploaderName }) {
  const router = useRouter();
  const [form, setForm] = useState({
    photosOgTitle: event.photosOgTitle || '',
    photosOgSubtitle: event.photosOgSubtitle || '',
    photosOgDetail: event.photosOgDetail || ''
  });
  const [cacheKey, setCacheKey] = useState(() => Date.now());
  const [cardStatus, setCardStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState(null);
  const [selected, setSelected] = useState(null);
  const [coverUrl, setCoverUrl] = useState(event.coverImageUrl);
  const [promoStatus, setPromoStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const [dialog, confirm] = useConfirm();

  const load = (fresh = false) =>
    fetchGallery(apiBase, siteSlug, assetsSlug, { fresh, pass: assetsPass, eventId: event.id, assets: true })
      .then(setPhotos)
      .catch((e) => {
        setPhotos([]);
        setPromoStatus({ error: friendlyError(e) });
      });
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetsSlug]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function saveCard() {
    setSaving(true);
    setCardStatus(null);
    try {
      await call(`/api/events/${event.id}/og`, { method: 'PATCH', body: form });
      setCacheKey(Date.now());
      setCardStatus({ ok: 'Saved. The new link preview is showing.' });
    } catch (e) {
      setCardStatus({ error: friendlyError(e) });
    } finally {
      setSaving(false);
    }
  }

  async function upload(files) {
    setBusy(true);
    setPromoStatus({ ok: 'Uploading…' });
    try {
      const n = await uploadToGallery(apiBase, siteSlug, assetsSlug, files, uploaderName, event.id, assetsPass);
      setPromoStatus({ ok: `${n} ${n === 1 ? 'photo' : 'photos'} uploaded.` });
      await load(true);
    } catch (e) {
      setPromoStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function useAsCover() {
    if (!selected) return;
    setBusy(true);
    try {
      await call(`/api/events/${event.id}/cover`, { method: 'PATCH', body: { coverImageUrl: selected.src } });
      setCoverUrl(selected.src);
      setCacheKey(Date.now());
      setPromoStatus({ ok: 'That’s the night’s cover now. Set its focus point on the Details tab.' });
      router.refresh();
    } catch (e) {
      setPromoStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (!selected) return;
    const ok = await confirm({
      title: 'Delete this promo photo?',
      body: samePhoto(selected.src, coverUrl) ? 'It’s the night’s cover, so the night will have no cover until you choose another.' : 'It’s removed from the night’s promo photos.',
      action: 'Delete the photo',
      danger: true
    });
    if (!ok) return;
    setBusy(true);
    try {
      await call(`/api/events/${event.id}/photos/${encodeURIComponent(selected.id)}`, { method: 'DELETE' });
      setPhotos((list) => list.filter((p) => p.id !== selected.id));
      setSelected(null);
      setPromoStatus({ ok: 'Photo deleted.' });
    } catch (e) {
      setPromoStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.share}>
        <section>
          <SectionHeading sub="This link preview appears in WhatsApp, iMessage and Instagram messages when someone shares the night’s page. It’s the club’s own card, with the logo, and it’s the same for every night.">
            When someone shares the night
          </SectionHeading>
          <div className={styles.bubble}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.og} src={`/opengraph-image?v=${cacheKey}`} alt="The club’s link preview" />
            <p>
              <b>{event.title} | Manchester Gents</b>
              <br />
              <span className={a.dimText}>manchestergents.com/events/{event.slug}</span>
            </p>
          </div>
        </section>
        <section>
          <SectionHeading sub="Shown when someone shares the night’s photos. Its background is the night’s cover. Leave a line empty to use the standard wording.">
            When someone shares the photos
          </SectionHeading>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.og} src={`/events/${event.slug}/opengraph-image?v=${cacheKey}`} alt="The photos link preview" />
          <div className={styles.fields}>
            <Field label="Title" maxLength={90} value={form.photosOgTitle} onChange={set('photosOgTitle')} placeholder={event.title} />
            <Field label="Line under it" maxLength={160} value={form.photosOgSubtitle} onChange={set('photosOgSubtitle')} placeholder={event.subtitle || 'A quarterly suited social in Manchester'} />
            <Field label="Detail" maxLength={120} value={form.photosOgDetail} onChange={set('photosOgDetail')} placeholder={defaultDetail} />
          </div>
          <Button size="sm" onClick={saveCard} disabled={saving}>
            {saving ? 'Saving…' : 'Save the photos link preview'}
          </Button>
          {cardStatus ? <p className={cardStatus.error ? a.error : a.status}>{cardStatus.error || cardStatus.ok}</p> : null}
        </section>
      </div>

      <section className={styles.promo}>
        <SectionHeading sub="Only admins see these. Use them for the cover, the link previews and Instagram; they never appear in the members’ gallery.">
          Promo photos
        </SectionHeading>
        {photos === null ? <p className={a.status}>Loading the promo photos…</p> : null}
        {photos && photos.length === 0 ? <EmptyState>No promo photos yet. Upload the venue’s photos or a poster for the night.</EmptyState> : null}
        {photos?.length ? (
          <PhotoTiles
            columns={6}
            ratio="4 / 3"
            label="Promo photos"
            selectedId={selected?.id}
            onSelect={(photo) => setSelected(selected?.id === photo.id ? null : photo)}
            photos={photos.map((p) => ({ ...p, label: samePhoto(p.src, coverUrl) ? 'Promo photo, the night’s cover' : 'Promo photo', badge: samePhoto(p.src, coverUrl) ? 'Cover' : null, marked: samePhoto(p.src, coverUrl) }))}
          />
        ) : null}
        <div className={`${a.links} ${styles.promoActions}`}>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => upload(e.target.files)} />
          <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
            Upload photos
          </Button>
          {selected ? (
            <>
              <TextLink onClick={useAsCover} disabled={busy || samePhoto(selected.src, coverUrl)}>
                {samePhoto(selected.src, coverUrl) ? 'This is the cover' : 'Use the selected photo as the cover'}
              </TextLink>
              <TextLink tone="danger" onClick={removePhoto} disabled={busy}>
                Delete it
              </TextLink>
            </>
          ) : photos?.length ? (
            <span className={a.dimText}>Choose a photo to use it as the cover.</span>
          ) : null}
        </div>
        {promoStatus ? <p className={promoStatus.error ? a.error : a.status}>{promoStatus.error || promoStatus.ok}</p> : null}
      </section>
      {dialog}
    </div>
  );
}
