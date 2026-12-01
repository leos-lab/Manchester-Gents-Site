'use client';

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { FaDownload, FaSyncAlt, FaTimes, FaUpload } from 'react-icons/fa';
import ReportButton from '@/components/ui/ReportButton';
import { useAdminMode } from '@/components/AdminModeProvider';

import Field from '@/components/ui/Field';
import EmptyState from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import styles from './page.module.css';
import { buttonClass } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import SectionHeading from '@/components/ui/SectionHeading';

const PAGE_LIMIT = 100;
const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;
const ACCEPTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function buildApiUrl(apiBase, path) {
  return `${apiBase}${path}`;
}

// Swap a broken image to its ImgBB backup (once).
function swapToBackup(event, backupUrl) {
  const img = event.currentTarget;
  if (backupUrl && img.src !== backupUrl) img.src = backupUrl;
}

function getPhotoAsset(photo) {
  return photo.assets?.[0] || null;
}

// assets[0] is served by Pinstripe itself (its 400px thumb suits the grid);
// assets[1] is the ImgBB backup, used if an image fails to load.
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
    backupFullUrl: backup?.url || backup?.displayUrl || '',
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

function PhotoModal({
  photo,
  // "Photo 3 of 79", for screen readers (not the file's name).
  photoLabel,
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
  onDelete
}) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event) {
      // The report dialog handles its own keys.
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' && canGoNext) onNext();
      if (event.key === 'ArrowLeft' && canGoPrev) onPrev();
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [canGoNext, canGoPrev, onClose, onNext, onPrev]);

  function handleOverlayClick(event) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <div className={styles.modalOverlay} onClick={handleOverlayClick} role="dialog" aria-modal="true">
      <div className={styles.modalContent}>
        <button type="button" className={styles.modalCloseButton} onClick={onClose} aria-label="Close image">
          <FaTimes aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${styles.modalNavButton} ${styles.modalPrevButton}`}
          onClick={onPrev}
          disabled={!canGoPrev}
          aria-label="Previous image"
        >
          <span aria-hidden="true">&lsaquo;</span>
        </button>
        <img src={photo.previewUrl || photo.fullUrl} alt={photoLabel} className={styles.modalImage} onError={(e) => swapToBackup(e, photo.backupFullUrl)} />
        <button
          type="button"
          className={`${styles.modalNavButton} ${styles.modalNextButton}`}
          onClick={onNext}
          disabled={!canGoNext}
          aria-label="Next image"
        >
          <span aria-hidden="true">&rsaquo;</span>
        </button>

        <div className={styles.modalMeta}>
          <p>{photo.uploaderName || 'Unknown uploader'}</p>
          {dateLabel ? <span>{dateLabel}</span> : null}
        </div>

        <div className={styles.modalActions}>
          <button type="button" className={styles.modalPill} onClick={() => downloadPhoto(photo)}>
            <FaDownload aria-hidden="true" className={styles.buttonIcon} />
            Save photo
          </button>
          <ReportButton kind="photo" targetId={String(photo.id)} eventId={eventId} what="this photo" className={styles.modalPill} />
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

  useEffect(() => {
    const storedName = window.localStorage.getItem('pinstripeUploaderName') || '';
    setUploaderName(storedName);
  }, []);

  useEffect(() => {
    if (!showUploaderPrompt) return;
    setPendingUploaderName(uploaderName);
    setUploaderError('');
    window.setTimeout(() => uploaderInputRef.current?.focus(), 0);
  }, [showUploaderPrompt, uploaderName]);

  const loadPhotos = useCallback(
    async ({ nextPage = 1, append = false } = {}) => {
      if (!apiBase) {
        setLoading(false);
        setError('NEXT_PUBLIC_PINSTRIPE_API_URL is not configured.');
        return;
      }

      setError('');
      if (!append) setLoading(true);

      try {
        const params = new URLSearchParams({
          status: 'uploaded',
          page: String(nextPage),
          limit: String(PAGE_LIMIT),
          createIfMissing: 'true',
          eventTitle
        });
        if (eventDate) {
          params.set('eventDate', eventDate);
        }
        const data = await fetch(
          buildApiUrl(
            apiBase,
            `/api/sites/${encodedSiteSlug}/events/${encodedEventSlug}/photos?${params.toString()}`
          ),
          { cache: 'no-store' }
        ).then(parseApiJson);
        const nextPhotos = (data.photos || [])
          .map(normalisePhoto)
          .filter((photo) => photo.thumbUrl && photo.fullUrl);

        setPhotos((current) => (append ? [...current, ...nextPhotos] : nextPhotos));
        if (!append) {
          const ids = new Set(nextPhotos.map((photo) => photo.id));
          setSelectedIds((currentSelection) =>
            new Set([...currentSelection].filter((id) => ids.has(id)))
          );
        }
        setPage(Number(data.page) || nextPage);
        setTotal(Number(data.total) || nextPhotos.length);
      } catch (err) {
        setError(err.message || 'Could not load gallery.');
      } finally {
        setLoading(false);
      }
    },
    [apiBase, encodedEventSlug, encodedSiteSlug, eventDate, eventTitle]
  );

  useEffect(() => {
    loadPhotos();
  }, [loadPhotos]);

  useEffect(() => {
    window.addEventListener('focus', loadPhotos);
    return () => window.removeEventListener('focus', loadPhotos);
  }, [loadPhotos]);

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

  async function getUploadToken() {
    const res = await fetch(buildApiUrl(apiBase, '/api/public/upload-token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteSlug, eventSlug })
    });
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
      (file) => !ACCEPTED_MIME_TYPES.has(file.type) || file.size > MAX_FILE_SIZE_BYTES
    );

    if (invalidFile) {
      showFeedback('error', 'Use JPG, PNG, WebP, or GIF files under 20 MB.');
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

      const form = new FormData();
      files.forEach((file) => form.append('images[]', file));
      form.append('uploaderName', uploaderName.trim());
      form.append('source', 'website');

      await fetch(
        buildApiUrl(
          apiBase,
          `/api/sites/${encodedSiteSlug}/events/${encodedEventSlug}/photos/bulk-upload`
        ),
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form
        }
      ).then(parseApiJson);

      setUploadProgress(100);
      showFeedback('success', `${files.length} ${files.length === 1 ? 'photo' : 'photos'} added.`);
      await loadPhotos();
    } catch (err) {
      showFeedback('error', err.message || 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      event.target.value = '';
    }
  }

  async function handleDownloadSelected() {
    if (!selectedPhotos.length) return;
    setFeedback({ type: 'info', message: 'Getting your downloads ready…' });
    for (const photo of selectedPhotos) {
      await downloadPhoto(photo);
    }
    showFeedback('success', `${selectedPhotos.length} download${selectedPhotos.length === 1 ? '' : 's'} started.`);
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
      showFeedback('error', err.message || 'Could not set cover image.');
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
      showFeedback('error', err.message || 'Could not unset cover image.');
    } finally {
      setBusyPhotoId('');
    }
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
      showFeedback('success', 'Photo deleted.');
    } catch (err) {
      showFeedback('error', err.message || 'Could not delete photo.');
    } finally {
      setBusyPhotoId('');
    }
  }

  function openUploaderPrompt() {
    setShowUploaderPrompt(true);
  }

  function confirmUploaderPrompt() {
    const trimmed = pendingUploaderName.trim();
    if (!trimmed) {
      setUploaderError('Add your name and Instagram handle.');
      return;
    }
    setUploaderName(trimmed);
    window.localStorage.setItem('pinstripeUploaderName', trimmed);
    setShowUploaderPrompt(false);
    window.setTimeout(() => fileInputRef.current?.click(), 0);
  }

  function cancelUploaderPrompt() {
    setShowUploaderPrompt(false);
    setUploaderError('');
  }

  function handleNextPhoto() {
    if (canGoNext) setSelectedPhoto(photos[selectedIndex + 1]);
  }

  function handlePrevPhoto() {
    if (canGoPrev) setSelectedPhoto(photos[selectedIndex - 1]);
  }

  // "Photo 3 of 79": each photo's place, for screen readers.
  const photoCount = total || photos.length;
  const photoNumber = useMemo(() => new Map(photos.map((photo, i) => [photo.id, i + 1])), [photos]);
  const photoLabel = (photo) => `Photo ${photoNumber.get(photo.id)} of ${Math.max(photoCount, photos.length)}`;

  // One photo card in the grid.
  const renderCard = (photo) => {
    const isSelected = selectedIds.has(photo.id);
    return (
      <article key={photo.id} className={styles.photoCard}>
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
                width={photo.width || undefined}
                height={photo.height || undefined}
                style={photo.width && photo.height ? { aspectRatio: `${photo.width} / ${photo.height}` } : undefined}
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

  // Columns for the grid: 4, 3 or 2 by screen width.
  const masonryColumns = useMemo(() => {
    const columns = Array.from({ length: columnCount }, () => []);
    const heights = new Array(columnCount).fill(0);
    for (const photo of photos) {
      const i = heights.indexOf(Math.min(...heights));
      columns[i].push(photo);
      heights[i] += photo.width && photo.height ? photo.height / photo.width : 1.25;
    }
    return columns;
  }, [photos, columnCount]);

  return (
    <section className={styles.galleryPage}>
      {confirmDialog}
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
            <span>{loading ? 'Loading the photos' : `${total || photos.length} ${(total || photos.length) === 1 ? 'photo' : 'photos'}`}</span>
            {selectedIds.size > 0 && <span>{selectedIds.size} selected</span>}
          </p>
        </div>
        <div className={styles.galleryButtons}>
          {selectedIds.size > 0 ? (
            <button type="button" onClick={handleDownloadSelected} className={buttonClass({ variant: 'gold', size: 'sm' })}>
              <FaDownload aria-hidden="true" className={styles.buttonIcon} />
              Download {selectedIds.size}
            </button>
          ) : null}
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
          <button type="button" onClick={() => loadPhotos()} className={buttonClass({ variant: 'line', size: 'sm' })}>
            <FaSyncAlt aria-hidden="true" className={styles.buttonIcon} />
            Check for new photos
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
        accept="image/jpeg,image/png,image/webp,image/gif"
        className={styles.hiddenInput}
        onChange={handleFileChange}
      />

      {showUploaderPrompt && (
        <div className={styles.uploaderOverlay} role="dialog" aria-modal="true" aria-labelledby="uploader-title">
          <div className={styles.uploaderModal}>
            <SectionHeading id="uploader-title">Who’s adding these photos?</SectionHeading>
            <p>Your name shows next to each photo. Add your Instagram handle too, like this: Alfie @alfie.mcr</p>
            <Field
              ref={uploaderInputRef}
              label="Your name and Instagram handle"
              type="text"
              value={pendingUploaderName}
              onChange={(event) => setPendingUploaderName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') confirmUploaderPrompt();
                if (event.key === 'Escape') cancelUploaderPrompt();
              }}
              error={uploaderError || undefined}
            />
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

      {error && <div className={`${styles.feedbackMessage} ${styles.feedbackerror}`}>{error}</div>}

      {loading ? (
        <EmptyState>Loading the photos…</EmptyState>
      ) : photos.length ? (
        <>
          {/* Staggered columns, filled in order (each photo goes in the shortest
              column) so the grid reads left to right, then down. */}
          <section className={styles.masonryGrid} aria-label={`${eventTitle} photos`}>
            {masonryColumns.map((column, i) => (
              <div key={i} className={styles.masonryColumn}>
                {column.map(renderCard)}
              </div>
            ))}
          </section>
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

      {selectedPhoto && (
        <PhotoModal
          photo={selectedPhoto}
          photoLabel={photoLabel(selectedPhoto)}
          dateLabel={nightDate(eventDate)}
          eventId={eventId}
          onClose={() => setSelectedPhoto(null)}
          onNext={handleNextPhoto}
          onPrev={handlePrevPhoto}
          canGoNext={canGoNext}
          canGoPrev={canGoPrev}
          showAdminActions={showAdminActions}
          busy={busyPhotoId === selectedPhoto.id}
          onSetCover={handleSetCover}
          onUnsetCover={handleUnsetCover}
          onDelete={handleDeletePhoto}
        />
      )}
    </section>
  );
}
