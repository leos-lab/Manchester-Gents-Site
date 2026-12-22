// What the support routes (app/api/support) share.
import { v1, ApiError } from '../apiV1.js';
import { isSupportOpen } from './config.js';
import { SupportError } from './service.js';

// What our calls to Stripe can throw is named like this, e.g.
// StripeConnectionError. Its library has others, for calls we don't make.
const isStripeError = (error) => String(error?.type).startsWith('Stripe');

// Stripe's messages can quote an email address or part of a key, so only what
// kind of error it was is logged. Our own errors are logged whole.
export const forLog = (error) => (isStripeError(error) ? [error.type, error.code, error.requestId].filter(Boolean).join(' ') : error);

// Wraps the calls our page makes. To the app, and while support is off, they
// don't exist.
export const supportCall = (handler) =>
  v1(async (context) => {
    if (context.user.via !== 'web' || !isSupportOpen()) throw new ApiError('Not found.', 404);
    try {
      return await handler(context);
    } catch (error) {
      if (error instanceof SupportError) throw new ApiError(error.message, error.status, error.code);
      if (!isStripeError(error)) throw error;
      console.error('Support: Stripe failed:', forLog(error));
      // Not thrown: v1 replaces the words of a 503.
      return Response.json({ error: 'Couldn’t reach Stripe just now. Please try again.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  });
