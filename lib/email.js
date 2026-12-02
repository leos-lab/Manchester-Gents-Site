import { getPasswordResetExpiryMinutes } from './passwordReset';

// Outgoing email over SMTP (MXroute). Node (next dev / next start) uses
// nodemailer; Cloudflare Workers can't, so there it's worker-mailer over
// Cloudflare's TCP sockets. Both are loaded only when an email is sent.
const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

function smtpSettings() {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !port || !user || !pass) {
    console.warn('SMTP credentials missing; emails will not be sent.');
    return null;
  }
  const secure = process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1' || port === 465;
  return { host, port, user, pass, secure };
}

// "Name <email>" (nodemailer style) → { name, email } for worker-mailer.
export function parseAddress(value) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(String(value || ''));
  return match ? { name: match[1].trim() || undefined, email: match[2].trim() } : String(value || '').trim();
}

// Same shape on both runtimes: sendMail({ to, from, subject, text, html, headers? }) → { messageId }.
async function buildTransporter() {
  const smtp = smtpSettings();
  if (!smtp) return null;
  if (onWorkers) {
    // The ES module build: its CommonJS build require()s cloudflare:sockets, which fails in a Worker bundle.
    const { WorkerMailer } = await import('worker-mailer/dist/index.mjs');
    return {
      async sendMail({ to, from, subject, text, html, headers }) {
        await WorkerMailer.send(
          {
            host: smtp.host,
            port: smtp.port,
            secure: smtp.secure,
            startTls: !smtp.secure,
            credentials: { username: smtp.user, password: smtp.pass },
            authType: ['plain', 'login']
          },
          { from: parseAddress(from), to: parseAddress(to), subject, text, html, ...(headers ? { headers } : {}) }
        );
        return { messageId: null };
      }
    };
  }
  const { default: nodemailer } = await import('nodemailer');
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass }
  });
}

// UAT and dev hold real member emails, so EMAIL_REDIRECT_TO sends every email
// to one test inbox instead, naming the member it was for in the subject.
function redirected(transporter, inbox) {
  return {
    sendMail: (mail) => transporter.sendMail({ ...mail, to: inbox, subject: `[for ${mail.to}] ${mail.subject}` })
  };
}

let transportersPromise = null;

// direct: skip EMAIL_REDIRECT_TO. Only for emails someone asked for on this
// copy of the site itself (beta invites), which hold no member data.
async function getTransporter({ direct = false } = {}) {
  if (!transportersPromise) {
    transportersPromise = buildTransporter().then((directTransporter) => ({
      direct: directTransporter,
      normal:
        directTransporter && process.env.EMAIL_REDIRECT_TO
          ? redirected(directTransporter, process.env.EMAIL_REDIRECT_TO)
          : directTransporter
    }));
  }
  const transporters = await transportersPromise;
  return direct ? transporters.direct : transporters.normal;
}

function formatName(name, fallback = 'there') {
  const trimmed = (name || '').toString().trim();
  if (!trimmed) return fallback;
  return trimmed;
}

export async function sendPasswordResetEmail({ to, name, resetUrl, expiresAt }) {
  if (!to || !resetUrl) {
    console.warn('Missing destination or reset URL for password reset email.');
    return { sent: false };
  }

  const transporter = await getTransporter();
  const displayName = formatName(name);
  const from = process.env.EMAIL_FROM || 'Manchester Gents <no-reply@manchestergents.com>';
  const expiryMinutes = getPasswordResetExpiryMinutes();
  const subject = 'Reset your Manchester Gents password';

  const text = [
    `Hi ${displayName},`,
    '',
    'We received a request to reset your Manchester Gents password.',
    `Use the link below to set a new password. This link expires in ${expiryMinutes} minutes:`,
    resetUrl,
    '',
    'If you did not request this reset, you can safely ignore this email.'
  ].join('\n');

  const html = `
    <p>Hi ${displayName},</p>
    <p>We received a request to reset your Manchester Gents password.</p>
    <p><a href="${resetUrl}" style="color:#d2a85c;">Reset your password</a></p>
    <p style="opacity:0.8;">This link expires in ${expiryMinutes} minutes.</p>
    <p>If you did not request this reset, you can safely ignore this email.</p>
  `;

  if (!transporter) {
    console.warn('SMTP not configured; skipping email send. Reset URL:', resetUrl);
    return { sent: false, previewUrl: resetUrl };
  }

  const info = await transporter.sendMail({
    to,
    from,
    subject,
    text,
    html
  });

  return {
    sent: true,
    messageId: info.messageId,
    previewUrl: null
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Plain, on-brand email used for member messages (welcome, reminders).
// `unsubscribeUrl`: emails about nights and club news carry a footer link and
// List-Unsubscribe headers (one click in the mail app) that turn them off.
async function sendMemberEmail({ to, subject, paragraphs, action, direct = false, unsubscribeUrl = null }) {
  if (!to) return { sent: false };
  const transporter = await getTransporter({ direct });
  const from = process.env.EMAIL_FROM || 'Manchester Gents <no-reply@manchestergents.com>';
  const text = [
    ...paragraphs,
    ...(action ? ['', `${action.label}: ${action.url}`] : []),
    ...(unsubscribeUrl ? ['', `Don’t want emails about nights and club news? Turn them off: ${unsubscribeUrl}`] : [])
  ].join('\n\n');
  const html = `
    <div style="background:#1c2837;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
      <div style="max-width:520px;margin:0 auto;color:#f7f4ed;font-size:16px;line-height:1.6;">
        <p style="font-size:22px;color:#ffd460;margin:0 0 20px;letter-spacing:0.02em;">Manchester Gents</p>
        ${paragraphs.map((p) => `<p style="margin:0 0 16px;">${escapeHtml(p)}</p>`).join('')}
        ${
          action
            ? `<p style="margin:28px 0;"><a href="${escapeHtml(action.url)}" style="background:#ffd460;color:#1c2837;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;display:inline-block;">${escapeHtml(action.label)}</a></p>`
            : ''
        }
        <p style="margin:24px 0 0;font-size:13px;color:rgba(247,244,237,0.7);">Questions? Reply to this email or message @manchestergents on Instagram.</p>
        ${
          unsubscribeUrl
            ? `<p style="margin:8px 0 0;font-size:13px;color:rgba(247,244,237,0.7);">Don’t want emails about nights and club news? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#ffd460;">Turn them off</a>.</p>`
            : ''
        }
      </div>
    </div>`;
  if (!transporter) {
    console.warn(`SMTP not configured; skipping "${subject}" email to ${to}.`);
    return { sent: false };
  }
  const headers = unsubscribeUrl
    ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    : undefined;
  const info = await transporter.sendMail({ to, from, subject, text, html, ...(headers ? { headers } : {}) });
  return { sent: true, messageId: info.messageId };
}

export function sendWelcomeEmail({ to, name, eventsUrl }) {
  return sendMemberEmail({
    to,
    subject: 'Welcome to Manchester Gents',
    paragraphs: [
      `Hi ${formatName(name)},`,
      'Thanks for joining Manchester Gents. Our nights are relaxed evenings: good drinks, good company and easy conversation.',
      'When you see a night you like, press Count me in. You’ll then join that night’s chat in the Manchester Gents app or on the website.'
    ],
    action: { label: 'See what’s on', url: eventsUrl }
  });
}

export function sendRsvpReminderEmail({ to, name, eventTitle, dateLabel, eventUrl, unsubscribeUrl = null }) {
  return sendMemberEmail({
    to,
    unsubscribeUrl,
    subject: `Are you coming to ${eventTitle}?`,
    paragraphs: [
      `Hi ${formatName(name)},`,
      `A quick reminder about ${eventTitle}${dateLabel ? ` on ${dateLabel}` : ''}. Places are limited, so let us know if you’re coming.`
    ],
    action: { label: 'Count me in', url: eventUrl }
  });
}

// Approved for the app beta: how to install the test version on their phone.
export function sendBetaInviteEmail({ to, platform, iosAppUrl, androidAppUrl, androidGroupUrl }) {
  const ios = platform === 'IOS';
  const steps = ios
    ? [
        '1. Install TestFlight, Apple’s free app for testing apps: https://apps.apple.com/app/testflight/id899247664',
        `2. On your iPhone, open your invite: ${iosAppUrl}. It opens in TestFlight: tap Accept, then Install.`,
        '3. Open MCR Gents and sign in with your Manchester Gents email and password.'
      ]
    : [
        ...(androidGroupUrl
          ? [`1. Join the testers group with the Google account you use for the Play Store: ${androidGroupUrl}. Tap Join group.`]
          : []),
        `${androidGroupUrl ? '2' : '1'}. Become a tester with the same Google account: ${androidAppUrl}. Tap Become a tester, then the link to Google Play.`,
        `${androidGroupUrl ? '3' : '2'}. Install Manchester Gents from Google Play. On your phone it’s called MCR Gents: open it and sign in with your Manchester Gents email and password.`
      ];
  return sendMemberEmail({
    to,
    direct: true,
    subject: 'You’re in the Manchester Gents app beta',
    paragraphs: [
      'Hi there,',
      `Thanks for offering to test the Manchester Gents app. You’re in. Here’s how to install it on your ${ios ? 'iPhone' : 'Android phone'}:`,
      ...steps,
      'It’s a test version: messages, places at nights and photos in it stay in the test and never reach the real site, and things may break.',
      'Please leave feedback in the community chat in the app (Chats, then Community): what you were doing, what happened and which phone you have. A screenshot helps.'
    ],
    action: ios
      ? { label: 'Open your TestFlight invite', url: iosAppUrl }
      : androidGroupUrl
        ? { label: 'Join the testers group', url: androidGroupUrl }
        : { label: 'Become a tester', url: androidAppUrl }
  });
}

// A message from the admins (Admin → Messages, or a reminder to one gent):
// their title as the subject, their words, and a link to the night if there is one.
export function sendAdminMessageEmail({ to, name, title, body, action, unsubscribeUrl = null }) {
  const paragraphs = String(body || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return sendMemberEmail({
    to,
    subject: title,
    paragraphs: [`Hi ${formatName(name)},`, ...paragraphs],
    action,
    unsubscribeUrl
  });
}
