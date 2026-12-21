// The offline page: what the service worker (public/sw.js) shows when a
// page can't load because there's no network. Served at /offline by
// app/offline/route.js and cached when the worker installs, so it's one
// self-contained document in the maintenance page's style (lib/
// maintenancePage.js): no React, no /_next files, nothing about who's signed
// in, and no database. Its only other file is the heading font, which the
// worker caches with it. It reloads itself when the network comes back.
import { COVER_BACKGROUND, LOGO } from './maintenancePage.js';

export const OFFLINE_TEXT = 'You’re offline. Chat will reconnect when you’re back online.';

export function offlineHtml() {
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#1c2837">
<title>Offline | Manchester Gents</title>
<style>
@font-face { font-family: Thelorin; src: url(/fonts/Thelorin.otf) format("opentype"); font-display: swap; }
* { box-sizing: border-box; }
html, body { min-height: 100%; margin: 0; }
body { background: #1c2837; color: #f7f4ed; font-family: Inter, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
.cover { position: relative; min-height: 100vh; min-height: 100svh; display: flex; flex-direction: column; isolation: isolate; }
.picture { position: absolute; inset: 0; z-index: -1; background: ${COVER_BACKGROUND}; }
.picture::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(20,29,41,.55) 0%, rgba(20,29,41,.05) 35%, rgba(20,29,41,.85) 78%, #1c2837 100%); }
.nav { display: flex; align-items: center; gap: 14px; padding: max(22px, env(safe-area-inset-top)) clamp(22px, 4.2vw, 48px) 22px; }
.nav svg { width: 24px; height: 29px; display: block; }
.wm { font-family: Thelorin, serif; color: #ffd460; font-size: 20px; letter-spacing: .02em; }
.body { margin-top: auto; padding: 0 clamp(22px, 4.2vw, 48px) max(46px, env(safe-area-inset-bottom)); }
h1 { font-family: Thelorin, serif; font-weight: 400; color: #ffd460; font-size: clamp(3.2rem, 2rem + 5.4vw, 5.75rem); line-height: .94; letter-spacing: .01em; margin: 0; }
.sub { margin: 18px 0 22px; max-width: 34rem; font-size: 19px; line-height: 1.55; color: rgba(247,244,237,.7); }
.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 26px; border: 0; border-radius: 999px; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
.primary { background: #ffd460; color: #1c2837; }
.primary:hover { background: #ffe293; }
.btn:focus-visible { outline: 2px solid #ffd460; outline-offset: 3px; }
@media (max-width: 640px) { .wm { display: none; } .sub { font-size: 16.5px; margin-top: 14px; } }
</style>
</head>
<body>
<main class="cover">
<div class="picture" aria-hidden="true"></div>
<div class="nav">${LOGO.replace('<svg ', '<svg aria-hidden="true" ')}<span class="wm">Manchester Gents</span></div>
<div class="body">
<h1>Offline</h1>
<p class="sub">${OFFLINE_TEXT}</p>
<button class="btn primary" type="button" onclick="location.reload()">Try again</button>
</div>
</main>
<script>
window.addEventListener('online', function () { location.reload(); });
</script>
</body>
</html>`;
}
