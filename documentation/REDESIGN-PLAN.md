# Redesign build plan: "Tonight + the cover" (approved 2026-11-30)

Approved mock-ups: `documentation/mockups/tonight-and-cover.html` (the system),
`all-pages-members.html` and `all-pages-admin.html` (every page). Theme unchanged:
navy #1c2837, deeper #141d29, gold #ffd460, cream #f7f4ed, steel #2d4059, Thelorin
for night names, the wordmark and big sentences only; Inter for everything else.
Rules: UK English, sentence case, no all-caps labels, no eyebrow labels, no "A · B"
meta strings, no "→", no single-word colour accents, no stat tiles, no tailoring
motifs. Photo consent is deprecated: the photography notice replaces it. The
reference photo is "a clear photo that shows your face, or something that makes
you easy to recognise", suit optional, team-only.

## Wave 1: foundation (one track)
- `lib/tonight.js`: the phase of a night (`announced` weeks before, `thisWeek`,
  `tonight`, `after` until the next night takes over) and its sentence, from the
  event's start time and venue, Europe/London time. Unit tests.
- `lib/covers.js`: a night's cover: `coverImageUrl`, else its first featured
  photo, else the cover of the last night at the same venue, else none (the
  component draws the night-time placeholder). Focus points for wide and tall crops
  (`coverFocus` JSON gains optional `mobile: {x, y}`; no migration needed).
- `components/night/`: `Cover` (full-bleed toned image or placeholder, credit,
  slots for sentence and actions), `NightSentence`, `Faces`, `Timeline`,
  `NightStrip`, `CoverShelf`, `Button` styles, page shell spacing. CSS modules only.
- Prisma: `EventSignup.checkedInAt DateTime?` and `checkedInById String?` for the
  door list (migration, run on dev only).
- Remove the four photo-preference switches from the profile (UI); stop showing
  consents; keep the columns until a later clean-up migration.

## Wave 2 (parallel, separate files)
- **Member pages A:** home (four moments), what's on, event page, past nights,
  a night's photos, not found, coming soon, maintenance page restyle, nav + footer.
- **Member pages B:** members wall + public profile (nights together), your evenings
  (dashboard), profile and settings, notifications (grouped by night), web chat
  restyle with the "Tonight" banner, sign in / join / forgot / reset, get the app,
  guidelines / privacy / photography notice (re-agree screen).
- **Website admin:** overview, nights, night editor (cover picker with earlier
  photos from the same venue, wide/tall focus, four-moment preview), guest list
  (going / waiting / gave back, move, remind, remove, add, export) with Sharing tab,
  the door list (new), members + member detail (photography notice status, make an
  admin: new), chat reports in context, messages composer (reminders +
  announcements, email option: new), photos (curation, featured, use as cover),
  settings and security; phone layout with a bottom bar.
- **App admin (mobile/):** photo curation (hide/remove, featured, use as cover),
  the night's share card text and preview, the door list, make an admin.

## Waiting for Leo's go-ahead (server change)
- Checking member photo uploads before they reach the gallery needs Pinstripe-API
  support (a pending state). Prepared separately; not deployed without an OK.

## Integration
Build, lint, all e2e suites (update the photo-preference tests), deploy dev
Worker, screenshot every page against the mock-ups, fix, deploy UAT test Worker.
Nothing goes to prod.
