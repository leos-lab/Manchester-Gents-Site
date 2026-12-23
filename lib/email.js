import { getPasswordResetExpiryMinutes } from './passwordReset';
import { getBaseUrl } from './appUrl';
import { appFirst } from './emailLinks';
import { renderMemberEmail } from './emailLayout';
import { nightDateLabel } from './tonight';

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

const fromAddress = () => process.env.EMAIL_FROM || 'Manchester Gents <no-reply@manchestergents.com>';

// A night for the email layout: when and where, under the headline.
// `event` needs startTime and location.
export function emailNight(event) {
  if (!event) return null;
  return {
    when: nightDateLabel(event),
    where: event.location ? String(event.location).trim() : null
  };
}

// Every member email goes through here, in the newsletter layout
// (lib/emailLayout.js). `unsubscribeUrl`: emails about nights and club news
// carry a footer link and List-Unsubscribe headers (one click in the mail app)
// that turn them off. Every link to our own site opens the app when it's on the
// phone (lib/emailLinks.js); the headers' one stays the website's, as the mail
// app calls it itself.
async function sendMemberEmail({ to, subject, direct = false, unsubscribeUrl = null, action = null, steps = [], ...content }) {
  if (!to) return { sent: false };
  const transporter = await getTransporter({ direct });
  const base = getBaseUrl();
  const inApp = (link) => link && { ...link, url: appFirst(link.url, base) };
  const { html, text } = renderMemberEmail({
    assetBase: base,
    homeUrl: appFirst(`${base}/`, base),
    subject,
    unsubscribeUrl: appFirst(unsubscribeUrl, base),
    action: inApp(action),
    steps: steps.map((step) => ({ ...step, link: inApp(step.link) })),
    ...content
  });
  if (!transporter) {
    console.warn(`SMTP not configured; skipping "${subject}" email to ${to}.`);
    return { sent: false };
  }
  const headers = unsubscribeUrl
    ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    : undefined;
  const info = await transporter.sendMail({ to, from: fromAddress(), subject, text, html, ...(headers ? { headers } : {}) });
  return { sent: true, messageId: info.messageId };
}

export async function sendPasswordResetEmail({ to, name, resetUrl }) {
  if (!to || !resetUrl) {
    console.warn('Missing destination or reset URL for password reset email.');
    return { sent: false };
  }
  const expiryMinutes = getPasswordResetExpiryMinutes();
  const result = await sendMemberEmail({
    to,
    subject: 'Reset your Manchester Gents password',
    preheader: `Set a new password. The link works for ${expiryMinutes} minutes.`,
    heading: 'Reset your password',
    greeting: `Hi ${formatName(name)},`,
    paragraphs: ['We received a request to reset your Manchester Gents password. Use the button below to choose a new one.'],
    action: { label: 'Reset your password', url: resetUrl },
    note: `This link expires in ${expiryMinutes} minutes. If you didn’t ask to reset your password, you can ignore this email: your password stays the same.`
  });
  if (!result.sent) {
    console.warn('SMTP not configured; skipping email send. Reset URL:', resetUrl);
    return { sent: false, previewUrl: resetUrl };
  }
  return { ...result, previewUrl: null };
}

// After signing up, or changing address: nothing more happens until they open
// the link (lib/emailVerification.js).
// `existing`: they joined before we asked people to confirm (or have already
// had their welcome email), so it doesn't read as if they were signing up.
export function sendEmailConfirmationEmail({ to, name, confirmUrl, expiryHours, existing = false }) {
  return sendMemberEmail({
    to,
    subject: 'Confirm your email for Manchester Gents',
    preheader: `One tap and you’re in. The link works for ${expiryHours} hours.`,
    heading: 'Confirm your email',
    greeting: `Hi ${formatName(name)},`,
    paragraphs: [
      existing
        ? 'You’re still a member, and everything’s waiting for you. We ask every member to confirm their email address, so we can reach you about nights.'
        : 'Please confirm this is your email address. Then you can book your place at a night, join the chats and meet the members.'
    ],
    action: { label: 'Confirm my email', url: confirmUrl },
    note: existing
      ? `This link works once, for ${expiryHours} hours. If you’re not a member of Manchester Gents, you can ignore this email.`
      : `This link works once, for ${expiryHours} hours. If you didn’t sign up to Manchester Gents or change your email address, you can ignore this email.`
  });
}

export function sendWelcomeEmail({ to, name, eventsUrl }) {
  return sendMemberEmail({
    to,
    subject: 'Welcome to Manchester Gents',
    preheader: 'Relaxed evenings, good drinks and easy conversation. Here’s how it works.',
    heading: 'Welcome to the club',
    greeting: `Hi ${formatName(name)},`,
    paragraphs: [
      'Thanks for joining Manchester Gents. Our nights are relaxed evenings: good drinks, good company and easy conversation.',
      'When you see a night you like, press Count me in. You’ll then join that night’s chat in the Manchester Gents app or on the website.'
    ],
    action: { label: 'See what’s on', url: eventsUrl }
  });
}

// `night`: emailNight(event), for the date and venue.
export function sendRsvpReminderEmail({ to, name, eventTitle, dateLabel, eventUrl, night = null, unsubscribeUrl = null }) {
  return sendMemberEmail({
    to,
    unsubscribeUrl,
    subject: `Are you coming to ${eventTitle}?`,
    preheader: `Places are limited${dateLabel ? ` for ${dateLabel}` : ''}. Let us know if you’re coming.`,
    heading: eventTitle,
    night,
    greeting: `Hi ${formatName(name)},`,
    paragraphs: [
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
        { text: 'Install TestFlight, Apple’s free app for testing apps.', link: { label: 'Get TestFlight', url: 'https://apps.apple.com/app/testflight/id899247664' } },
        { text: 'On your iPhone, open your invite. It opens in TestFlight: tap Accept, then Install.', link: { label: 'Open your invite', url: iosAppUrl } },
        { text: 'Open MCR Gents and sign in with your Manchester Gents email and password.' }
      ]
    : [
        ...(androidGroupUrl
          ? [{ text: 'Join the testers group with the Google account you use for the Play Store. Tap Join group.', link: { label: 'Join the testers group', url: androidGroupUrl } }]
          : []),
        { text: 'Become a tester with the same Google account. Tap Become a tester, then the link to Google Play.', link: { label: 'Become a tester', url: androidAppUrl } },
        { text: 'Install Manchester Gents from Google Play. On your phone it’s called MCR Gents: open it and sign in with your Manchester Gents email and password.' }
      ];
  return sendMemberEmail({
    to,
    direct: true,
    subject: 'You’re in the Manchester Gents app beta',
    preheader: `Here’s how to install the test app on your ${ios ? 'iPhone' : 'Android phone'}.`,
    heading: 'You’re in the app beta',
    greeting: 'Hi there,',
    paragraphs: [`Thanks for offering to test the Manchester Gents app. Here’s how to install it on your ${ios ? 'iPhone' : 'Android phone'}:`],
    steps,
    action: ios
      ? { label: 'Open your TestFlight invite', url: iosAppUrl }
      : androidGroupUrl
        ? { label: 'Join the testers group', url: androidGroupUrl }
        : { label: 'Become a tester', url: androidAppUrl },
    note: 'It’s a test version: messages, places at nights and photos in it stay in the test and never reach the real site, and things may break. Please leave feedback in the community chat in the app (Chats, then Community): what you were doing, what happened and which phone you have. A screenshot helps.'
  });
}

// To someone who supports the club (lib/support/emails.js has the words).
export const sendSupportEmail = ({ name, ...content }) => sendMemberEmail({ greeting: `Hi ${formatName(name)},`, ...content });

// A message from the admins (Admin → Messages, or a reminder to one gent):
// their title as the subject and headline, their words, the night's date and
// venue when it's about one, and a link to it.
export function sendAdminMessageEmail({ to, name, title, body, action, night = null, unsubscribeUrl = null }) {
  const paragraphs = String(body || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return sendMemberEmail({
    to,
    subject: title,
    preheader: paragraphs[0] || '',
    heading: title,
    night,
    greeting: `Hi ${formatName(name)},`,
    paragraphs,
    action,
    unsubscribeUrl
  });
}
