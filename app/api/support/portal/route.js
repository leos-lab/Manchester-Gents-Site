import { supportCall } from '@/lib/support/api';
import { openPortal } from '@/lib/support/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The address of Stripe's page to cancel, change card or see receipts.
export const POST = supportCall(({ user }) => openPortal(user.id));
