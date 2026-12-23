import { isSupportOpen } from '@/lib/support/config';
import { handleEvent } from '@/lib/support/messages';
import { forLog } from '@/lib/support/rows';
import { readEvent } from '@/lib/support/stripeEvent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Stripe's messages. Nobody signs in here: the signature shows it's Stripe.
// Anything but a 200 makes Stripe send the message again later.
export async function POST(request) {
  if (!isSupportOpen()) return Response.json({ error: 'Not found.' }, { status: 404 });

  let event;
  try {
    event = await readEvent(await request.text(), request.headers.get('stripe-signature'));
  } catch {
    // The error holds the whole message, so nothing of it is logged.
    console.error('Support: a message to the webhook wasn’t signed by Stripe.');
    return Response.json({ error: 'Bad signature.' }, { status: 400 });
  }

  try {
    return Response.json({ result: await handleEvent(event) });
  } catch (error) {
    console.error(`Stripe’s message ${event.id} (${event.type}) failed:`, forLog(error));
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
