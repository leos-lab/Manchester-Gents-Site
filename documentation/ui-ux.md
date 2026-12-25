# UI & UX Walkthrough

## Global Elements
- **Navigation (`components/NavBar.js`):** Uses the horizontal Manchester Gents logo SVG (includes lettering) as the home link; links to Home, Events, Dashboard, Profile, Admin (if role=ADMIN). Logged-in members see their display name (respecting preferred-name privacy) on the Profile CTA.
- **Admin mode toggle:** Admins see a pill switch in the navbar (`ToggleAdminModeButton`) that stores preference in `localStorage`. Disabling it hides admin-only affordances (e.g., “Manage event” links, attendee thumbnails in consent views) for quick “member view” previews.
- **Footer (`components/Footer.js`):** Contact links, Instagram, privacy policy, copyright.
- **Brand Styling:** Headings use custom Thelorin font (loaded via `next/font/local` from `public/fonts/Thelorin.otf`) with contextual ligatures enabled so script connections remain intact; body text uses Inter (`next/font/google`). Palette defined in CSS variables (`app/globals.css`).

## Pages

### Home (`app/page.js`)
- **Hero banner:** Next event countdown (`HeroBanner + CountdownTimer`). If no upcoming events, displays CTA to register.
- **Upcoming experiences:** List of upcoming events via `EventCard`.
- **Community section:** Three value props with stylised copy.

### Events Index (`app/events/page.js`)
- Grid of published events (`EventCard`).
- Empty state glass panel if no events.

### Event Detail (`app/events/[slug]/page.js`)
- Event metadata, description, and palette preview cards.
- Guest list preview sorted with admins first, followed by members ordered by attendance history.
- RSVP CTA:
  - If not signed in → prompts login.
  - If already registered → shows confirmation + cancel button.
  - If not registered → “Reserve my spot” button with optional special request.
  - Locked when signup deadline has passed.
- Admins see a “Manage event →” link above the RSVP block that opens the dedicated event workspace.

### Dashboard (`app/dashboard/page.js`)
- "Welcome back, {name}" heading, a lede and quick links (Browse events, Edit profile, Open chats).
- **Coming up:** the member's upcoming RSVPs as `EventCard`s with a status pill (CONFIRMED → Going, WAITLISTED → Waiting list).
- **Open for RSVPs:** up to 6 upcoming published events they haven't joined (deadline not passed; a cancelled RSVP counts as not joined).
- **Where you've been:** up to 6 past events they attended (confirmed), as a compact list with the cover thumbnail and date, linking to the event page; "All past events" goes to `/events#past`. No photo counts (they live in Pinstripe).
- Empty states are a plain sentence, as on the events page.

### Profile (`app/profile/page.js`, `components/profile/*`)
One page, top to bottom (mock-up: `documentation/mockups/v2-old-pages-and-duo.html`):
1. **Header** (`ProfileHeader`): public avatar as a 4:5 portrait with a gold ring (upload, "Use my reference photo", remove), name, @handle, member since, events attended, and the bio (300 characters, counter, Save).
2. **Your details** (`ProfileDetails`, only the member and admins): a definition list; "Edit details" opens `ProfileForm` in place (names, share-first-name with the preferred-name rule, phone, preferred contact, private reference photo with the circle cropper). Saves via `PATCH /api/profile`, which needs the community terms agreed first.
3. **Photo preferences** (`PhotoPreferences`): switches for `generalPhotoConsent`, `groupFaceConsent`, `otherFaceConsent`, `taggingConsent`; each saves straight away via `PATCH /api/v1/me`.
4. **Community terms** (`CommunityTerms`): the date they agreed, and the first date if that was another day. If the guidelines have changed since, what's new and "I agree". If they've never agreed, each term in full with a tick box, then "Agree to the terms". Both buttons are `AgreeToGuidelines` (`PATCH /api/v1/me { acceptTerms: true }`), which the booking form uses too.
5. **Account** (`AccountSettings`): change password (`POST /api/profile/password`; this browser stays signed in, others are signed out) and delete account (password confirm, `DELETE /api/v1/me`, then sign out to the home page).
- `?review=1` (after a password reset) shows a notice at the top.

### Authentication
- **Login (`app/login/page.js`):** Form for email/Instagram + password; card layout with CTA to register.
- **Register (`app/register/page.js`):** Extended form capturing first/last name, optional preferred name, private suited photo upload (with circular cropper), plus consent toggles. Mirrors profile form components for consistency.

### Admin (`app/admin/page.js`)
- Hero panel with quick access to the member directory and a “Create a new event” CTA.
- Responsive grid of event cards (status, schedule, description) each exposing a single “Manage event →” button that links to the event workspace.
- Admin-only, enforced via NextAuth session guard.

### Create Event (`app/admin/create-event/page.js`)
- Dedicated glass-panel page for spinning up new experiences using `AdminEventForm` without scrolling past existing events.

### Event Admin Workspace (`app/events/[slug]/admin/page.js`)
- Admin-only dashboard per event.
- Tabbed workspace keeps things desktop-friendly: “Event details” and “Guest list”.
- Event tab houses `AdminEventForm` for tuning copy, palette, timings, and capacity.
- Guest tab stacks `AdminAddToEventForm` (member/placeholder additions or table paste) with `EventAttendeeManager` (search + removal).

### Member directory (`app/admin/members/page.js`)
- Table collapses to cards on mobile; each row links to the member detail view.
- Name column bundles handle, sharing preference, and placeholder badge.
- Consent column displays four gold-icon pills with white “Yes/No” labels for readability.
- Reference photos remain private to the member and admins; they're stored on the Pinstripe home server and never on a public host.

### Member detail (`app/admin/members/[handle]/page.js`)
- Accessible by Instagram handle or user ID (fallback for members without Instagram).
- Desktop layout pins profile info while the right column shows consent history and the inline `AdminMemberEditor` (update contact, sharing prefs, placeholder status, consents, or remove member).

## Components of Interest
- **`EventSignupButton`:** Client component managing reservation state, special requests, cancellation confirmations, and error messaging.
- **`EventAdminWorkspace`:** Tabbed wrapper that switches between event settings and guest list tools.
- **`AuthForm`:** Two exports (RegisterForm, LoginForm) using shared `FormField`.
- **`ProfileOverview`:** Read-first experience summarising member data/consents and toggling the editor.
- **`ProfileForm`:** Mirrors registration layout but focuses on editing name privacy, private reference photo, and consent data.
- **`AdminEventForm`:** Uses color inputs, datetime selectors, handles creation and updates via fetch.

## UX Notes
- Glassmorphism aesthetic for panels to align with brand mood.
- Uppercase headings with tracking to reinforce premium feel.
- Buttons use gradients for primary actions and translucent backgrounds for secondary/danger states.
- States:
  - Disabled buttons utilise reduced opacity and `cursor: not-allowed`.
  - Error messages in red (`#ff9f9f`), success messages in mint (`#9affc7`).
- Mobile considerations:
  - Nav collapses stack.
  - Grid components use auto-fit patterns to adjust columns.
  - Admin/dashboard forms remain vertically stacked.

## Accessibility Considerations
- Buttons are actual `<button>` elements for keyboard support.
- Input labels wrap elements to ensure clickable associations.
- Modal RSVP overlay traps focus visually; if future changes add more modals, ensure focus management (currently simple due to single form).
- Colour contrast primarily high but review when adjusting palette.

## Future UI Enhancements
- Add toast notifications for profile save success.
- Provide RSVP confirmation emails or ICS files.
- Expand dashboard to show past events and quick links to profile.

## Documentation Guidance
- When altering UI flows (e.g., adding new steps, modals, or links), update this file.
- If PALETTE or component naming changes, reflect adjustments in architecture + data docs.
- Screenshots (once available) can be stored under `public/` and referenced here for visual guidance.***

## Website v2 (2027)

- **Photo-led:** event cover photos lead everywhere (home hero, event cards, event pages). The home hero cuts three cover photos along the lines of the logo's lapels with gold seams; the Thelorin wordmark crosses the V.
- **Members-only photos:** gallery photos (from Pinstripe) only appear for signed-in members; signed-out visitors see event covers only.
- **New pages:** `/chat` (event chats and DMs), `/members` (search; defaults to people you've been to socials with), `/members/:id` (profile: photo, events attended, Instagram, Message).
