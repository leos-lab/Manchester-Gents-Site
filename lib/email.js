import { getPasswordResetExpiryMinutes } from './passwordReset';
import { getBaseUrl } from './appUrl';
import { appFirst } from './emailLinks';
import { renderMemberEmail } from './emailLayout';
import { nightDateLabel } from './tonight';
import { isUnder18, pickedReason } from './reportReasons';
import { stageFromHost } from './stage';
import { TESTER_PATH, kindLabel, taskTitle } from './testerTasks';

// Outgoing email over SMTP: MXroute, and Amazon SES for news (NEWS_SMTP_*), as
// MXroute doesn't allow marketing, what the club is told (CLUB_SMTP_*) and
// members' account emails (ACCOUNT_SMTP_*), each with MXroute behind it. Node (next dev / next start) uses
// nodemailer; Cloudflare Workers can't, so there it's worker-mailer over
// Cloudflare's TCP sockets. Both are loaded only when an email is sent.
const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

// `prefix`: 'NEWS_', 'CLUB_' or 'ACCOUNT_' for those emails' own settings.
function smtpSettings(prefix = '') {
  const setting = (name) => process.env[`${prefix}SMTP_${name}`];
  const host = setting('HOST');
  const port = setting('PORT') ? Number(setting('PORT')) : undefined;
  const user = setting('USER');
  const pass = setting('PASS');
  if (!host || !port || !user || !pass) return null;
  const secure = setting('SECURE') === 'true' || setting('SECURE') === '1' || port === 465;
  return { host, port, user, pass, secure };
}

// "Name <email>" (nodemailer style) → { name, email } for worker-mailer.
export function parseAddress(value) {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(String(value || ''));
  return match ? { name: match[1].trim() || undefined, email: match[2].trim() } : String(value || '').trim();
}

// Same shape on both runtimes: sendMail({ to, from, replyTo?, subject, text, html, headers? }) → { messageId }.
async function buildTransporter(smtp) {
  if (!smtp) return null;
  if (onWorkers) {
    // The ES module build: its CommonJS build require()s cloudflare:sockets, which fails in a Worker bundle.
    const { WorkerMailer } = await import('worker-mailer/dist/index.mjs');
    return {
      async sendMail({ to, from, replyTo, subject, text, html, headers }) {
        await WorkerMailer.send(
          {
            host: smtp.host,
            port: smtp.port,
            secure: smtp.secure,
            startTls: !smtp.secure,
            credentials: { username: smtp.user, password: smtp.pass },
            authType: ['plain', 'login']
          },
          { from: parseAddress(from), to: parseAddress(to), ...(replyTo ? { reply: parseAddress(replyTo) } : {}), subject, text, html, ...(headers ? { headers } : {}) }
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

// News, the club's own alerts and members' account emails each have their own address, whose reputation
// is its own, and their own tenant at Amazon, which can be paused without
// stopping any other email. Those addresses have no inbox, so replies go to the
// club's.
const NEWS_TENANT = 'mg-news';
const CLUB_TENANT = 'mg-alerts';
const ACCOUNT_TENANT = 'mg-account';
const REPLY_TO = 'hello@manchestergents.com';

function tenantSender(transporter, from, tenant) {
  return {
    sendMail: (mail) =>
      transporter.sendMail({
        ...mail,
        from,
        replyTo: mail.replyTo || REPLY_TO,
        headers: { ...mail.headers, 'X-SES-TENANT': tenant, 'X-SES-CONFIGURATION-SET': tenant }
      })
  };
}

// A report has to reach the club, and a password reset the member, so if Amazon
// fails (or has paused us) the ordinary server sends it.
function withFallback(transporter, fallback) {
  return {
    async sendMail(mail) {
      try {
        return await transporter.sendMail(mail);
      } catch (error) {
        console.error('Email not sent through Amazon:', error?.message || error);
        return fallback.sendMail(mail);
      }
    }
  };
}

async function buildTransporters() {
  const smtp = smtpSettings();
  if (!smtp) console.warn('SMTP credentials missing; emails will not be sent.');
  const direct = await buildTransporter(smtp);
  const newsFrom = process.env.NEWS_EMAIL_FROM;
  const newsServer = newsFrom ? await buildTransporter(smtpSettings('NEWS_')) : null;
  const inbox = process.env.EMAIL_REDIRECT_TO;
  const toInbox = (transporter) => (transporter && inbox ? redirected(transporter, inbox) : transporter);
  const normal = toInbox(direct);
  const clubFrom = process.env.CLUB_EMAIL_FROM;
  const clubServer = clubFrom ? await buildTransporter(smtpSettings('CLUB_')) : null;
  const club = clubServer && toInbox(tenantSender(clubServer, clubFrom, CLUB_TENANT));
  const accountFrom = process.env.ACCOUNT_EMAIL_FROM;
  const accountServer = accountFrom ? await buildTransporter(smtpSettings('ACCOUNT_')) : null;
  const account = accountServer && tenantSender(accountServer, accountFrom, ACCOUNT_TENANT);
  const orElse = (transporter, fallback) => (transporter && fallback ? withFallback(transporter, fallback) : transporter || fallback);
  // Until this copy of the site has their servers, they all go through the ordinary one.
  return {
    direct: orElse(account, direct),
    account: orElse(toInbox(account), normal),
    news: newsServer ? toInbox(tenantSender(newsServer, newsFrom, NEWS_TENANT)) : normal,
    club: orElse(club, normal)
  };
}

let transportersPromise = null;

// direct: skip EMAIL_REDIRECT_TO. Only for emails someone asked for on this
// copy of the site itself (beta invites), which hold no member data.
// news: an email they can turn off. club: to the club itself, not a member.
async function getTransporter({ direct = false, news = false, club = false } = {}) {
  transportersPromise ||= buildTransporters();
  const transporters = await transportersPromise;
  if (direct) return transporters.direct;
  if (club) return transporters.club;
  return news ? transporters.news : transporters.account;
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
// that turn them off, and go through the news server. Every link to our own site opens the app when it's on the
// phone (lib/emailLinks.js); the headers' one stays the website's, as the mail
// app calls it itself.
async function sendMemberEmail({ to, subject, direct = false, club = false, replyTo = null, unsubscribeUrl = null, action = null, steps = [], ...content }) {
  if (!to) return { sent: false };
  const transporter = await getTransporter({ direct, club, news: Boolean(unsubscribeUrl) });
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
  const info = await transporter.sendMail({ to, from: fromAddress(), ...(replyTo ? { replyTo } : {}), subject, text, html, ...(headers ? { headers } : {}) });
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
  const whatToTest = { text: 'See what to test, and tell us what works and what doesn’t.', link: { label: 'Open your tester page', url: `${getBaseUrl()}${TESTER_PATH}` } };
  const steps = ios
    ? [
        { text: 'Install TestFlight, Apple’s free app for testing apps.', link: { label: 'Get TestFlight', url: 'https://apps.apple.com/app/testflight/id899247664' } },
        { text: 'On your iPhone, open your invite. It opens in TestFlight: tap Accept, then Install.', link: { label: 'Open your invite', url: iosAppUrl } },
        { text: 'Open MCR Gents and sign in with your Manchester Gents email and password.' },
        whatToTest
      ]
    : [
        ...(androidGroupUrl
          ? [{ text: 'Join the testers group with the Google account you use for the Play Store. Tap Join group.', link: { label: 'Join the testers group', url: androidGroupUrl } }]
          : []),
        { text: 'Open Google Play on your phone with the same Google account, and install MCR Gents UAT.', link: { label: 'Get it on Google Play', url: androidAppUrl } },
        { text: 'On your phone it’s called MCR Gents: open it and sign in with your Manchester Gents email and password.' },
        whatToTest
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
        : { label: 'Get it on Google Play', url: androidAppUrl },
    note: 'It’s a test version: messages, places at nights and photos in it stay in the test and never reach the real site, and things may break.'
  });
}

// Chosen by an admin to test (Admin, Beta testers). They're already let in.
//   member  false: they haven't joined yet, so they do that first
export function sendTesterInviteEmail({ to, name, member = true, pageUrl }) {
  return sendMemberEmail({
    to,
    direct: true,
    subject: 'You’ve been selected to test the new Manchester Gents app',
    preheader: 'You’re one of the first to try it. You’re already approved, so you can start now.',
    heading: 'You’ve been selected',
    greeting: `Hi ${formatName(name)},`,
    paragraphs: [
      'We’d like you to be one of the first to try the brand new Manchester Gents app and website, before everyone else does.',
      member
        ? 'You’re already approved. Your page has everything: how to install the app, what to test, and where to tell us what you think.'
        : 'You’re already approved. Join the test site with this email address, and your page has everything: how to install the app, what to test, and where to tell us what you think.'
    ],
    action: { label: 'Open your tester page', url: pageUrl },
    note: 'Keep this email. The button brings you back to your list whenever you want to carry on. It’s a test copy, so nothing you do there reaches the real site.'
  });
}

// An admin has added their Google account in Play Console, so Google Play will
// now show them the test app.
export function sendTesterAndroidEmail({ to, name, googleEmail, androidAppUrl }) {
  return sendMemberEmail({
    to,
    direct: true,
    subject: 'You can install the Manchester Gents test app now',
    preheader: 'Your Google account has been added. Here’s how to install it.',
    heading: 'The app’s ready for you',
    greeting: `Hi ${formatName(name)},`,
    paragraphs: [`We’ve added ${googleEmail} to the Android test. Use that Google account on your phone:`],
    steps: [
      { text: 'Open Google Play on your phone and install MCR Gents UAT.', link: { label: 'Get it on Google Play', url: androidAppUrl } },
      { text: 'On your phone it’s called MCR Gents. Open it, sign in with your Manchester Gents email and password, then work through your list.', link: { label: 'Open your tester page', url: `${getBaseUrl()}${TESTER_PATH}` } }
    ],
    action: { label: 'Get the test app', url: androidAppUrl },
    note: 'If Google Play says it can’t find the app, give it an hour and try again. If it still can’t, your tester page has another link to try.'
  });
}

// Where testers' feedback goes. Its own setting, so it can move without a change here.
const testerInbox = () => process.env.TESTER_FEEDBACK_EMAIL || 'uat@manchestergents.com';

// Where reports go. Its own setting, so it can move without a change here.
const reportsInbox = () => process.env.REPORTS_EMAIL || 'reports@manchestergents.com';

// To the club: someone's been reported. Like the notification, it says what and
// why but never quotes the message or the reporter's note, or names anyone:
// that's on the reports page.
//   what    'a member', 'a chat message' …
//   reason  as it was sent. Only what pickedReason makes of it is shown
//   locked  a photo nobody may open again (lib/reportReasons.js)
// `hidden`: what's hidden until an admin decides (HIDDEN_SINCE), if anything is.
export function sendReportEmail({ what, reason = null, locked = false, hidden = null }) {
  const urgent = isUnder18(reason);
  const { picked, note } = pickedReason(reason);
  const stage = stageFromHost(new URL(getBaseUrl()).host);
  const heading = locked ? 'A photo has been locked' : urgent ? 'Someone may be under 18' : `Someone reported ${what}`;
  return sendMemberEmail({
    to: reportsInbox(),
    club: true,
    subject: `${stage === 'prod' ? '' : `[${stage.toUpperCase()} test site] `}${urgent ? 'Urgent: ' : 'New report: '}${urgent ? heading.toLowerCase() : what}`,
    preheader: urgent ? 'Please look at this one now.' : 'We tell members we aim to look at every report within 24 hours, and always within 48.',
    heading,
    paragraphs: locked
      ? ['A member says someone in it may be under 18. Don’t try to find or open it. The reports page tells you what to do.']
      : urgent
        ? [`A member reported ${what} and says someone may be under 18. Please look at it now. If a child may be in danger, call 999.`, ...(note ? [note] : [])]
        : [...(note || hidden ? [[note, hidden].filter(Boolean).join(' ')] : []), 'We tell members that we aim to look at every report within 24 hours, and always within 48.'],
    rows: picked && !locked ? [['Reason', picked]] : [],
    action: { label: 'Open the reports page', url: `${getBaseUrl()}/admin/chat-reports` }
  });
}

// To the club: a report's first 24 hours are running out (lib/reportReminders.js).
export function sendReportReminderEmail({ heading, waiting, under18 = false }) {
  const stage = stageFromHost(new URL(getBaseUrl()).host);
  return sendMemberEmail({
    to: reportsInbox(),
    club: true,
    subject: `${stage === 'prod' ? '' : `[${stage.toUpperCase()} test site] `}${under18 ? 'Urgent' : 'Reminder'}: ${heading.replace(/^R/, 'r')}`,
    preheader: waiting,
    heading,
    paragraphs: [
      waiting,
      ...(under18 ? ['A member says someone may be under 18. Please look at it now. If a child may be in danger, call 999.'] : []),
      'We tell members that we aim to look at every report within 24 hours, and always within 48. Once it’s dealt with, these reminders stop.'
    ],
    action: { label: 'Open the reports page', url: `${getBaseUrl()}/admin/chat-reports` }
  });
}

// To the club: a tester has told us something. Replying writes to the tester.
export function sendTesterFeedbackEmail({ tester, task, body, kind, device, screenshot = false }) {
  const about = taskTitle(task);
  return sendMemberEmail({
    to: testerInbox(),
    club: true,
    replyTo: tester.email,
    subject: `Tester feedback: ${about}${kind ? ` (${kindLabel(kind).toLowerCase()})` : ''}`,
    preheader: body.slice(0, 140),
    heading: about,
    paragraphs: body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    rows: [
      ['From', `${tester.name}${tester.handle ? ` (@${tester.handle})` : ''}`],
      ...(kind ? [['How bad', kindLabel(kind)]] : []),
      ...(device ? [['Where', device]] : []),
      ...(screenshot ? [['Screenshot', 'Yes, open it from the feedback list']] : [])
    ],
    action: { label: 'See all feedback', url: `${getBaseUrl()}/admin/beta-testers?tab=feedback` },
    note: 'Replying to this email writes to the tester.'
  });
}

// To the club: an Android tester can't install anything until this is done.
export function sendTesterGoogleEmail({ tester, googleEmail }) {
  return sendMemberEmail({
    to: testerInbox(),
    club: true,
    replyTo: tester.email,
    subject: 'Android tester to add in Google Play',
    preheader: `${tester.name} is waiting to install the app.`,
    heading: 'An Android tester to add',
    paragraphs: [`${tester.name} is waiting to install the test app. Google Play only shows it to accounts you’ve added.`],
    steps: [
      { text: `In Play Console, open the test app, then Internal testing, then Testers, and add ${googleEmail} to the list.` },
      { text: 'Come back to Beta testers and press Added. We’ll email them the link.' }
    ],
    action: { label: 'Open Beta testers', url: `${getBaseUrl()}/admin/beta-testers?tab=selected` }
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
