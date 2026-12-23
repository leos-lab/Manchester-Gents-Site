// What the uptime monitor checks (index.js), with the notes its alert email
// shows next to a failure (alertEmail.js).
// runbook: shown in the alert next to a failure. Keep it in step with the KB
// (/Volumes/claude/kb/projects/<project>.md) when a service moves.
export const CHECKS = [
  {
    name: 'Prod website',
    url: 'https://www.manchestergents.com/',
    runbook: {
      where: 'Cloudflare Worker mg-site, deployed from main (DB via Hyperdrive to db.pinstripehq.com)',
      commands: ['curl -s https://www.manchestergents.com/api/health', 'npx wrangler tail mg-site --format pretty', 'npx wrangler deployments list --env prod'],
      links: [{ label: 'Workers dashboard', url: 'https://dash.cloudflare.com/?to=/:account/workers-and-pages' }]
    }
  },
  {
    name: 'UAT website',
    url: 'https://uat.manchestergents.com/',
    runbook: {
      where: 'Cloudflare Worker mg-site-uat, deployed from uat (DB via Hyperdrive to db.pinstripehq.com)',
      commands: ['curl -s https://uat.manchestergents.com/api/health', 'npx wrangler tail mg-site-uat --format pretty'],
      links: [{ label: 'Workers dashboard', url: 'https://dash.cloudflare.com/?to=/:account/workers-and-pages' }]
    }
  },
  {
    name: 'Dev website',
    url: 'https://dev.manchestergents.com/api/health',
    json: true,
    runbook: {
      where: 'Cloudflare Worker mg-site-dev (DB via Hyperdrive to db.pinstripehq.com)',
      commands: ['curl -s https://dev.manchestergents.com/api/health', 'npx wrangler tail mg-site-dev --format pretty'],
      links: [{ label: 'Workers dashboard', url: 'https://dash.cloudflare.com/?to=/:account/workers-and-pages' }]
    }
  },
  {
    name: 'Photos (Pinstripe API)',
    url: 'https://api.pinstripehq.com/api/sites',
    runbook: {
      where: 'pinstripe-vps /opt/Pinstripe-API: Caddy -> front (nginx) -> app, photos on R2 (N100 copy installed, stopped)',
      commands: [
        "ssh leo@188.245.29.205 'docker ps --filter name=pinstripe-photo-api --filter name=caddy'",
        "ssh leo@188.245.29.205 'docker logs --tail 100 pinstripe-photo-api-app-1'",
        "ssh leo@188.245.29.205 'docker exec caddy wget -qO- http://pinstripe-api/api/sites | head -c 200'",
        '# fail back to the N100: KB projects/pinstripe-api.md'
      ]
    }
  },
  {
    name: 'Chat (live)',
    url: 'https://chat.manchestergents.com/health',
    runbook: {
      where: 'pinstripe-vps /opt/mg-chat: mg-chat-chat-prod-1 behind Cloudflare Tunnel mg-chat-tunnel-1 (N100 copy in /opt/stacks/mg-chat-fallback, stopped)',
      commands: [
        "ssh leo@188.245.29.205 'docker ps --filter name=mg-chat'",
        "ssh leo@188.245.29.205 'docker logs --tail 100 mg-chat-chat-prod-1'",
        "ssh leo@188.245.29.205 'docker logs --tail 50 mg-chat-tunnel-1'",
        '# restart: cd /opt/mg-chat && docker compose -p mg-chat restart chat-prod',
        '# VPS lost: KB plans/cloud-switch-over.md. Never run both copies at once'
      ]
    }
  },
  {
    name: 'Chat (dev)',
    url: 'https://chat-dev.manchestergents.com/health',
    runbook: {
      where: 'pinstripe-vps /opt/mg-chat: mg-chat-chat-dev-1 behind Cloudflare Tunnel mg-chat-tunnel-dev-1 (N100 copy installed, stopped)',
      commands: [
        "ssh leo@188.245.29.205 'docker ps --filter name=mg-chat'",
        "ssh leo@188.245.29.205 'docker logs --tail 100 mg-chat-chat-dev-1'",
        "ssh leo@188.245.29.205 'docker logs --tail 50 mg-chat-tunnel-dev-1'",
        '# restart: cd /opt/mg-chat && docker compose -p mg-chat restart chat-dev'
      ]
    }
  },
  {
    name: 'Chat (UAT)',
    url: 'https://chat-uat.manchestergents.com/health',
    runbook: {
      where: 'pinstripe-vps /opt/mg-chat: mg-chat-chat-uat-1 behind Cloudflare Tunnel mg-chat-tunnel-uat-1 (N100 copy installed, stopped)',
      commands: [
        "ssh leo@188.245.29.205 'docker ps --filter name=mg-chat'",
        "ssh leo@188.245.29.205 'docker logs --tail 100 mg-chat-chat-uat-1'",
        "ssh leo@188.245.29.205 'docker logs --tail 50 mg-chat-tunnel-uat-1'",
        '# restart: cd /opt/mg-chat && docker compose -p mg-chat restart chat-uat'
      ]
    }
  },
  // PinstripeHQ DB pooler (PgBouncer). After the cloud switch this host is the Hetzner server,
  // so this one check covers the cloud database too (KB plans/cloud-switch-over.md).
  {
    name: 'Database (db.pinstripehq.com)',
    tcp: { hostname: 'db.pinstripehq.com', port: 6432 },
    url: 'postgres://db.pinstripehq.com:6432',
    runbook: {
      where: 'PgBouncer on whichever host db.pinstripehq.com points at: Hetzner pinstripe-vps after the cloud switch, the N100 before it',
      commands: [
        'dig +short db.pinstripehq.com   # which host?',
        'nc -vz db.pinstripehq.com 6432',
        '# on that host: docker ps --filter name=pinstripehq-db && docker logs --tail 100 pinstripehq-db-pgbouncer'
      ]
    }
  }
];
