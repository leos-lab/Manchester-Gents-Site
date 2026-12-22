import { File, UploadType } from 'expo-file-system';

// A file for FormData uploads. Expo's fetch (the app's global fetch since
// SDK 58) reads parts through bytes(); React Native's { uri } parts aren't
// supported and the upload never leaves the phone. Name and type are set
// explicitly because servers check the image type: taken from the file
// itself, since the picker can report HEIC for a photo it saved as JPEG.
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };

export const fileType = ({ uri, mimeType = 'image/jpeg' }) => TYPES[uri.split('?')[0].split('.').pop()?.toLowerCase()] || mimeType;

export function filePart({ uri, mimeType, fileName = 'photo.jpg' }) {
  const file = new File(uri);
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  const type = fileType({ uri, mimeType });
  const name = TYPES[ext] ? fileName.replace(/\.[a-z0-9]+$/i, '') + '.' + ext : fileName;
  return { name, type, bytes: () => file.bytes() };
}

// Posts one file as a multipart form's `file`, saying how far it's got (0 to
// 1), which fetch can't. Resolves { status, body } whatever the answer.
export const uploadFile = (url, asset, { headers, onProgress, signal }) =>
  new File(asset.uri).upload(url, {
    uploadType: UploadType.MULTIPART,
    // iOS's background session (the default) waits for a connection for as
    // long as it takes, so with none a photo would sit at 0% and never say it
    // hadn't gone. This one fails, and the chat tries again (photoQueue.js).
    // Leaving the app may stop one: it goes again on coming back.
    // Never leave this out: the background session also killed the app on
    // every photo (a main-thread check fails as iOS sets it up; seen on
    // iPhones on 2026-12-22, expo-file-system 58).
    sessionType: 'foreground',
    fieldName: 'file',
    mimeType: fileType(asset),
    headers,
    signal,
    onProgress: ({ bytesSent, totalBytes }) => totalBytes > 0 && onProgress?.(Math.min(1, bytesSent / totalBytes))
  });

// Picker options so iPhone photos (often HEIC) arrive as JPEG, which every
// upload accepts. Every picker call also passes a quality below 1, so
// expo-image-picker re-encodes the photo, which drops its EXIF data and with
// it the location the picker's "Location Included" refers to (admin L13).
// Keep quality below 1 on any new picker call.
export const COMPATIBLE_PHOTOS = { preferredAssetRepresentationMode: 'compatible' };
