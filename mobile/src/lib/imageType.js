// What kind of picture a downloaded file is, from its first bytes. Pinstripe's
// original URLs end "?v=original" with no extension, so the URL can't say,
// and a PNG or GIF saved as ".jpg" confuses Photos and the share sheet.
// Returns the extension ('jpg', 'png', 'gif', 'webp', 'heic', 'avif'), or null
// when the bytes aren't a picture (an error page, say).
export function imageExtension(bytes) {
  const b = bytes ? Array.from(bytes.slice(0, 16)) : [];
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return 'heic';
    if (/^avi[fs]$/.test(brand)) return 'avif';
  }
  return null;
}

// The extension of a file name ("IMG_0042.PNG" → "png"), or null.
export function fileExtension(name) {
  const ext = String(name || '')
    .match(/\.([a-z0-9]{2,5})$/i)?.[1]
    ?.toLowerCase();
  if (!ext) return null;
  return ext === 'jpeg' ? 'jpg' : ext;
}

// A web page or JSON error instead of a picture (it starts with "<" or "{").
export function isTextReply(bytes) {
  const b = bytes ? Array.from(bytes.slice(0, 64)) : [];
  const first = b.find((c) => ![0x20, 0x09, 0x0a, 0x0d, 0xef, 0xbb, 0xbf].includes(c));
  return first === 0x3c || first === 0x7b;
}
