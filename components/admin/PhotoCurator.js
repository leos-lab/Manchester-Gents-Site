'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Chips from '@/components/ui/Chips';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import Choices from '@/components/ui/Choices';
import PhotoTiles from '@/components/ui/PhotoTiles';
import EmptyState from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { londonDateLabel } from '@/lib/adminTime';
import NightThumb from './NightThumb';
import { fetchGallery } from './gallery';
import { call, cx } from './request';
import a from './admin.module.css';
import styles from './PhotoCurator.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { samePhoto } from '@/lib/photoUrls';

// Photos: pick a night, feature its best photos (shown first on the home page
// and the night's page), hide what shouldn't be seen, and use any photo as a
// cover for any night.
//   nights        [{ id, title, startTime, gallerySlug, galleryPass, featuredPhotoIds, coverImageUrl, cover }]
//   coverTargets  nights a photo can become the cover of [{ id, title, startTime, coverImageUrl }]
//   single        just one night (a night's Photos tab): no list of nights
export default function PhotoCurator({ nights, initialNightId, coverTargets = [], apiBase, siteSlug, single = false }) {
  const router = useRouter();
  const pathname = usePathname();
  const [nightId, setNightId] = useState(initialNightId || nights[0]?.id || null);
  const [featured, setFeatured] = useState(() => Object.fromEntries(nights.map((n) => [n.id, n.featuredPhotoIds || []])));
  const [covers, setCovers] = useState(() => Object.fromEntries(coverTargets.map((n) => [n.id, n.coverImageUrl])));
  const [photos, setPhotos] = useState(null);
  const [hidden, setHidden] = useState(() => new Set());
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialog, confirm] = useConfirm();

  const night = nights.find((n) => n.id === nightId) || null;
  const ids = useMemo(() => featured[nightId] || [], [featured, nightId]);

  const gallerySlug = night?.gallerySlug;
  const galleryPass = night?.galleryPass;
  useEffect(() => {
    if (!gallerySlug) return undefined;
    let cancelled = false;
    setPhotos(null);
    setSelectedId(null);
    setPicking(false);
    setStatus(null);
    fetchGallery(apiBase, siteSlug, gallerySlug, { pass: galleryPass, eventId: nightId })
      .then((list) => !cancelled && setPhotos(list))
      .catch((e) => {
        if (cancelled) return;
        setPhotos([]);
        setStatus({ error: friendlyError(e) });
      });
    return () => {
      cancelled = true;
    };
    // A new pass is no reason to load the photos again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nightId, gallerySlug, apiBase, siteSlug]);

  // A new filter starts a new choice: the bar never acts on a photo you can't see.
  const show = (key) => {
    setFilter(key);
    setSelectedId(null);
    setPicking(false);
  };

  const choose = (id) => {
    setNightId(id);
    setFilter('all');
    if (!single) router.replace(`${pathname}?night=${id}`, { scroll: false });
  };

  const list = useMemo(() => {
    const all = photos || [];
    const rank = (p) => (ids.includes(p.id) ? ids.indexOf(p.id) : ids.length);
    const sorted = [...all].sort((x, y) => rank(x) - rank(y));
    if (filter === 'featured') return sorted.filter((p) => ids.includes(p.id));
    if (filter === 'hidden') return sorted.filter((p) => hidden.has(p.id));
    return sorted;
  }, [photos, ids, filter, hidden]);
  const selected = (photos || []).find((p) => p.id === selectedId) || null;

  async function saveFeatured(next) {
    const before = ids;
    setFeatured((f) => ({ ...f, [nightId]: next }));
    try {
      await call(`/api/admin/events/${encodeURIComponent(nightId)}/featured-photos`, { method: 'PUT', body: { photoIds: next } });
      setStatus({ ok: next.length > before.length ? 'Featured. It shows first on the home page and the night’s page.' : 'No longer featured.' });
    } catch (e) {
      setFeatured((f) => ({ ...f, [nightId]: before }));
      setStatus({ error: friendlyError(e) });
    }
  }

  async function hide() {
    const ok = await confirm({
      title: 'Hide this photo from the gallery?',
      body: 'Nobody will see it in the gallery any more. You can’t undo this from here: the original stays on the photo server, and only the photo server can bring it back.',
      action: 'Hide the photo',
      danger: true
    });
    if (!ok) return;
    setBusy(true);
    try {
      await call(`/api/admin/photos/${encodeURIComponent(selected.id)}`, { method: 'DELETE' });
      setHidden((h) => new Set(h).add(selected.id));
      if (ids.includes(selected.id)) await saveFeatured(ids.filter((id) => id !== selected.id));
      setStatus({ ok: 'Hidden from the gallery.' });
      setSelectedId(null);
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function useAsCover() {
    const to = coverTargets.find((n) => n.id === target);
    if (!to || !selected) return;
    setBusy(true);
    try {
      await call(`/api/events/${to.id}/cover`, { method: 'PATCH', body: { coverImageUrl: selected.src } });
      setCovers((c) => ({ ...c, [to.id]: selected.src }));
      setStatus({ ok: `That’s the cover for ${to.title} now. Set its focus point in the night’s details.` });
      setPicking(false);
      router.refresh();
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  if (!night) return <EmptyState>No nights with photos yet.</EmptyState>;

  const isFeatured = selected && ids.includes(selected.id);
  const isHidden = selected && hidden.has(selected.id);
  const future = new Date(night.startTime) > new Date();
  const total = photos?.length ?? 0;

  const grid = (
    <div className={styles.main}>
      {single ? null : <h2 className={`${a.say} ${styles.title}`}>{night.title}</h2>}
      <p className={styles.sub}>
        {photos === null
          ? 'Loading the photos…'
          : total
            ? `${total} ${total === 1 ? 'photo' : 'photos'}${ids.length ? `, ${ids.length} featured` : ''}. Featured photos show first on the home page and the night’s page; with none featured, the latest show first.`
            : future
              ? `${night.title} is on ${londonDateLabel(night.startTime)}. Its photos arrive after the night.`
              : 'No photos in this night’s gallery yet.'}
      </p>
      {total ? (
        <Chips
          className={styles.chips}
          label="Show"
          current={filter}
          items={[
            { key: 'all', label: 'All', count: total, onClick: () => show('all') },
            { key: 'featured', label: 'Featured', count: ids.length, onClick: () => show('featured') },
            ...(hidden.size ? [{ key: 'hidden', label: 'Hidden just now', count: hidden.size, onClick: () => show('hidden') }] : [])
          ]}
        />
      ) : null}
      {list.length ? (
        <PhotoTiles
          label={`${night.title} photos`}
          selectedId={selectedId}
          onSelect={(p) => {
            setSelectedId(selectedId === p.id ? null : p.id);
            setPicking(false);
          }}
          photos={list.map((p) => {
            const f = ids.includes(p.id);
            const h = hidden.has(p.id);
            return {
              ...p,
              marked: f,
              dim: h,
              badge: h ? 'Hidden' : f ? 'Featured' : p.uploader ? `From ${p.uploader}` : null,
              label: `Photo${p.uploader ? ` by ${p.uploader}` : ''}${f ? ', featured' : ''}${h ? ', hidden' : ''}`
            };
          })}
        />
      ) : total && filter !== 'all' ? (
        <EmptyState>None here.</EmptyState>
      ) : null}

      <div className={styles.dock}>
      {selected ? (
        <div className={styles.selbar}>
          <span className={styles.selText}>One photo selected{selected.uploader ? `, from ${selected.uploader}` : ''}.</span>
          {isHidden ? (
            <span className={a.dimText}>It’s hidden from the gallery.</span>
          ) : (
            <>
              <Button size="xs" variant={isFeatured ? 'ghost' : 'gold'} onClick={() => saveFeatured(isFeatured ? ids.filter((id) => id !== selected.id) : [...ids, selected.id])}>
                {isFeatured ? 'Stop featuring it' : 'Feature it'}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setPicking((v) => !v)} aria-expanded={picking} aria-controls="cover-picker">
                Use as a cover
              </Button>
              <Button size="xs" variant="danger" onClick={hide} disabled={busy}>
                Hide from the gallery
              </Button>
            </>
          )}
          {picking ? (
            <div
              className={styles.pop}
              id="cover-picker"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setPicking(false);
              }}
            >
              <Choices
                cards
                legend="Use this photo as the cover for"
                name="cover-target"
                value={target}
                onChange={setTarget}
                options={coverTargets.map((n) => ({
                  value: n.id,
                  label: n.id === night.id ? `${n.title}, the night these are from` : n.title,
                  text: samePhoto(covers[n.id], selected.src) ? 'This is its cover already.' : covers[n.id] ? `${londonDateLabel(n.startTime)}. Replaces its cover.` : `${londonDateLabel(n.startTime)}. No cover yet.`
                }))}
              />
              <div className={a.links}>
                <Button size="xs" onClick={useAsCover} disabled={!target || busy}>
                  Use it
                </Button>
                <TextLink onClick={() => setPicking(false)}>Cancel</TextLink>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {status ? (
        <p className={cx(status.error ? a.error : a.status, styles.dockStatus)} role="status">
          {status.error || status.ok}
        </p>
      ) : null}
      </div>
      {dialog}
    </div>
  );

  if (single) return <div className={styles.single}>{grid}</div>;

  const now = new Date();
  return (
    <div className={styles.pg}>
      <ul className={styles.nights} aria-label="Nights">
        {nights.map((n) => {
          const upcoming = new Date(n.startTime) > now;
          const nf = (featured[n.id] || []).length;
          return (
            <li key={n.id}>
              <button type="button" className={cx(styles.night, n.id === nightId && styles.on)} aria-pressed={n.id === nightId} onClick={() => choose(n.id)}>
                <NightThumb cover={n.cover} seed={n.id} width={64} />
                <span>
                  <b className={a.nn}>{n.title}</b>
                  <span>
                    {upcoming ? `On ${londonDateLabel(n.startTime, now)}` : londonDateLabel(n.startTime, now)}
                    {nf ? `. ${nf} featured.` : ''}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {grid}
    </div>
  );
}
