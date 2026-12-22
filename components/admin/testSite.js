import { headers } from 'next/headers';
import { requestHost } from '@/lib/stage';

const LIVE_HOSTS = new Set(['www.manchestergents.com', 'manchestergents.com']);

// True on every copy of the site except the live one (dev, UAT, the Workers
// test hostnames, a local server). Dev and UAT hold the real member list, so
// anything sent from there reaches real people. Server components only.
export async function sendsToRealMembersFromTest() {
  const host = requestHost(await headers()).split(':')[0].toLowerCase();
  return !LIVE_HOSTS.has(host);
}
