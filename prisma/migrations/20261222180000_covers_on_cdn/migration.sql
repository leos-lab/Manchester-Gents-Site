-- Night covers come from the photo CDN (cdn.pinstripehq.com). Data only.
-- 1. The one cover still on ImgBB: the same photo, from the club's own storage.
UPDATE "Event"
SET "coverImageUrl" = 'https://cdn.pinstripehq.com/photos/cmp2tshms000ea59e551nrqvc/display.webp'
WHERE "coverImageUrl" = 'https://i.ibb.co/j9dcjkGs/120526160858-MG26-Apr-01-001-png.png';

-- 2. Covers saved with the photo service's direct address, at the same size.
UPDATE "Event"
SET "coverImageUrl" = regexp_replace(
  "coverImageUrl",
  '^https://api\.pinstripehq\.com/api/photos/([A-Za-z0-9_-]+)/file\?v=(thumb|medium|display)(&f=webp)?$',
  'https://cdn.pinstripehq.com/photos/\1/\2.webp'
)
WHERE "coverImageUrl" ~ '^https://api\.pinstripehq\.com/api/photos/[A-Za-z0-9_-]+/file\?v=(thumb|medium|display)(&f=webp)?$';
