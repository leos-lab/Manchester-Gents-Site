'use client';

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { FaDownload, FaSyncAlt, FaTimes, FaUpload } from 'react-icons/fa';
import PhotoUse from '@/components/PhotoUse';
import ReportButton from '@/components/ui/ReportButton';
import { useAdminMode } from '@/components/AdminModeProvider';

import Field from '@/components/ui/Field';
import EmptyState from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import styles from './page.module.css';
import { buttonClass } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';
import { friendlyError } from '@/lib/friendlyError';
import { newGalleryPass } from '@/lib/newGalleryPass';
import { passFetch } from '@/lib/passFetch';
import { PHOTO_ACCEPT, PHOTO_WORDS, isPhoto, sendPhotos, uploadedWords } from '@/lib/photoUpload';
import { correctedRatio, photoRatio, placePhotos } from '@/lib/photoShape';

const PAGE_LIMIT = 100;
const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;

function buildApiUrl(apiBase, path) {
  return `${apiBase}${path}`;
}

// Swap a broken image to its backup address (once).
function swapToBackup(event, backupUrl) {
  const img = event.currentTarget;
  if (backupUrl && img.src !== backupUrl) img.src = backupUrl;
}

function getPhotoAsset(photo) {
  return photo.assets?.[0] || null;
}

// assets[0] is on the CDN (its 400px thumb suits the grid); assets[1] is the
// same files straight from Pinstripe, used if an image fails to load.
function normalisePhoto(photo) {
  const asset = getPhotoAsset(photo);
  const backup = photo.assets?.[1] || null;
  const local = asset?.provider === 'local';
  const thumbUrl = (local ? asset.thumbUrl : asset?.mediumUrl) || asset?.displayUrl || asset?.thumbUrl || asset?.url || '';
  // Viewing uses the display size (WebP from Pinstripe); the original is only
  // fetched for downloads.
  const fullUrl = asset?.url || asset?.displayUrl || asset?.mediumUrl || asset?.thumbUrl || '';
  const previewUrl = (local ? asset.displayUrl : null) || fullUrl;
  const coverUrl = asset?.mediumUrl || asset?.displayUrl || asset?.thumbUrl || asset?.url || '';
  const dateSource = photo.takenAt || photo.createdAt;
  const dateTaken = dateSource ? new Date(dateSource) : null;

  return {
    id: String(photo.id || photo.storedFilename || photo.originalFilename || fullUrl),
    originalFilename: photo.originalFilename || 'Manchester Gents photo',
    thumbUrl,
    previewUrl,
    fullUrl,
    backupThumbUrl: backup?.mediumUrl || backup?.displayUrl || backup?.url || '',
    backupFullUrl: backup?.displayUrl || backup?.url || '',
    coverUrl,
    uploaderName: photo.uploaderName || '',
    dateTaken:
      dateTaken instanceof Date && !Number.isNaN(dateTaken.getTime()) ? dateTaken : null,
    width: photo.width || null,
    height: photo.height || null
  };
}

// The night's date, as "24 October 2026". The photo's own timestamp is when
// it was uploaded or what the camera's clock said, so it can be days out.
function nightDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
}

function filenameForPhoto(photo) {
  const fallback = `${photo.id}.jpg`;
  return (photo.originalFilename || fallback).replace(/[^\w.\-]+/g, '-');
}

async function parseApiJson(res) {
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error || `Request failed with status ${res.status}`);
  }
  if (!json?.success) {
    throw new Error(json?.error || 'Pinstripe API request failed');
  }
  return json.data;
}

async function downloadPhoto(photo) {
  const url = photo.fullUrl || photo.previewUrl || photo.thumbUrl;
  if (!url) return;

  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('Image request failed');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filenameForPhoto(photo);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

// How far a finger must travel before a swipe counts (px).
const SWIPE_DISTANCE = 50;
const DRAG_CLOSE_DISTANCE = 90;

function PhotoModal({
  photo,
  // Its shape, width / height (lib/photoShape.js).
  ratio,
  // Called with the loaded picture, which may correct that shape.
  onImageLoad,
  // "Photo 3 of 79", for screen readers (not the file's name).
  photoLabel,
  // "3 of 79", shown under the photo.
  countLabel,
  // The night's date, "24 October 2026".
  dateLabel,
  eventId,
  onClose,
  onNext,
  onPrev,
  canGoNext,
  canGoPrev,
  showAdminActions,
  busy,
  onSetCover,
  onUnsetCover,
  onDelete,
  onHidden
}) {
  const contentRef = useRef(null);
  const closeRef = useRef(null);
  const dragStartRef = useRef(null);
  const swipedRef = useRef(false);
  const [drag, setDrag] = useState(null);

  // Focus moves into the viewer when it opens (the gallery behind it is inert).
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // Hold the page still behind the viewer. overflow: hidden alone doesn't stop
  // iOS Safari scrolling the body, so the body is pinned where it was and put
  // back on close.
  useEffect(() => {
    const { body } = document;
    const scrollY = window.scrollY;
    const previous = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow
    };
    Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
    return () => {
      Object.assign(body.style, previous);
      window.scrollTo({ top: scrollY, left: 0, behavior: 'instant' });
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      // The report dialog and the "Are you sure?" dialog handle their own keys.
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' && canGoNext) onNext();
      if (event.key === 'ArrowLeft' && canGoPrev) onPrev();
      if (event.key === 'Tab') {
        // Keep Tab inside the viewer.
        const content = contentRef.current;
        if (!content) return;
        const focusable = Array.from(
          content.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const inside = content.contains(document.activeElement);
        if (event.shiftKey && (document.activeElement === first || !inside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canGoNext, canGoPrev, onClose, onNext, onPrev]);

  // Swipe left or right for the next or previous photo; drag down to close.
  function handlePointerDown(event) {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    if (event.target.closest('button, a, dialog')) return;
    dragStartRef.current = { x: event.clientX, y: event.clientY };
    swipedRef.current = false;
  }

  function handlePointerMove(event) {
    const start = dragStartRef.current;
    if (!start) return;
    setDrag({ x: event.clientX - start.x, y: event.clientY - start.y });
  }

  function handlePointerEnd(event) {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDrag(null);
    if (!start || event.type === 'pointercancel') return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
      swipedRef.current = true;
      if (dx < 0 && canGoNext) onNext();
      if (dx > 0 && canGoPrev) onPrev();
    } else if (dy > DRAG_CLOSE_DISTANCE && dy > Math.abs(dx)) {
      swipedRef.current = true;
      onClose();
    }
  }

  function handleOverlayClick(event) {
    // The click that ends a swipe isn't a tap on the backdrop.
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    if (event.target === event.currentTarget) onClose();
  }

  // The photo's box is sized from its shape before it loads (with the grid's
  // thumbnail behind it), so the caption and buttons don't jump. A wrong shape
  // only makes the box smaller: it never outgrows the window (.modalStage).
  const horizontal = drag && Math.abs(drag.x) > Math.abs(drag.y);
  const dragStyle = drag
    ? {
        transform: horizontal ? `translateX(${drag.x * 0.6}px)` : `translateY(${Math.max(0, drag.y)}px)`,
        opacity: horizontal ? 1 : Math.max(0.4, 1 - Math.max(0, drag.y) / 400)
      }
    : undefined;

  return (
    <div
      className={styles.modalOverlay}
      onClick={handleOverlayClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      role="dialog"
      aria-modal="true"
      aria-label={photoLabel}
    >
      <div className={styles.modalContent} ref={contentRef}>
        <button ref={closeRef} type="button" className={styles.modalCloseButton} onClick={onClose} aria-label="Close the photo">
          <FaTimes aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${styles.modalNavButton} ${styles.modalPrevButton}`}
          onClick={onPrev}
          disabled={!canGoPrev}
          aria-label="Previous photo"
        >
          <span aria-hidden="true">&lsaquo;</span>
        </button>
        <div
          className={`${styles.modalStage} ${drag ? styles.modalStageDragging : ''}`}
          style={{
            '--ratio': ratio,
            backgroundImage: photo.thumbUrl ? `url(${JSON.stringify(photo.thumbUrl)})` : undefined,
            ...dragStyle
          }}
        >
          <img
            key={photo.id}
            src={photo.previewUrl || photo.fullUrl}
            alt={photoLabel}
            className={styles.modalImage}
            draggable={false}
            onLoad={(e) => onImageLoad(photo, e)}
            onError={(e) => swapToBackup(e, photo.backupFullUrl)}
          />
        </div>
        <button
          type="button"
          className={`${styles.modalNavButton} ${styles.modalNextButton}`}
          onClick={onNext}
          disabled={!canGoNext}
          aria-label="Next photo"
        >
          <span aria-hidden="true">&rsaquo;</span>
        </button>

        <div className={styles.modalMeta}>
          <p>{photo.uploaderName || 'Unknown uploader'}</p>
          {dateLabel ? <span>{dateLabel}</span> : null}
          {countLabel ? (
            <span className={styles.modalCount} aria-hidden="true">
              {countLabel}
            </span>
          ) : null}
        </div>

        <div className={styles.modalActions}>
          <button type="button" className={styles.modalPill} onClick={() => downloadPhoto(photo)}>
            <FaDownload aria-hidden="true" className={styles.buttonIcon} />
            Save photo
          </button>
          <ReportButton kind="photo" targetId={String(photo.id)} eventId={eventId} what="this photo" className={styles.modalPill} onHidden={() => onHidden(photo)} />
          {showAdminActions && (
            <div className={styles.modalAdminActions}>
              <button type="button" onClick={() => onSetCover(photo)} disabled={busy}>
                Use as cover
              </button>
              <button type="button" onClick={onUnsetCover} disabled={busy}>
                Clear the cover
              </button>
              {/* Photos from the live site show on dev/UAT but can't be deleted there. */}
              {photo.inherited ? null : (
                <button type="button" onClick={() => onDelete(photo)} disabled={busy}>
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function EventPhotosClient({
  apiBase,
  siteSlug,
  eventSlug,
  // From our server (lib/galleryPass.js): lets this member see and add photos.
  pass,
  eventId,
  eventTitle,
  eventDate,
  eventPageHref,
  // The admin-only Event assets gallery: admin tools show without admin mode.
  assetsMode = false,
  // The night's page shows its name on the cover above: no title here.
  hideTitle = false
}) {
  const { adminMode } = useAdminMode();
  const [confirmDialog, confirm] = useConfirm();
  const { data: session, status: sessionStatus } = useSession();
  const router = useRouter();
  const [photos, setPhotos] = useState([]);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [columnCount, setColumnCount] = useState(3);

  useEffect(() => {
    // Four across on a wide screen, three on a tablet, two on a phone.
    const narrow = window.matchMedia('(max-width: 700px)');
    const medium = window.matchMedia('(max-width: 1100px)');
    const update = () => setColumnCount(narrow.matches ? 2 : medium.matches ? 3 : 4);
    update();
    narrow.addEventListener('change', update);
    medium.addEventListener('change', update);
    return () => {
      narrow.removeEventListener('change', update);
      medium.removeEventListener('change', update);
    };
  }, []);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [uploaderName, setUploaderName] = useState('');
  const [pendingUploaderName, setPendingUploaderName] = useState('');
  const [uploaderError, setUploaderError] = useState('');
  const [showUploaderPrompt, setShowUploaderPrompt] = useState(false);
  const [busyPhotoId, setBusyPhotoId] = useState('');
  const fileInputRef = useRef(null);
  const uploaderInputRef = useRef(null);

  // Requests to Pinstripe carry the pass. A newer one from the page is no reason
  // to load the photos again: passFetch gets its own once this one runs out.
  const send = useMemo(
    () => passFetch(pass, () => newGalleryPass(`/api/v1/events/${encodeURIComponent(eventId)}/gallery${assetsMode ? '?assets=1' : ''}`)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventId, assetsMode]
  );

  const encodedSiteSlug = encodeURIComponent(siteSlug);
  const encodedEventSlug = encodeURIComponent(eventSlug);
  const selectedPhotos = useMemo(
    () => photos.filter((photo) => selectedIds.has(photo.id)),
    [photos, selectedIds]
  );
  const selectedIndex = selectedPhoto
    ? photos.findIndex((photo) => photo.id === selectedPhoto.id)
    : -1;
  const canGoPrev = selectedIndex > 0;
  const canGoNext = selectedIndex >= 0 && selectedIndex < photos.length - 1;
  const hasMore = photos.length < total;
  const showAdminActions =
    (adminMode || assetsMode) && sessionStatus === 'authenticated' && session?.user?.role === 'ADMIN';

  // The name under each photo: the one this browser used last, else the
  // signed-in member's own ("Alfie @alfie.mcr").
  const sessionUser = session?.user;
  const memberUploaderName = useMemo(() => {
    if (!sessionUser) return '';
    const name = sessionUser.preferredName || sessionUser.firstName || '';
    const handle =
      sessionUser.instagramHandle && !sessionUser.instagramHandle.startsWith('noinsta_')
        ? `@${sessionUser.instagramHandle}`
        : '';
    return [name, handle].filter(Boolean).join(' ');
  }, [sessionUser]);

  useEffect(() => {
    let storedName = '';
    try {
      storedName = window.localStorage.getItem('pinstripeUploaderName') || '';
    } catch {
      storedName = '';
    }
    setUploaderName(storedName || memberUploaderName);
  }, [memberUploaderName]);

  useEffect(() => {
    if (!showUploaderPrompt) return;
    setPendingUploaderName(uploaderName);
    setUploaderError('');
    window.setTimeout(() => uploaderInputRef.current?.focus(), 0);
  }, [showUploaderPrompt, uploaderName]);

  // The photos shown now, for a quiet refresh to compare against.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  const lastLoadRef = useRef(0);

  // Load the first page (or the next one, appended). A quiet refresh (the
  // window regaining focus, or "Check for new photos") keeps the grid on
  // screen and merges in what's new; it returns how many photos are new.
  const loadPhotos = useCallback(
    async ({ nextPage = 1, append = false, quiet = false } = {}) => {
      if (!apiBase) {
        setLoading(false);
        setError('The photos aren’t available right now.');
        return 0;
      }

      lastLoadRef.current = Date.now();
      if (!quiet) setError('');
      if (!append && !quiet) setLoading(true);

      try {
        const params = new URLSearchParams({
          status: 'uploaded',
          page: String(nextPage),
          limit: String(PAGE_LIMIT)
        });
        const data = await send(
          buildApiUrl(
            apiBase,
            `/api/sites/${encodedSiteSlug}/events/${encodedEventSlug}/photos?${params.toString()}`
          ),
          { cache: 'no-store' }
        ).then((res) => (res.status === 404 ? { photos: [], total: 0 } : parseApiJson(res))); // not made yet: empty
        const nextPhotos = (data.photos || [])
          .map(normalisePhoto)
          .filter((photo) => photo.thumbUrl && photo.fullUrl);
        const serverTotal = Number(data.total) || 0;

        if (quiet) {
          const current = photosRef.current;
          const known = new Set(current.map((photo) => photo.id));
          const fresh = nextPhotos.filter((photo) => !known.has(photo.id));
          // The first page holds every photo: take it as is (so removed ones go).
          // Otherwise keep what's loaded and add the new ones at the end.
          const wholeSet = serverTotal <= nextPhotos.length;
          const merged = wholeSet ? nextPhotos : [...current, ...fresh];
          const same =
            merged.length === current.length && merged.every((photo, i) => photo.id === current[i].id);
          if (!same) {
            setPhotos(merged);
            const ids = new Set(merged.map((photo) => photo.id));
            setSelectedIds((currentSelection) => new Set([...currentSelection].filter((id) => ids.has(id))));
          }
          if (wholeSet) setPage(1);
          setTotal(serverTotal || merged.length);
          return fresh.length;
        }

        setPhotos((current) => (append ? [...current, ...nextPhotos] : nextPhotos));
        if (!append) {
          const ids = new Set(nextPhotos.map((photo) => photo.id));
          setSelectedIds((currentSelection) =>
            new Set([...currentSelection].filter((id) => ids.has(id)))
          );
        }
        setPage(Number(data.page) || nextPage);
        setTotal(serverTotal || nextPhotos.length);
        return 0;
      } catch (err) {
        // A quiet refresh that fails leaves the grid as it was.
        if (quiet) throw err;
        setError(friendlyError(err, 'Couldn’t load the photos. Try again in a moment.'));
        return 0;
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [apiBase, encodedEventSlug, encodedSiteSlug, send]
  );

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  // Coming back to the window picks up new photos without moving the page.
  useEffect(() => {
    function refreshQuietly() {
      if (document.hidden || Date.now() - lastLoadRef.current < 30000) return;
      loadPhotos({ quiet: true }).catch(() => {});
    }
    window.addEventListener('focus', refreshQuietly);
    return () => window.removeEventListener('focus', refreshQuietly);
  }, [loadPhotos]);

  const [checking, setChecking] = useState(false);
  async function checkForNewPhotos() {
    setChecking(true);
    try {
      const fresh = await loadPhotos({ quiet: true });
      if (fresh > 0) showFeedback('success', `${fresh} new ${fresh === 1 ? 'photo' : 'photos'}.`);
      else showFeedback('info', 'No new photos yet.');
    } catch (err) {
      showFeedback('error', friendlyError(err, 'Couldn’t check for new photos. Try again in a moment.'));
    } finally {
      setChecking(false);
    }
  }

  function toggleSelect(photoId) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  }

  function showFeedback(type, message) {
    setFeedback({ type, message });
    window.setTimeout(() => setFeedback(null), 3500);
  }

  async function getUploadToken(retry = true) {
    const res = await send(buildApiUrl(apiBase, '/api/public/upload-token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteSlug, eventSlug })
    });
    // No gallery: the photo service was away when this page opened. Our server makes it.
    if (res.status === 404 && retry) {
      await fetch(`/api/v1/events/${encodeURIComponent(eventId)}/gallery`, { cache: 'no-store' });
      return getUploadToken(false);
    }
    const data = await parseApiJson(res);
    if (!data?.token) {
      throw new Error('Photo uploads are not enabled for this gallery yet.');
    }
    return data.token;
  }

  async function handleFileChange(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    if (!apiBase) {
      showFeedback('error', 'NEXT_PUBLIC_PINSTRIPE_API_URL is not configured.');
      event.target.value = '';
      return;
    }

    const invalidFile = files.find(
      (file) => !isPhoto(file) || file.size > MAX_FILE_SIZE_BYTES
    );

    if (invalidFile) {
      showFeedback('error', PHOTO_WORDS);
      event.target.value = '';
      return;
    }

    if (!uploaderName.trim()) {
      showFeedback('error', 'Add your name and Instagram handle first.');
      setShowUploaderPrompt(true);
      event.target.value = '';
      return;
    }

    setUploading(true);
    setUploadProgress(15);
    setFeedback({ type: 'info', message: 'Getting ready…' });

    try {
      const token = await getUploadToken();
      setUploadProgress(35);

      const result = await sendPhotos({
        url: buildApiUrl(apiBase, `/api/sites/${encodedSiteSlug}/events/${encodedEventSlug}/photos/bulk-upload`),
        token,
        files,
        uploaderName: uploaderName.trim(),
        onProgress: (done) => setUploadProgress(Math.round(35 + done * 65))
      });
      showFeedback(result.failed.length ? 'error' : 'success', uploadedWords(result));
      await loadPhotos({ quiet: true }).catch(() => {});
    } catch (err) {
      showFeedback('error', friendlyError(err, 'Upload failed.'));
      await loadPhotos({ quiet: true }).catch(() => {}); // some may be in
    } finally {
      setUploading(false);
      setUploadProgress(0);
      event.target.value = '';
    }
  }

  async function handleDownloadSelected() {
    if (!selectedPhotos.length) return;
    const count = selectedPhotos.length;
    setFeedback({ type: 'info', message: `Saving ${count === 1 ? 'the photo' : `${count} photos`}…` });
    for (const photo of selectedPhotos) {
      await downloadPhoto(photo);
    }
    showFeedback('success', `${count === 1 ? 'Photo' : `${count} photos`} saved to your downloads.`);
  }

  async function handleSetCover(photo) {
    const coverImageUrl = photo.coverUrl || photo.thumbUrl || photo.previewUrl || photo.fullUrl;
    if (!coverImageUrl || !eventId) return;

    setBusyPhotoId(photo.id);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/cover`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coverImageUrl })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const authMessage =
          res.status === 401 || res.status === 403
            ? 'Log in as a Manchester admin before setting the cover image.'
            : null;
        throw new Error(authMessage || json?.error || 'Could not set cover image.');
      }
      showFeedback('success', 'Cover image updated.');
    } catch (err) {
      showFeedback('error', friendlyError(err, 'Could not set cover image.'));
    } finally {
      setBusyPhotoId('');
    }
  }

  async function handleUnsetCover() {
    if (!eventId) return;

    setBusyPhotoId('cover');
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/cover`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coverImageUrl: null })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const authMessage =
          res.status === 401 || res.status === 403
            ? 'Log in as a Manchester admin before changing the cover image.'
            : null;
        throw new Error(authMessage || json?.error || 'Could not unset cover image.');
      }
      showFeedback('success', 'Cover image unset. Photos OG will use the standard background.');
    } catch (err) {
      showFeedback('error', friendlyError(err, 'Could not unset cover image.'));
    } finally {
      setBusyPhotoId('');
    }
  }

  // It has gone from the gallery: deleted, or reported and hidden.
  function dropPhoto(photo) {
    setPhotos((current) => current.filter((item) => item.id !== photo.id));
    setSelectedIds((current) => {
      const next = new Set(current);
      next.delete(photo.id);
      return next;
    });
    if (selectedPhoto?.id === photo.id) {
      setSelectedPhoto(null);
    }
    setTotal((current) => Math.max(0, current - 1));
  }

  async function handleDeletePhoto(photo) {
    if (!eventId) return;
    const ok = await confirm({ title: 'Delete this photo from the gallery?', body: 'It can’t be put back.', action: 'Delete it', danger: true });
    if (!ok) return;

    setBusyPhotoId(photo.id);
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId)}/photos/${encodeURIComponent(photo.id)}`,
        { method: 'DELETE', credentials: 'same-origin' }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const authMessage =
          res.status === 401 || res.status === 403
            ? 'Log in as a Manchester admin before deleting photos.'
            : null;
        throw new Error(authMessage || json?.error || 'Could not delete photo.');
      }
      dropPhoto(photo);
      showFeedback('success', 'Photo deleted.');
    } catch (err) {
      showFeedback('error', friendlyError(err, 'Could not delete photo.'));
    } finally {
      setBusyPhotoId('');
    }
  }

  // The button that opened the prompt gets focus back when it closes.
  const uploaderTriggerRef = useRef(null);
  function openUploaderPrompt(event) {
    uploaderTriggerRef.current = event?.currentTarget || document.activeElement;
    setShowUploaderPrompt(true);
  }

  function returnFocusFromPrompt() {
    window.setTimeout(() => {
      const trigger = uploaderTriggerRef.current;
      if (trigger && document.contains(trigger)) trigger.focus();
    }, 0);
  }

  function confirmUploaderPrompt() {
    const trimmed = pendingUploaderName.trim();
    if (!trimmed) {
      setUploaderError('Add your name and Instagram handle.');
      uploaderInputRef.current?.focus();
      return;
    }
    setUploaderName(trimmed);
    try {
      window.localStorage.setItem('pinstripeUploaderName', trimmed);
    } catch {
      // Private browsing: the name is only kept for this visit.
    }
    setShowUploaderPrompt(false);
    // The picker opens over the page; afterwards focus is back on the button.
    returnFocusFromPrompt();
    window.setTimeout(() => fileInputRef.current?.click(), 0);
  }

  function cancelUploaderPrompt() {
    setShowUploaderPrompt(false);
    setUploaderError('');
    returnFocusFromPrompt();
  }

  function handleNextPhoto() {
    if (canGoNext) setSelectedPhoto(photos[selectedIndex + 1]);
  }

  function handlePrevPhoto() {
    if (canGoPrev) setSelectedPhoto(photos[selectedIndex - 1]);
  }

  // Closing the viewer puts focus back on the photo it was showing.
  const gridRef = useRef(null);
  const returnFocusRef = useRef(null);
  const closeViewer = useCallback(() => {
    setSelectedPhoto((current) => {
      returnFocusRef.current = current?.id || null;
      return null;
    });
  }, []);
  useEffect(() => {
    if (selectedPhoto || !returnFocusRef.current) return;
    const id = returnFocusRef.current;
    returnFocusRef.current = null;
    const tile = Array.from(gridRef.current?.querySelectorAll('[data-photo-id]') || []).find(
      (el) => el.getAttribute('data-photo-id') === id
    );
    tile?.focus({ preventScroll: true });
  }, [selectedPhoto]);

  // "Photo 3 of 79": each photo's place, for screen readers.
  const photoCount = total || photos.length;
  const photoNumber = useMemo(() => new Map(photos.map((photo, i) => [photo.id, i + 1])), [photos]);
  const photoLabel = (photo) => `Photo ${photoNumber.get(photo.id)} of ${Math.max(photoCount, photos.length)}`;

  // The shapes of photos listed on their side, learned as their pictures load
  // (lib/photoShape.js). Pictures that load in the same frame make one update.
  const [shapes, setShapes] = useState(() => new Map());
  const learnedRef = useRef(new Map());
  const shapesFrameRef = useRef(0);
  const learnShape = useCallback((photo, event) => {
    const ratio = correctedRatio(photo, event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
    if (!ratio || learnedRef.current.has(photo.id)) return;
    learnedRef.current.set(photo.id, ratio);
    window.cancelAnimationFrame(shapesFrameRef.current);
    shapesFrameRef.current = window.requestAnimationFrame(() => setShapes(new Map(learnedRef.current)));
  }, []);

  // Staggered columns: each photo goes in the shortest column so far. The
  // tiles stay in the page in photo order (so Tab and screen readers go 1, 2,
  // 3…) and CSS grid puts each one in its column.
  const placements = useMemo(() => placePhotos(photos, columnCount, shapes), [photos, columnCount, shapes]);

  // One photo card in the grid.
  const renderCard = (photo) => {
    const isSelected = selectedIds.has(photo.id);
    const place = placements.get(photo.id);
    return (
      <article
        key={photo.id}
        className={styles.photoCard}
        style={place ? { gridColumn: place.column, gridRow: `${place.row} / span ${place.span}` } : undefined}
      >
        <label className={styles.checkboxWrapper}>
          <input
            type="checkbox"
            className={styles.photoCheckbox}
            checked={isSelected}
            onChange={() => toggleSelect(photo.id)}
            title="Select to save several"
            aria-label={`Select to save several: ${photoLabel(photo)}`}
          />
        </label>
        <button
          type="button"
          data-photo-id={photo.id}
          className={`${styles.photoImageButton} ${isSelected ? styles.photoSelected : ''}`}
          onClick={() => (selectedIds.size ? toggleSelect(photo.id) : setSelectedPhoto(photo))}
          aria-label={photoLabel(photo)}
        >
          <img
            src={photo.thumbUrl}
            alt=""
            className={styles.photoImage}
            loading="lazy"
            decoding="async"
            onLoad={(e) => learnShape(photo, e)}
            onError={(e) => swapToBackup(e, photo.backupThumbUrl)}
          />
        </button>
        {showAdminActions && (
          <div className={styles.photoMeta}>
            <div className={styles.photoUploader}>{photo.uploaderName || 'Unknown'}</div>
            <div className={styles.adminPhotoActions}>
              <button
                type="button"
                onClick={() => handleSetCover(photo)}
                disabled={busyPhotoId === photo.id}
              >
                Set cover
              </button>
              {photo.inherited ? null : (
                <button
                  type="button"
                  onClick={() => handleDeletePhoto(photo)}
                  disabled={busyPhotoId === photo.id}
                  className={styles.deletePhotoButton}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  const selectedCount = selectedIds.size;
  const viewerOpen = Boolean(selectedPhoto);

  return (
    <>
      {/* The gallery goes inert while a photo is open, so Tab stays in the viewer. */}
      <section className={styles.galleryPage} inert={viewerOpen ? true : undefined}>
        {uploading && (
          <div className={styles.uploadOverlay} aria-live="polite">
            <div className={styles.uploadProgressBox}>
              <span>Adding your photos…</span>
              <div className={styles.uploadBarWrapper}>
                <div className={styles.uploadBar} style={{ width: `${uploadProgress}%` }} />
              </div>
              <div className={styles.uploadPercent}>{uploadProgress}%</div>
            </div>
          </div>
        )}

        <header className={styles.galleryHero}>
          <div className={styles.heroCopy}>
            {hideTitle ? null : <h1 className={styles.title}>{eventTitle}</h1>}
            <p className={styles.galleryStats} aria-live="polite">
              {loading ? null : (
                <span>{`${total || photos.length} ${(total || photos.length) === 1 ? 'photo' : 'photos'}`}</span>
              )}
            </p>
            {/* What the circles on the photos are for. It stays while you
                tick, so the grid doesn't move up under your finger. */}
            {!loading && photos.length > 1 ? (
              <p className={styles.selectHint}>
                <span className={styles.hintPointer}>To save several, point at a photo and tick its circle.</span>
                <span className={styles.hintTouch}>To save several, tick the circle on each photo.</span>
              </p>
            ) : null}
          </div>
          <div className={styles.galleryButtons}>
            <button
              type="button"
              onClick={openUploaderPrompt}
              disabled={uploading}
              className={buttonClass({ variant: 'line', size: 'sm' })}
            >
              <FaUpload aria-hidden="true" className={styles.buttonIcon} />
              Add your photos
            </button>
            {showAdminActions && (
              <button
                type="button"
                onClick={handleUnsetCover}
                disabled={busyPhotoId === 'cover'}
                className={buttonClass({ variant: 'line', size: 'sm', className: styles.adminButton })}
              >
                Clear the cover
              </button>
            )}
            <button
              type="button"
              onClick={checkForNewPhotos}
              disabled={checking || loading}
              className={buttonClass({ variant: 'line', size: 'sm' })}
            >
              <FaSyncAlt aria-hidden="true" className={styles.buttonIcon} />
              {checking ? 'Checking…' : 'Check for new photos'}
            </button>
            <TextLink tone="inline" href={eventPageHref} className={styles.back}>
              Back to the night
            </TextLink>
          </div>
        </header>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={PHOTO_ACCEPT}
          className={styles.hiddenInput}
          onChange={handleFileChange}
        />

        {showUploaderPrompt && (
          <div
            className={styles.uploaderOverlay}
            role="dialog"
            aria-modal="true"
            aria-labelledby="uploader-title"
            // Escape closes it wherever focus is inside (the field or a button).
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                cancelUploaderPrompt();
              }
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget) cancelUploaderPrompt();
            }}
          >
            <div className={styles.uploaderModal}>
              <SectionHeading id="uploader-title">Who’s adding these photos?</SectionHeading>
              <p>Your name shows next to each photo. Add your Instagram handle too, like this: Alfie @alfie.mcr</p>
              <Field
                ref={uploaderInputRef}
                label="Your name and Instagram handle"
                type="text"
                value={pendingUploaderName}
                onChange={(event) => {
                  setPendingUploaderName(event.target.value);
                  if (uploaderError) setUploaderError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') confirmUploaderPrompt();
                }}
                error={uploaderError || undefined}
              />
              <PhotoUse className={styles.photoUse} />
              <div className={styles.uploaderActions}>
                <button type="button" className={buttonClass({ variant: 'gold', size: 'sm' })} onClick={confirmUploaderPrompt}>
                  Choose photos
                </button>
                <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={cancelUploaderPrompt}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {feedback && (
          <div className={`${styles.feedbackMessage} ${styles[`feedback${feedback.type}`]}`} role="status">
            {feedback.message}
          </div>
        )}

        {error && <div className={`${styles.feedbackMessage} ${styles.feedbackerror}`} role="alert">{error}</div>}

        {loading ? (
          <EmptyState>Loading the photos…</EmptyState>
        ) : photos.length ? (
          <>
            {/* Staggered columns; the tiles stay in photo order in the page. */}
            <div className={styles.gridFrame}>
              <section
                ref={gridRef}
                className={styles.masonryGrid}
                style={{ '--cols': columnCount }}
                aria-label={`${eventTitle} photos`}
              >
                {photos.map(renderCard)}
              </section>
            </div>
            {hasMore && (
              <button
                type="button"
                className={buttonClass({ variant: 'line', className: styles.loadMoreButton })}
                onClick={() => loadPhotos({ nextPage: page + 1, append: true })}
              >
                Load more
              </button>
            )}
          </>
        ) : (
          <EmptyState
            action={
              <button type="button" className={buttonClass({ variant: 'gold' })} onClick={openUploaderPrompt}>
                Add your photos
              </button>
            }
          >
            No photos from this night yet. Took some? Add them here for everyone who was there.
          </EmptyState>
        )}

        {/* What's selected stays in reach while you scroll to choose more. */}
        {selectedCount > 0 ? (
          <div className={styles.selectionBar} role="region" aria-label="Selected photos">
            <span className={styles.selectionCount} aria-live="polite">
              {selectedCount} selected
            </span>
            <div className={styles.selectionActions}>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className={buttonClass({ variant: 'line', size: 'sm' })}
              >
                Clear
              </button>
              <button type="button" onClick={handleDownloadSelected} className={buttonClass({ variant: 'gold', size: 'sm' })}>
                <FaDownload aria-hidden="true" className={styles.buttonIcon} />
                Save {selectedCount}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {confirmDialog}

      {selectedPhoto && (
        <PhotoModal
          photo={selectedPhoto}
          ratio={photoRatio(selectedPhoto, shapes)}
          onImageLoad={learnShape}
          photoLabel={photoLabel(selectedPhoto)}
          countLabel={`${photoNumber.get(selectedPhoto.id)} of ${Math.max(photoCount, photos.length)}`}
          dateLabel={nightDate(eventDate)}
          eventId={eventId}
          onClose={closeViewer}
          onNext={handleNextPhoto}
          onPrev={handlePrevPhoto}
          canGoNext={canGoNext}
          canGoPrev={canGoPrev}
          showAdminActions={showAdminActions}
          busy={busyPhotoId === selectedPhoto.id}
          onSetCover={handleSetCover}
          onUnsetCover={handleUnsetCover}
          onDelete={handleDeletePhoto}
          onHidden={(photo) => {
            dropPhoto(photo);
            router.refresh(); // it may have been the cover up there
          }}
        />
      )}
    </>
  );
}
