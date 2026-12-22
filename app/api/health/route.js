import { checkHealth } from '@/lib/health';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// 200 when the site can serve members, 503 when it's in maintenance (database
// down or MAINTENANCE_MODE on). Photos being down alone doesn't fail it.
export async function GET() {
  const health = await checkHealth();
  return Response.json(health, {
    status: health.ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' }
  });
}
