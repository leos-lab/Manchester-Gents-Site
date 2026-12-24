// What brought a visitor on a day. Saving a "joined" and the sums both use this,
// so a visitor and their join land on the same lines. Pure.
//
// A visit has a day but no time, so there is no "first": the most seen wins,
// then the first by name, and row order doesn't matter.
export const DIRECT = 'Direct or unknown';

// Each name, then the tag spellings, domains and app referrers that mean it.
// Matched whole, so "notinstagram.com" isn't Instagram.
const SOURCES = new Map(
  Object.entries({
    Instagram: 'instagram ig instagram.com com.instagram.android',
    Facebook: 'facebook fb facebook.com fb.com fb.me com.facebook.katana',
    Messenger: 'messenger messenger.com com.facebook.orca',
    Threads: 'threads threads.net threads.com',
    Google: 'google google.com google.co.uk google.ie com.google.android.googlequicksearchbox',
    Bing: 'bing bing.com',
    DuckDuckGo: 'duckduckgo duckduckgo.com',
    WhatsApp: 'whatsapp whatsapp.com web.whatsapp.com api.whatsapp.com chat.whatsapp.com wa.me com.whatsapp',
    Telegram: 'telegram telegram.org t.me org.telegram.messenger',
    Snapchat: 'snapchat snapchat.com com.snapchat.android',
    X: 'x twitter x.com twitter.com t.co com.twitter.android',
    TikTok: 'tiktok tiktok.com vm.tiktok.com com.zhiliaoapp.musically',
    LinkedIn: 'linkedin linkedin.com lnkd.in com.linkedin.android',
    Linktree: 'linktree linktr.ee',
    YouTube: 'youtube youtube.com youtu.be com.google.android.youtube',
    Reddit: 'reddit reddit.com com.reddit.frontpage',
    Email: 'email e-mail mail.google.com com.google.android.gm outlook.live.com outlook.office.com mail.yahoo.com',
    // What the link maker writes.
    'News email': 'news',
    Poster: 'poster'
  }).flatMap(([name, spellings]) => spellings.split(' ').map((spelling) => [spelling, name]))
);

function sourceName(value) {
  const plain = value.replace(/^www\./, '');
  return SOURCES.get(plain) || plain;
}

// For a visit or a join: its tag, else the referring site.
export function nameOfSource(row) {
  const from = row.source || row.referrer;
  return from ? sourceName(from) : DIRECT;
}

// The campaign line a visit or a join is on, or null.
export const campaignOf = (row) => (row.campaign ? { campaign: row.campaign, source: nameOfSource(row), medium: row.medium || null } : null);

export const byName = new Intl.Collator('en-GB', { numeric: true }).compare;

// The most seen, then the first by name. Undefined for an empty list.
export function mostSeen(values) {
  const seen = new Map();
  for (const value of values) seen.set(value, (seen.get(value) || 0) + 1);
  return [...seen].sort(([a, m], [b, n]) => n - m || byName(a, b))[0]?.[0];
}

// One visitor-day's visits: the source's name (tagged before referred), the
// campaign line among the visits with that source, and what one such visit
// says, as a join saves it.
export function dayOrigin(rows) {
  const tagged = rows.filter((row) => row.source);
  const referred = rows.filter((row) => row.referrer);
  const source = mostSeen((tagged.length ? tagged : referred).map(nameOfSource)) || DIRECT;
  const theirs = rows.filter((row) => nameOfSource(row) === source);
  const found = mostSeen(theirs.filter((row) => row.campaign).map((row) => JSON.stringify(campaignOf(row))));
  let from = found ? theirs.filter((row) => JSON.stringify(campaignOf(row)) === found) : theirs;
  if (from.some((row) => row.source)) from = from.filter((row) => row.source);
  const said = mostSeen(from.map((row) => JSON.stringify([row.source || null, row.referrer || null, row.medium || null, row.campaign || null])));
  const [tag, referrer, medium, campaign] = said ? JSON.parse(said) : [null, null, null, null];
  return { source, campaign: found ? JSON.parse(found) : null, visit: { source: tag, referrer, medium, campaign } };
}
