'use client';

import { useEffect, useMemo, useState } from 'react';
import { venueShortName } from '@/lib/tonight';
import { fetchGallery } from './gallery';
import Chips from '@/components/ui/Chips';
import PhotoTiles from '@/components/ui/PhotoTiles';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import { call, cx } from './request';
import a from './admin.module.css';
import styles from './NightEditor.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { samePhoto } from '@/lib/photoUrls';

// Frame shapes the cover is cropped to: the home page on a computer (about
// 1440 × 640) and on a phone (about 390 × 700).
const WIDE = 1440 / 640;
const TALL = 390 / 700;
const CENTRE = { x: 50, y: 50 };
const PER_NIGHT = 24;

// The visible part of a photo (aspect `ratio`) in a frame of `frame` aspect,
// cropped around `focus`, as percentages of the photo.
function cropBox(ratio, frame, focus) {
  const fw = Math.min(1, frame / ratio);
  const fh = Math.min(1, ratio / frame);
  const p = focus || CENTRE;
  return { left: (1 - fw) * p.x, top: (1 - fh) * p.y, width: fw * 100, height: fh * 100 };
}

const clamp = (n) => Math.round(Math.min(100, Math.max(0, n)));

// What a night shows until it has a cover of its own, in the same words on
// every admin page (the rule is lib/covers.js): a night still to come borrows
// the last cover from the same venue, else the club's home page photo; a night
// that has happened uses its first featured photo, else the night-time picture.
export function untilCoverWords({ venueTitle = null, past = false } = {}) {
  // Only nights still to come borrow the club's photo, so say why this differs.
  if (past) return 'The date has passed, so until you choose one it uses its first featured photo, or a plain night-time picture if none is featured. Nights still to come use the club’s home page photo.';
  if (venueTitle) return `Until you choose one, it uses the cover from ${venueTitle}, the last night at the same venue.`;
  return 'Until you choose one, it uses the club’s home page photo.';
}

// The cover: a focus point for each crop, then the photo picker below it.
// cover { url, focus, mobile, label } or null. onChange(cover | null).
export default function CoverPicker({ eventId, title, location, startTime, cover, onChange, apiBase, siteSlug, onVenueCover }) {
  const [options, setOptions] = useState(null);
  const [tab, setTab] = useState(null);
  const [photos, setPhotos] = useState({ night: null, venue: null, promo: null });
  const [error, setError] = useState(null);
  const [mode, setMode] = useState('wide');
  const [ratio, setRatio] = useState(1.5);
  const [showAll, setShowAll] = useState(false);

  // Which galleries to offer: this night, earlier nights at the venue, promo.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (eventId) params.set('eventId', eventId);
      params.set('location', location || '');
      if (startTime) params.set('before', startTime);
      call(`/api/v1/admin/cover-options?${params}`)
        .then((json) => !cancelled && setOptions(json))
        .catch((e) => !cancelled && setError(friendlyError(e)));
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [eventId, location, startTime]);

  useEffect(() => {
    if (!options) return undefined;
    let cancelled = false;
    const night = options.thisNight;
    const venueNights = options.venueNights || [];
    onVenueCover?.(venueNights.find((n) => n.coverImageUrl) || null);
    Promise.all([
      night ? fetchGallery(apiBase, siteSlug, night.gallerySlug, { pass: night.galleryPass, eventId: night.id }).catch(() => []) : [],
      Promise.all(
        venueNights.slice(0, 4).map(async (n) => {
          const label = `${n.title}${venueShortName(location) ? ` at ${venueShortName(location)}` : ''}`;
          const own = n.coverImageUrl ? [{ id: `cover-${n.id}`, src: n.coverImageUrl, thumb: n.coverImageUrl, label: `the cover of ${label}` }] : [];
          const gallery = await fetchGallery(apiBase, siteSlug, n.gallerySlug, { limit: PER_NIGHT, pass: n.galleryPass, eventId: n.id }).catch(() => []);
          return [...own, ...gallery.filter((p) => !samePhoto(p.src, n.coverImageUrl)).map((p) => ({ ...p, label: `${label}${p.uploader ? `, photo by ${p.uploader}` : ''}` }))];
        })
      ).then((lists) => lists.flat()),
      night
        ? fetchGallery(apiBase, siteSlug, night.assetsSlug, { pass: night.assetsPass, eventId: night.id, assets: true }).catch(() => [])
        : []
    ]).then(([nightPhotos, venuePhotos, promoPhotos]) => {
      if (cancelled) return;
      const label = title || night?.title || 'this night';
      const next = {
        night: nightPhotos.map((p) => ({ ...p, label: `${label}${p.uploader ? `, photo by ${p.uploader}` : ''}` })),
        venue: venuePhotos,
        promo: promoPhotos.map((p) => ({ ...p, label: `a promo photo for ${label}` }))
      };
      setPhotos(next);
      setTab((current) => current || (next.night.length ? 'night' : next.venue.length ? 'venue' : 'promo'));
    });
    return () => {
      cancelled = true;
    };
    // onVenueCover is a setter from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, apiBase, siteSlug, title, location]);

  const list = (tab && photos[tab]) || [];
  const shown = showAll ? list : list.slice(0, 16);
  const focus = cover?.focus || CENTRE;
  const tallFocus = cover?.mobile || focus;
  const active = mode === 'tall' ? tallFocus : focus;
  const wideBox = useMemo(() => cropBox(ratio, WIDE, focus), [ratio, focus]);
  const tallBox = useMemo(() => cropBox(ratio, TALL, tallFocus), [ratio, tallFocus]);

  const setPoint = (point) => {
    if (!cover) return;
    onChange(mode === 'tall' ? { ...cover, mobile: point } : { ...cover, focus: point });
  };
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPoint({ x: clamp(((e.clientX - box.left) / box.width) * 100), y: clamp(((e.clientY - box.top) / box.height) * 100) });
  };
  const onKey = (e) => {
    const step = e.shiftKey ? 10 : 2;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    setPoint({ x: clamp(active.x + move[0]), y: clamp(active.y + move[1]) });
  };

  const tabs = [
    ['night', 'This night'],
    ['venue', 'At this venue'],
    ['promo', 'Promo']
  ];

  return (
    <div className={styles.cov}>
      <SectionHeading size="small" className={styles.covTitle}>
        The cover
      </SectionHeading>
      {cover?.url ? (
        <>
          <div
            className={styles.focus}
            style={{ aspectRatio: String(ratio), maxWidth: Math.round(340 * ratio) }}
            onClick={pick}
            onKeyDown={onKey}
            role="slider"
            tabIndex={0}
            aria-label={`Focus point for the ${mode === 'tall' ? 'tall crop on phones' : 'wide crop on computers'}. Click the photo, or use the arrow keys.`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={active.x}
            aria-valuetext={`${active.x}% across, ${active.y}% down`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={cover.url}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w && h) setRatio(w / h);
              }}
            />
            <span className={cx(styles.crop, mode === 'wide' && styles.cropOn)} style={pos(wideBox)} aria-hidden="true" />
            <span className={cx(styles.crop, mode === 'tall' && styles.cropOn)} style={pos(tallBox)} aria-hidden="true" />
            <span className={styles.dot} style={{ left: `${active.x}%`, top: `${active.y}%` }} aria-hidden="true" />
          </div>
          <div className={styles.modes}>
            <Chips
              label="Which crop the dot sets"
              current={mode}
              items={[
                { key: 'wide', label: 'Wide, for computers', onClick: () => setMode('wide') },
                { key: 'tall', label: 'Tall, for phones', onClick: () => setMode('tall') }
              ]}
            />
            {mode === 'tall' && cover.mobile ? (
              <TextLink onClick={() => onChange({ ...cover, mobile: null })}>Use the same point as the wide crop</TextLink>
            ) : null}
          </div>
          <p className={a.hint}>
            Click what matters. The cover is cropped around the dot: the wide frame on computers, the tall one on phones. Choose
            each crop with the buttons above.
          </p>
        </>
      ) : (
        <div className={styles.noCover}>
          <p>
            No photo chosen yet.
            {options
              ? ` ${untilCoverWords({
                  venueTitle: (options.venueNights || []).find((n) => n.coverImageUrl)?.title || null,
                  past: Boolean(startTime) && new Date(startTime) < new Date()
                })}`
              : null}
          </p>
        </div>
      )}

      <p className={styles.pl}>Choose a photo</p>
      <Chips
        className={styles.sources}
        label="Where the photo comes from"
        current={tab}
        items={tabs.map(([key, label]) => ({
          key,
          label,
          count: photos[key] ? photos[key].length : '…',
          onClick: () => {
            setTab(key);
            setShowAll(false);
          }
        }))}
      />
      {error ? <p className={a.error}>{error}</p> : null}
      {!tab ? <p className={a.hint}>Finding photos…</p> : null}
      {tab && list.length === 0 ? (
        <p className={a.hint}>
          {tab === 'night'
            ? eventId
              ? 'No photos from this night yet. After the night, choose one of its own photos here.'
              : 'Save the night first; its own photos arrive after the night.'
            : tab === 'venue'
              ? location
                ? 'No earlier nights at this venue have photos.'
                : 'Add the venue to see photos from earlier nights there.'
              : eventId
                ? 'No promo photos yet. Upload them on the Sharing tab.'
                : 'Save the night first, then upload promo photos on its Sharing tab.'}
        </p>
      ) : null}
      {shown.length ? (
        <PhotoTiles
          columns={4}
          phoneColumns={4}
          ratio="16 / 10"
          label="Photos to choose from"
          selectedId={shown.find((p) => samePhoto(p.src, cover?.url))?.id}
          photos={shown.map((p) => ({ ...p, label: `Use ${p.label}` }))}
          onSelect={(photo) => onChange({ url: photo.src, focus: CENTRE, mobile: null, label: shown.find((p) => p.id === photo.id)?.label })}
        />
      ) : null}
      {list.length > shown.length ? (
        <TextLink className={styles.showAll} onClick={() => setShowAll(true)}>
          Show all {list.length}
        </TextLink>
      ) : null}
      {cover?.url ? (
        <p className={a.hint}>
          {cover.label ? `Chosen: ${cover.label}. ` : 'This is the night’s cover now. '}
          <TextLink onClick={() => onChange(null)}>Remove the cover</TextLink>
        </p>
      ) : null}
    </div>
  );
}

const pos = (box) => ({ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` });
