// Security headers for the middleware. The lists live in securityHeaders.cjs
// so next.config.js (CommonJS) can use them too.
import headers from './securityHeaders.cjs';

export const securityHeaders = headers.securityHeaders;

// Adds each header the response doesn't already have.
export function withSecurityHeaders(response, list) {
  for (const { key, value } of list) {
    if (!response.headers.has(key)) response.headers.set(key, value);
  }
  return response;
}
