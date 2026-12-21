// The uptime alert email (for Leo): what failed, how, since when, where it
// runs and the first commands to look at it. Pure, so tests can render it.
//
// renderAlert({ results, now, statusUrl }) → { subject, text, html }
//   results: every check, in order: { name, url, ok, detail, ms, fails,
//            since (ISO, first failure in this run of failures), downFor (ms,
//            set on the sweep a check recovers), change: 'down' | 'up' | null,
//            runbook: { where, commands: [string], links: [{ label, url }] } }
//   now:     Date of this sweep
//   statusUrl: the Worker's own JSON status page

const C = {
  page: '#0d1117',
  panel: '#161b22',
  line: '#30363d',
  text: '#e6edf3',
  dim: '#8b949e',
  red: '#f85149',
  redBg: '#2a1215',
  green: '#3fb950',
  greenBg: '#102417',
  amber: '#d29922',
  code: '#0b0f14',
  link: '#58a6ff',
  gold: '#ffd460'
};
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// "14:05:12" and "Mon 21 Dec, 14:05" in London time.
function london(date, withDay = false) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    ...(withDay ? { weekday: 'short', day: 'numeric', month: 'short' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    ...(withDay ? {} : { second: '2-digit' }),
    hour12: false
  }).format(d);
}

// 95_000 → "1m 35s", 7_500_000 → "2h 5m".
export function duration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function alertSubject(results) {
  const down = results.filter((r) => r.change === 'down');
  const up = results.filter((r) => r.change === 'up');
  const still = results.filter((r) => !r.ok && r.change !== 'down' && r.alerted);
  const names = (list) => list.map((r) => r.name).join(', ');
  if (down.length) {
    const extra = still.length ? ` (+${still.length} still down)` : '';
    return `🔴 MG uptime: ${down.length === 1 ? `${down[0].name} is down` : `${down.length} checks down: ${names(down)}`}${extra}`;
  }
  if (still.length) return `🟠 MG uptime: ${names(up)} back up, ${still.length} still down`;
  return `🟢 MG uptime: ${up.length === 1 ? `${up[0].name} back up${up[0].downFor ? ` after ${duration(up[0].downFor)}` : ''}` : `${names(up)} back up`}`;
}

function pill(text, fg, bg) {
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${bg};color:${fg};font-family:${MONO};font-size:12px;line-height:18px;font-weight:700;">${esc(text)}</span>`;
}

function kv(label, value) {
  return `<tr><td valign="top" style="padding:3px 12px 3px 0;font-family:${MONO};font-size:12px;line-height:18px;color:${C.dim};white-space:nowrap;">${esc(label)}</td><td style="padding:3px 0;font-family:${MONO};font-size:12px;line-height:18px;color:${C.text};overflow-wrap:anywhere;">${value}</td></tr>`;
}

function card(r, now) {
  const down = !r.ok;
  const accent = down ? C.red : C.green;
  const facts = [
    kv('target', `<a href="${esc(r.url)}" style="color:${C.link};text-decoration:none;">${esc(r.url)}</a>`),
    kv('result', `<span style="color:${accent};font-weight:700;">${esc(r.detail)}</span>${Number.isFinite(r.ms) ? ` <span style="color:${C.dim};">in ${esc(r.ms)} ms</span>` : ''}`),
    down && r.since ? kv('failing since', `${esc(london(r.since))} <span style="color:${C.dim};">(${esc(duration(now - new Date(r.since)))}, ${esc(r.fails)} checks in a row)</span>`) : '',
    !down && r.downFor ? kv('was down for', esc(duration(r.downFor))) : '',
    r.runbook?.where ? kv('runs on', esc(r.runbook.where)) : ''
  ].join('');
  const commands = down && r.runbook?.commands?.length
    ? `<div style="margin:12px 0 0;font-family:${SANS};font-size:12px;line-height:18px;color:${C.dim};">First look</div>
       <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0;"><tr><td bgcolor="${C.code}" style="background:${C.code};border:1px solid ${C.line};border-radius:6px;padding:10px 12px;font-family:${MONO};font-size:12px;line-height:19px;color:${C.text};white-space:pre-wrap;overflow-wrap:anywhere;">${r.runbook.commands.map(esc).join('\n')}</td></tr></table>`
    : '';
  const links = down && r.runbook?.links?.length
    ? `<div style="margin:10px 0 0;font-family:${SANS};font-size:13px;line-height:20px;">${r.runbook.links.map((l) => `<a href="${esc(l.url)}" style="color:${C.link};text-decoration:none;margin-right:16px;">${esc(l.label)}</a>`).join('')}</div>`
    : '';
  return `
          <tr><td style="padding:0 0 12px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.panel}" style="background:${C.panel};border:1px solid ${C.line};border-left:4px solid ${accent};border-radius:6px;">
              <tr><td style="padding:14px 16px;">
                <div style="font-family:${SANS};font-size:16px;line-height:22px;font-weight:600;color:${C.text};margin:0 0 8px;">${esc(r.name)} &nbsp;${down ? pill('down', C.red, C.redBg) : pill('up', C.green, C.greenBg)}</div>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">${facts}</table>${commands}${links}
              </td></tr>
            </table>
          </td></tr>`;
}

function section(title, rows) {
  if (!rows) return '';
  return `
          <tr><td style="padding:18px 0 8px;font-family:${SANS};font-size:13px;line-height:18px;font-weight:600;color:${C.dim};">${esc(title)}</td></tr>${rows}`;
}

export function renderAlert({ results, now = new Date(), statusUrl = '' }) {
  const subject = alertSubject(results);
  const newlyDown = results.filter((r) => r.change === 'down');
  const stillDown = results.filter((r) => !r.ok && r.change !== 'down' && r.alerted);
  const recovered = results.filter((r) => r.change === 'up');
  const downCount = results.filter((r) => !r.ok).length;
  const headline = downCount
    ? `${downCount} of ${results.length} checks failing`
    : `All ${results.length} checks passing`;

  const table = results
    .map(
      (r) => `<tr>
              <td width="18" style="padding:7px 0 7px 12px;border-top:1px solid ${C.line};font-size:12px;line-height:18px;color:${r.ok ? C.green : C.red};">●</td>
              <td style="padding:7px 8px;border-top:1px solid ${C.line};font-family:${SANS};font-size:13px;line-height:18px;color:${C.text};">${esc(r.name)}</td>
              <td style="padding:7px 8px;border-top:1px solid ${C.line};font-family:${MONO};font-size:12px;line-height:18px;color:${r.ok ? C.dim : C.red};">${esc(r.detail)}</td>
              <td align="right" style="padding:7px 12px 7px 8px;border-top:1px solid ${C.line};font-family:${MONO};font-size:12px;line-height:18px;color:${C.dim};white-space:nowrap;">${Number.isFinite(r.ms) ? `${esc(r.ms)} ms` : ''}</td>
            </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(subject)}</title></head>
<body bgcolor="${C.page}" style="margin:0;padding:0;background:${C.page};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(headline)}. ${esc([...newlyDown, ...recovered].map((r) => `${r.name}: ${r.detail}`).join(' · '))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page};">
    <tr><td align="center" style="padding:20px 10px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;">
        <tr><td style="padding:0 0 4px;font-family:${MONO};font-size:12px;line-height:18px;color:${C.dim};"><span style="color:${C.gold};">mg-uptime</span> · sweep at ${esc(london(now, true))} · every 5 min, alerts after 2 fails</td></tr>
        <tr><td style="padding:0 0 6px;font-family:${SANS};font-size:22px;line-height:30px;font-weight:600;color:${downCount ? C.red : C.green};">${esc(headline)}</td></tr>
        <tr><td>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${section('Down now', newlyDown.map((r) => card(r, now)).join(''))}${section('Still down', stillDown.map((r) => card(r, now)).join(''))}${section('Back up', recovered.map((r) => card(r, now)).join(''))}
          </table>
        </td></tr>
        <tr><td style="padding:18px 0 8px;font-family:${SANS};font-size:13px;line-height:18px;font-weight:600;color:${C.dim};">All checks</td></tr>
        <tr><td>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.panel}" style="background:${C.panel};border:1px solid ${C.line};border-radius:6px;border-collapse:separate;">
            ${table}
          </table>
        </td></tr>
        <tr><td style="padding:16px 0 0;font-family:${MONO};font-size:12px;line-height:20px;color:${C.dim};">${statusUrl ? `Live status: <a href="${esc(statusUrl)}" style="color:${C.link};text-decoration:none;">${esc(statusUrl)}</a><br>` : ''}Logs: npx wrangler tail mg-uptime (from cloudflare/uptime)</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  const block = (r) =>
    [
      `${r.ok ? 'UP  ' : 'DOWN'} ${r.name}`,
      `  target: ${r.url}`,
      `  result: ${r.detail}${Number.isFinite(r.ms) ? ` in ${r.ms} ms` : ''}`,
      !r.ok && r.since ? `  failing since: ${london(r.since)} (${duration(now - new Date(r.since))}, ${r.fails} checks in a row)` : '',
      r.ok && r.downFor ? `  was down for: ${duration(r.downFor)}` : '',
      r.runbook?.where ? `  runs on: ${r.runbook.where}` : '',
      !r.ok && r.runbook?.commands?.length ? `  first look:\n${r.runbook.commands.map((c) => `    ${c}`).join('\n')}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  const text = [
    `${headline} (sweep at ${london(now, true)})`,
    newlyDown.length ? `Down now\n\n${newlyDown.map(block).join('\n\n')}` : '',
    stillDown.length ? `Still down\n\n${stillDown.map(block).join('\n\n')}` : '',
    recovered.length ? `Back up\n\n${recovered.map(block).join('\n\n')}` : '',
    `All checks\n${results.map((r) => `${r.ok ? 'ok  ' : 'FAIL'} ${r.name}: ${r.detail}${Number.isFinite(r.ms) ? ` (${r.ms} ms)` : ''}`).join('\n')}`,
    statusUrl ? `Live status: ${statusUrl}` : ''
  ]
    .filter(Boolean)
    .join('\n\n');

  return { subject, text, html };
}
