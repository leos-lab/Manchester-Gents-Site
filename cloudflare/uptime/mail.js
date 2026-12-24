// How an alert is sent: Amazon SES first (tenant pinstripe-alerts), then the old MXroute
// mailbox if that fails, so an alert isn't lost with one of them.
function routes(env) {
  const server = (host, port, username, password) => ({
    host, port: Number(port), secure: Number(port) === 465, credentials: { username, password }, authType: ['plain', 'login']
  });
  const list = [];
  if (env.SES_SMTP_USER && env.SES_SMTP_PASS) {
    list.push({
      server: server(env.SES_SMTP_HOST, env.SES_SMTP_PORT, env.SES_SMTP_USER, env.SES_SMTP_PASS),
      from: env.ALERT_FROM,
      headers: { 'X-SES-TENANT': env.ALERT_TENANT, 'X-SES-CONFIGURATION-SET': env.ALERT_TENANT }
    });
  }
  if (env.SMTP_USER && env.SMTP_PASS) {
    list.push({ server: server(env.SMTP_HOST, env.SMTP_PORT, env.SMTP_USER, env.SMTP_PASS), from: env.FALLBACK_FROM });
  }
  return list;
}

// send: WorkerMailer.send in the Worker.
export async function sendAlert(env, { subject, text, html }, send) {
  if (!env.ALERT_TO) return;
  let failed = null;
  for (const { server, from, headers } of routes(env)) {
    try {
      await send(server, { from: { name: 'MG uptime', email: from }, to: env.ALERT_TO, subject, text, html, ...(headers && { headers }) });
      return;
    } catch (error) {
      console.error(`Alert not sent through ${server.host}: ${error?.message || error}`);
      failed = error;
    }
  }
  if (failed) throw failed;
}
