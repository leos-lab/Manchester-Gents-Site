import prisma from '@/lib/prisma';
import { unsubscribeUserId } from '@/lib/unsubscribe';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const page = (title, text, status = 200) =>
  new Response(
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Manchester Gents</title></head>` +
      `<body style="margin:0;background:#1c2837;color:#f7f4ed;font:17px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">` +
      `<main style="max-width:520px;margin:15vh auto;padding:0 24px;"><h1 style="font-size:26px;font-weight:600;margin:0 0 12px;">${title}</h1>` +
      `<p style="margin:0 0 24px;color:rgba(247,244,237,.8);">${text}</p>` +
      `<p><a href="/profile" style="color:#ffd460;">Go to your profile</a></p></main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );

async function unsubscribe(request) {
  const token = new URL(request.url).searchParams.get('t');
  const userId = unsubscribeUserId(token);
  if (!userId) return { ok: false };
  const done = await prisma.user.updateMany({ where: { id: userId }, data: { emailNews: false } });
  return { ok: done.count > 0 };
}

// The link in the email footer: turn the emails off and say so.
export async function GET(request) {
  const { ok } = await unsubscribe(request);
  return ok
    ? page('You’re unsubscribed', 'We won’t email you about nights and club news any more. Account emails, like password resets, still arrive. You can turn the emails back on in your profile.')
    : page('That link has expired', 'Turn off emails about nights and club news in your profile instead.', 400);
}

// One-click unsubscribe from the mail app (List-Unsubscribe-Post, RFC 8058).
export async function POST(request) {
  const { ok } = await unsubscribe(request);
  return new Response(null, { status: ok ? 200 : 400 });
}
