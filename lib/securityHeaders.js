// Security headers: the list lives in securityHeaders.cjs so next.config.js
// (CommonJS) can use it too.
import headers from './securityHeaders.cjs';

export const SECURITY_HEADERS = headers.SECURITY_HEADERS;

export function withSecurityHeaders(response) {
  for (const { key, value } of SECURITY_HEADERS) {
    if (!response.headers.has(key)) response.headers.set(key, value);
  }
  return response;
}
