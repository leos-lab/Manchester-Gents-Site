// The look of every member email: a newsletter-style page in the club's navy
// and gold. Pure (no sending, no database), so tests and previews can render it.
//
// Mail apps throw away most CSS, so this is built the old way: nested tables,
// colours on bgcolor attributes as well as styles, and a button whose gold and
// padding sit on a table cell (a padded <a> loses both in many apps). The
// logo is a PNG on an absolute URL (Gmail and Outlook show no SVG and no
// data: images) with alt text, so the email still reads well with images off.
//
// renderMemberEmail({
//   assetBase,   origin the logo images are served from ("https://manchestergents.com")
//   subject,     <title> of the page
//   preheader,   the preview line mail apps show next to the subject
//   heading,     the big serif headline
//   night,       optional { when, where }: a night's date and venue under the heading
//   greeting,    "Hi James,"
//   paragraphs,  [string]
//   steps,       optional [{ text, link?: { label, url } }]: a numbered sequence
//   rows,        optional [[what, words]]: a short list of facts
//   sections, sectionsTitle  optional [{ title, blocks: [string] }] of longer
//                text under a title of its own: terms to keep
//   action,      optional { label, url }: the gold button
//   note,        optional small print under the button
//   unsubscribeUrl  optional: the footer's "Turn them off" link
// }) → { html, text }

export const COLORS = {
  page: '#141d28',
  navy: '#1c2837',
  footer: '#172230',
  steel: '#2d4059',
  gold: '#ffd460',
  cream: '#f7f4ed',
  soft: '#c9cdd3',
  muted: '#9aa3ae'
};

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',Times,serif";
const INSTAGRAM_URL = 'https://www.instagram.com/manchestergents/';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function button({ label, url }) {
  const href = escapeHtml(url);
  return `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 8px;">
                <tr>
                  <td bgcolor="${COLORS.gold}" style="background-color:${COLORS.gold};border-radius:999px;padding:15px 30px;mso-padding-alt:15px 30px;">
                    <a href="${href}" target="_blank" style="display:block;font-family:${SANS};font-size:16px;line-height:20px;font-weight:600;color:${COLORS.navy};text-decoration:none;white-space:nowrap;">${escapeHtml(label)}</a>
                  </td>
                </tr>
              </table>`;
}

function stepRows(steps) {
  return `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;">${steps
                .map(
                  (step, i) => `
                <tr>
                  <td width="40" valign="top" style="padding:2px 0 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                      <td width="28" height="28" align="center" valign="middle" bgcolor="${COLORS.steel}" style="background-color:${COLORS.steel};border-radius:999px;font-family:${SANS};font-size:14px;line-height:28px;font-weight:600;color:${COLORS.gold};">${i + 1}</td>
                    </tr></table>
                  </td>
                  <td valign="top" style="padding:4px 0 18px;font-family:${SANS};font-size:16px;line-height:26px;color:${COLORS.cream};">
                    ${escapeHtml(step.text)}${
                      step.link
                        ? `<br><a href="${escapeHtml(step.link.url)}" target="_blank" style="color:${COLORS.gold};text-decoration:underline;font-weight:600;">${escapeHtml(step.link.label)}</a>`
                        : ''
                    }
                  </td>
                </tr>`
                )
                .join('')}
              </table>`;
}

// What on the left in gold, the words beside it. Email apps have no other way to
// line up two columns, so it's a real table with row headings.
function factRows(rows) {
  const cell = `border-top:1px solid ${COLORS.steel};font-family:${SANS};font-size:15px;line-height:23px;text-align:left;font-weight:normal;`;
  return `
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px;">${rows
                .map(
                  ([what, words]) => `
                <tr>
                  <th scope="row" width="124" valign="top" align="left" style="padding:11px 14px 11px 0;${cell}color:${COLORS.gold};">${escapeHtml(what)}</th>
                  <td valign="top" style="padding:11px 0;${cell}color:${COLORS.cream};">${escapeHtml(words)}</td>
                </tr>`
                )
                .join('')}
              </table>`;
}

function longSections(title, sections) {
  const parts = sections.map(
    (section) => `
              <h3 style="margin:26px 0 8px;font-family:${SANS};font-size:16px;line-height:24px;font-weight:600;color:${COLORS.cream};">${escapeHtml(section.title)}</h3>${section.blocks
                .map(
                  (words) => `
              <p style="margin:0 0 10px;font-family:${SANS};font-size:14px;line-height:22px;color:${COLORS.soft};">${escapeHtml(words)}</p>`
                )
                .join('')}`
  );
  return `
              <h2 style="margin:34px 0 0;font-family:${SERIF};font-size:23px;line-height:30px;font-weight:normal;color:${COLORS.gold};">${escapeHtml(title)}</h2>${parts.join('')}`;
}

export function renderMemberHtml({
  assetBase = '',
  homeUrl = null, // the logo's link
  subject = '',
  preheader = '',
  heading = '',
  night = null,
  greeting = '',
  paragraphs = [],
  steps = [],
  rows = [],
  sections = [],
  sectionsTitle = '',
  action = null,
  note = '',
  unsubscribeUrl = null
}) {
  const asset = (path) => escapeHtml(`${String(assetBase).replace(/\/$/, '')}${path}`);
  const nightLines = night && (night.when || night.where)
    ? `
              <p style="margin:0 0 28px;font-family:${SANS};font-size:15px;line-height:24px;color:${COLORS.gold};font-weight:600;">${[night.when, night.where].filter(Boolean).map(escapeHtml).join('<br>')}</p>`
    : '';
  const para = (text) =>
    `
              <p style="margin:0 0 18px;font-family:${SANS};font-size:16px;line-height:27px;color:${COLORS.cream};">${escapeHtml(text)}</p>`;

  return `<!DOCTYPE html>
<html lang="en-GB" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
  body { margin:0 !important; padding:0 !important; width:100% !important; }
  a { color:${COLORS.gold}; }
  @media only screen and (max-width:620px) {
    .mg-pad { padding-left:24px !important; padding-right:24px !important; }
    .mg-heading { font-size:28px !important; line-height:34px !important; }
    .mg-outer { padding:0 !important; }
    .mg-card { border-radius:0 !important; }
  }
</style>
</head>
<body bgcolor="${COLORS.page}" style="margin:0;padding:0;background-color:${COLORS.page};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${COLORS.page};">${escapeHtml(preheader)}${'&#8199;&#847; '.repeat(40)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.page}" style="background-color:${COLORS.page};">
    <tr>
      <td align="center" class="mg-outer" style="padding:32px 12px;">
        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="mg-card" bgcolor="${COLORS.navy}" style="max-width:600px;background-color:${COLORS.navy};border-radius:16px;overflow:hidden;">
          <tr>
            <td align="center" bgcolor="${COLORS.navy}" style="background-color:${COLORS.navy};padding:36px 24px 28px;">
              <a href="${homeUrl ? escapeHtml(homeUrl) : asset('/')}" target="_blank" style="text-decoration:none;">
                <img src="${asset('/images/email/wordmark.png')}" width="260" height="30" alt="Manchester Gents" style="display:block;margin:0 auto;border:0;width:260px;height:30px;font-family:${SERIF};font-size:22px;line-height:30px;color:${COLORS.gold};letter-spacing:2px;">
              </a>
            </td>
          </tr>
          <tr>
            <td align="center" bgcolor="${COLORS.navy}" style="background-color:${COLORS.navy};padding:0 0 8px;">
              <table role="presentation" width="56" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="${COLORS.gold}" style="background-color:${COLORS.gold};height:1px;font-size:0;line-height:0;">&nbsp;</td></tr></table>
            </td>
          </tr>
          <tr>
            <td class="mg-pad" bgcolor="${COLORS.navy}" style="background-color:${COLORS.navy};padding:36px 48px 40px;">
              <h1 class="mg-heading" style="margin:0 0 ${nightLines ? '12px' : '26px'};font-family:${SERIF};font-size:32px;line-height:38px;font-weight:normal;color:${COLORS.cream};">${escapeHtml(heading)}</h1>${nightLines}${greeting ? para(greeting) : ''}${paragraphs.map(para).join('')}${steps.length ? stepRows(steps) : ''}${rows.length ? factRows(rows) : ''}${sections.length ? longSections(sectionsTitle, sections) : ''}${action ? button(action) : ''}${
                note
                  ? `
              <p style="margin:20px 0 0;font-family:${SANS};font-size:14px;line-height:22px;color:${COLORS.muted};">${escapeHtml(note)}</p>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td class="mg-pad" bgcolor="${COLORS.footer}" style="background-color:${COLORS.footer};padding:28px 48px 32px;border-top:1px solid ${COLORS.steel};">
              <p style="margin:0 0 10px;font-family:${SANS};font-size:13px;line-height:21px;color:${COLORS.soft};">Questions? Reply to this email or message <a href="${INSTAGRAM_URL}" target="_blank" style="color:${COLORS.gold};text-decoration:none;font-weight:600;">@manchestergents</a> on Instagram.</p>${
                unsubscribeUrl
                  ? `
              <p style="margin:0 0 10px;font-family:${SANS};font-size:13px;line-height:21px;color:${COLORS.muted};">Don’t want emails about nights and club news? <a href="${escapeHtml(unsubscribeUrl)}" target="_blank" style="color:${COLORS.soft};text-decoration:underline;">Turn them off</a>.</p>`
                  : ''
              }
              <p style="margin:0;font-family:${SERIF};font-size:13px;line-height:21px;color:${COLORS.muted};font-style:italic;">Manchester Gents. Good drinks, good company.</p>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// The plain-text part: one blank line between blocks, steps one per line.
export function renderMemberText({ heading = '', night = null, greeting = '', paragraphs = [], steps = [], rows = [], sections = [], sectionsTitle = '', action = null, note = '', unsubscribeUrl = null }) {
  const blocks = [
    heading,
    night && [night.when, night.where].filter(Boolean).join('\n'),
    greeting,
    ...paragraphs,
    steps.length ? steps.map((s, i) => `${i + 1}. ${s.text}${s.link ? ` ${s.link.url}` : ''}`).join('\n') : '',
    ...rows.map(([what, words]) => `${what}: ${words}`),
    sections.length ? sectionsTitle : '',
    ...sections.flatMap(({ title, blocks: words }) => [title, ...words]),
    action ? `${action.label}: ${action.url}` : '',
    note,
    '—',
    'Questions? Reply to this email or message @manchestergents on Instagram.',
    unsubscribeUrl ? `Don’t want emails about nights and club news? Turn them off: ${unsubscribeUrl}` : ''
  ];
  return blocks.filter((b) => b && String(b).trim()).join('\n\n');
}

export function renderMemberEmail(content) {
  return { html: renderMemberHtml(content), text: renderMemberText(content) };
}
