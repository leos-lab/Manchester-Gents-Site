import prisma from '@/lib/prisma';
import { unsubscribeUserId } from '@/lib/unsubscribe';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const page = (title, text, { status = 200, form = null } = {}) =>
  new Response(
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Manchester Gents</title></head>` +
      `<body style="margin:0;background:#1c2837;color:#f7f4ed;font:17px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">` +
      `<main style="max-width:520px;margin:15vh auto;padding:0 24px;"><h1 style="font-size:26px;font-weight:600;margin:0 0 12px;">${title}</h1>` +
      `<p style="margin:0 0 24px;color:rgba(247,244,237,.8);">${text}</p>` +
      (form
        ? `<form method="post" action="${esc(form)}"><button type="submit" style="background:#ffd460;color:#1c2837;border:0;border-radius:999px;padding:12px 22px;font:600 16px/1 inherit;cursor:pointer;">Turn off these emails</button></form>`
        : `<p><a href="/profile" style="color:#ffd460;">Go to your profile</a></p>`) +
      `</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );

const tokenFrom = (request) => new URL(request.url).searchParams.get('t');

// The link in the email footer. Opening it changes nothing (mail scanners
// open links too): it asks, and the button POSTs.
export async function GET(request) {
  const token = tokenFrom(request);
  if (!unsubscribeUserId(token)) {
    return page('That link has expired', 'Turn off emails about nights and club news in your profile instead.', { status: 400 });
  }
  return page(
    'Turn off emails about nights?',
    'You’ll stop getting emails about nights and club news. Account emails, like password resets, still arrive. You can turn them back on in your profile.',
    { form: `/api/email/unsubscribe?t=${encodeURIComponent(token)}` }
  );
}

// The button above, and one-click unsubscribe from the mail app
// (List-Unsubscribe-Post, RFC 8058).
// The app's own screen for the link (mobile/app/unsubscribe.js) gets JSON.
export async function POST(request) {
  const userId = unsubscribeUserId(tokenFrom(request));
  const done = userId ? await prisma.user.updateMany({ where: { id: userId }, data: { emailNews: false } }) : { count: 0 };
  if (request.headers.get('x-mg-client') === 'app') {
    return done.count > 0
      ? Response.json({ success: true })
      : Response.json({ error: 'That link has expired. Turn off emails about nights and club news in your profile instead.', code: 'expired' }, { status: 400 });
  }
  return done.count > 0
    ? page('You’re unsubscribed', 'We won’t email you about nights and club news any more. You can turn the emails back on in your profile.')
    : page('That link has expired', 'Turn off emails about nights and club news in your profile instead.', { status: 400 });
}
