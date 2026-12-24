'use client';

import { buttonClass } from '@/components/ui/Button';

import { useState, useEffect, useCallback, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import Cropper from 'react-easy-crop';
import 'react-easy-crop/react-easy-crop.css';
import { getCroppedImage, pictureToCrop } from '@/lib/cropImage';
import Image from 'next/image';
import { photoSrc } from '@/lib/memberPhotoRef';
import { REFERENCE_PHOTO_NOTE } from '@/lib/consentContent';
import { friendlyError } from '@/lib/friendlyError';
import { STILL_ACCEPT } from '@/lib/photoUpload';
import { photoProblem } from '@/lib/referencePhoto';

export default function ProfilePhotoUploader({
  value,
  onChange,
  disabled = false,
  required = false,
  label = 'Private reference photo',
  note = REFERENCE_PHOTO_NOTE
}) {
  const [isOpening, setIsOpening] = useState(false);
  const [isOriginalUploading, setIsOriginalUploading] = useState(false);
  const [isCroppedUploading, setIsCroppedUploading] = useState(false);
  const [error, setError] = useState(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
  const [cropSource, setCropSource] = useState(null);
  // Where focus goes when the crop dialog closes, if its opener has gone.
  const uploaderRef = useRef(null);
  const [cropSourceIsObjectUrl, setCropSourceIsObjectUrl] = useState(false);
  const [showCropper, setShowCropper] = useState(false);
  const [isPortalReady, setIsPortalReady] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [originalUpload, setOriginalUpload] = useState(null);
  // Fresh uploads come back with a short-lived preview link; saved photos are
  // shown through /api/member-photos (see photoSrc).
  const [previews, setPreviews] = useState({});
  const viewUrl = (ref, size = 'display') => (ref ? previews[ref] || photoSrc(ref, size) : null);
  const uploadPhoto = async (file, variant) => {
    const result = await uploadMemberPhotoFile(file, variant);
    if (result?.previewUrl) setPreviews((current) => ({ ...current, [result.url]: result.previewUrl }));
    return result;
  };

  useEffect(() => () => {
    if (cropSource && cropSourceIsObjectUrl) {
      URL.revokeObjectURL(cropSource);
    }
  }, [cropSource, cropSourceIsObjectUrl]);

  const handleFileSelection = async (event) => {
    const file = event.target.files?.[0];
    // So the same photo can be chosen again after cancelling the crop.
    event.target.value = '';
    if (!file) {
      return;
    }
    const problem = photoProblem(file);
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setIsOpening(true);
    let blobUrl;
    try {
      blobUrl = await pictureToCrop(file);
    } catch (openError) {
      setError(friendlyError(openError, 'We couldn’t open that photo. Try again, or use a JPG.'));
      return;
    } finally {
      setIsOpening(false);
    }
    if (cropSource && cropSourceIsObjectUrl) {
      URL.revokeObjectURL(cropSource);
    }
    setSelectedFile(file);
    setOriginalUpload(null);
    setCropSourceIsObjectUrl(true);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCropSource(blobUrl);
    setShowCropper(true);
  };

  const onCropComplete = useCallback((_, croppedPixels) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  useEffect(() => {
    setIsPortalReady(true);
  }, []);

  useEffect(() => {
    if (!isPortalReady || !showCropper) {
      return undefined;
    }

    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const originalBodyPadding = document.body.style.paddingRight;

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.body.style.paddingRight = originalBodyPadding;
    };
  }, [showCropper, isPortalReady]);

  const handleCropConfirm = async () => {
    if (!cropSource || !croppedAreaPixels) {
      setError('Please adjust the crop before saving.');
      return;
    }
    setError(null);
    setIsCroppedUploading(true);
    try {
      let originalUrl = value?.originalUrl || originalUpload?.url || null;
      if (selectedFile) {
        setIsOriginalUploading(true);
        const uploadedOriginal = await uploadPhoto(selectedFile, 'original');
        originalUrl = uploadedOriginal.url;
        setOriginalUpload(uploadedOriginal);
        setSelectedFile(null);
      }
      const blob = await getCroppedImage(cropSource, croppedAreaPixels);
      const file = new File([blob], 'profile-cropped.jpg', { type: 'image/jpeg' });
      const croppedUpload = await uploadPhoto(file, 'cropped');
      onChange({
        originalUrl: originalUrl || value?.originalUrl || '',
        croppedUrl: croppedUpload.url
      });
      if (cropSource && cropSourceIsObjectUrl) {
        URL.revokeObjectURL(cropSource);
      }
      setCropSource(null);
      setCropSourceIsObjectUrl(false);
      setShowCropper(false);
    } catch (cropError) {
      setError(friendlyError(cropError, 'Couldn’t save the crop. Try again.'));
    } finally {
      setIsCroppedUploading(false);
      setIsOriginalUploading(false);
    }
  };

  const handleRemovePhoto = () => {
    onChange({ originalUrl: '', croppedUrl: '' });
    if (cropSource && cropSourceIsObjectUrl) {
      URL.revokeObjectURL(cropSource);
    }
    setCropSource(null);
    setCropSourceIsObjectUrl(false);
    setSelectedFile(null);
    setOriginalUpload(null);
    setShowCropper(false);
    setError(null);
  };

  const handleReCrop = () => {
    if (value?.originalUrl) {
      if (cropSource && cropSourceIsObjectUrl) {
        URL.revokeObjectURL(cropSource);
      }
      setCropSource(viewUrl(value.originalUrl));
      setCropSourceIsObjectUrl(false);
      setZoom(1);
      setCrop({ x: 0, y: 0 });
      setSelectedFile(null);
      setShowCropper(true);
    }
  };

  const handleCropCancel = () => {
    if (cropSource && cropSourceIsObjectUrl) {
      URL.revokeObjectURL(cropSource);
    }
    setCropSource(null);
    setCropSourceIsObjectUrl(false);
    setSelectedFile(null);
    setOriginalUpload(null);
    setShowCropper(false);
    setIsOriginalUploading(false);
    setIsCroppedUploading(false);
    setError(null);
  };

  return (
    <>
      <div className="uploader" ref={uploaderRef}>
        <p className="upload-title">
          {label}
          {required ? '' : ' (optional)'}
        </p>
        {note ? <p className="upload-note">{note}</p> : null}
        {/* The browser's file input, as one of the site's buttons. */}
        <label className={`${buttonClass({ variant: 'line', size: 'sm' })} upload-button`}>
          {value?.croppedUrl ? 'Choose a different photo' : 'Choose a photo'}
          <input
            type="file"
            accept={STILL_ACCEPT}
            onChange={handleFileSelection}
            disabled={disabled || isOpening || isOriginalUploading || isCroppedUploading}
            aria-required={required}
            aria-label={`${label}: ${value?.croppedUrl ? 'choose a different photo' : 'choose a photo'}`}
          />
        </label>
        {isOpening && <p className="upload-status" role="status">Opening your photo…</p>}
        {(isOriginalUploading || isCroppedUploading) && <p className="upload-status">Uploading…</p>}
        {error && <p className="upload-error">{error}</p>}
        {value?.croppedUrl ? (
          <div className="preview">
            <Image
              src={viewUrl(value.croppedUrl, 'medium')}
              unoptimized
              alt="Profile reference"
              width={96}
              height={96}
              className="preview-image"
            />
            <div className="preview-actions">
              <button type="button" onClick={handleReCrop} disabled={disabled}>
                Adjust the crop
              </button>
              <button type="button" onClick={handleRemovePhoto} disabled={disabled}>
                Remove
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {showCropper && cropSource && (
        isPortalReady
          ? createPortal(
              <CropperModal
                image={cropSource}
                crop={crop}
                zoom={zoom}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
                onCancel={handleCropCancel}
                onConfirm={handleCropConfirm}
                isSaving={isCroppedUploading}
                fallbackRef={uploaderRef}
              />,
              document.body
            )
          : null
      )}
      <style jsx>{`
        .uploader {
          display: flex;
          flex-direction: column;
          gap: 0.6rem;
        }
        .upload-title {
          margin: 0;
          font-size: 15px;
          font-weight: 600;
          color: #f7f4ed;
        }
        .upload-note {
          margin: 0;
          max-width: 36rem;
          font-size: 14px;
          line-height: 1.5;
          color: rgba(247, 244, 237, 0.75);
        }
        .upload-button {
          position: relative;
          align-self: flex-start;
          cursor: pointer;
        }
        .upload-button input[type='file'] {
          position: absolute;
          width: 1px;
          height: 1px;
          opacity: 0;
          pointer-events: none;
        }
        .upload-button:focus-within {
          outline: 2px solid #ffd460;
          outline-offset: 3px;
        }
        .upload-status {
          margin: 0;
          font-size: 14px;
          color: rgba(247, 244, 237, 0.75);
        }
        .upload-error {
          margin: 0;
          font-size: 0.8rem;
          color: #ff9f9f;
        }
        .preview {
          display: inline-flex;
          flex-direction: column;
          gap: 0.4rem;
          width: fit-content;
        }
        .preview-image {
          width: 96px;
          height: 96px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          object-fit: cover;
        }
        .preview-actions {
          display: flex;
          gap: 0.5rem;
        }
        .preview-actions button {
          background: transparent;
          border: 1px solid rgba(255, 255, 255, 0.18);
          border-radius: 999px;
          min-height: 36px;
          padding: 0.3rem 0.9rem;
          font-size: 0.85rem;
          color: #ffd460;
          cursor: pointer;
        }
      `}</style>
    </>
  );
}

async function uploadMemberPhotoFile(file, variant) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('variant', variant);

  const response = await fetch('/api/profile/photo', {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data?.error || 'Unable to upload image.');
  }

  return response.json();
}

function CropperModal({
  image,
  crop,
  zoom,
  onCropChange,
  onZoomChange,
  onCropComplete,
  onCancel,
  onConfirm,
  isSaving,
  fallbackRef
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const savingRef = useRef(isSaving);
  savingRef.current = isSaving;

  // Take focus on open, keep Tab inside, close on Escape, and give focus
  // back to whatever opened it.
  useEffect(() => {
    const opener = document.activeElement;
    const fallback = fallbackRef?.current;
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!savingRef.current) cancelRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      // After the state settles (the file input is disabled while it uploads):
      // the opener if it can still take focus, else the uploader's first control.
      window.setTimeout(() => {
        const usable = (el) => el && el.isConnected && !el.disabled && el !== document.body;
        if (usable(opener)) opener.focus();
        else fallback?.querySelector('input[type="file"]:not([disabled]), button:not([disabled])')?.focus();
      }, 0);
    };
  }, [fallbackRef]);

  return (
    <div className="cropper-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef}>
      <div className="cropper-container">
        <div className="cropper-head">
          <h2 id={titleId}>Adjust the crop</h2>
          <button
            type="button"
            className="close-button"
            onClick={onCancel}
            disabled={isSaving}
            aria-label="Close without saving"
            ref={closeRef}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <p className="cropper-hint">Drag the photo to centre your face in the circle.</p>
        <div className="cropper-frame">
          <Cropper
            image={image}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape="round"
            showGrid={false}
            onCropChange={onCropChange}
            onZoomChange={onZoomChange}
            onCropComplete={onCropComplete}
          />
        </div>
        <div className="cropper-controls">
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="3"
              step="0.1"
              value={zoom}
              onChange={(event) => onZoomChange(Number(event.target.value))}
            />
          </label>
          <div className="cropper-buttons">
            <button type="button" onClick={onCancel} disabled={isSaving}>
              Cancel
            </button>
            <button type="button" onClick={onConfirm} disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save crop'}
            </button>
          </div>
        </div>
      </div>
      <style jsx>{`
        .cropper-overlay {
          position: fixed;
          inset: 0;
          background: rgba(10, 18, 30, 0.95);
          display: flex;
          z-index: 1000;
          padding: clamp(1rem, 4vw, 2.5rem);
          box-sizing: border-box;
          overscroll-behavior: contain;
        }
        .cropper-container {
          position: relative;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: clamp(1rem, 2.5vw, 1.75rem);
          background: rgba(11, 21, 35, 0.92);
          border-radius: clamp(12px, 2vw, 22px);
          border: 1px solid rgba(255, 255, 255, 0.08);
          box-shadow: 0 40px 80px rgba(4, 8, 16, 0.6);
          padding: clamp(1rem, 3vw, 2rem);
          overflow: hidden;
          box-sizing: border-box;
        }
        .cropper-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
        }
        .cropper-head h2 {
          margin: 0;
          font-family: var(--font-body, Inter, system-ui, sans-serif);
          font-size: 20px;
          font-weight: 600;
          color: #f7f4ed;
        }
        .cropper-hint {
          margin: -0.5rem 0 0;
          font-size: 14px;
          color: rgba(247, 244, 237, 0.75);
        }
        .close-button {
          flex: none;
          background: rgba(15, 23, 39, 0.75);
          border: 1px solid rgba(255, 255, 255, 0.15);
          border-radius: 999px;
          width: 36px;
          height: 36px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #ffd460;
          cursor: pointer;
        }
        .close-button:hover {
          border-color: #ffd460;
        }
        .close-button:focus-visible,
        .cropper-buttons button:focus-visible,
        .cropper-controls input[type='range']:focus-visible {
          outline: 2px solid #ffd460;
          outline-offset: 2px;
        }
        .close-button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .cropper-frame {
          position: relative;
          flex: 1;
          min-height: 0;
          border-radius: clamp(12px, 2vw, 22px);
          overflow: hidden;
          background: rgba(6, 12, 20, 0.9);
          touch-action: none;
        }
        .cropper-frame :global(.reactEasyCrop_Container) {
          position: absolute !important;
          inset: 0;
        }
        .cropper-frame :global(.reactEasyCrop_CropArea) {
          border-radius: 50% !important;
        }
        .cropper-controls {
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
          padding: clamp(0.75rem, 2vw, 1.25rem);
          border-radius: clamp(12px, 2vw, 18px);
          background: rgba(8, 16, 28, 0.85);
          backdrop-filter: blur(12px);
        }
        .cropper-controls label {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          font-size: 0.9rem;
        }
        .cropper-controls input[type='range'] {
          width: 100%;
          accent-color: #ffd460;
        }
        .cropper-buttons {
          display: flex;
          justify-content: flex-end;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .cropper-buttons button {
          padding: 0.65rem 1rem;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: transparent;
          color: var(--color-gold);
          font-size: 0.9rem;
        }
        .cropper-buttons button:last-child {
          background: linear-gradient(120deg, var(--color-gold), var(--color-amber));
          color: #0f1727;
          border: none;
        }
        .cropper-buttons button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        @media (max-width: 720px) {
          .cropper-overlay {
            padding: 0.5rem;
          }
          .cropper-container {
            border-radius: 0;
            padding: 1rem;
          }
          .close-button {
            width: 40px;
            height: 40px;
          }
          .cropper-controls {
            padding: 0.75rem;
          }
        }
      `}</style>
    </div>
  );
}
