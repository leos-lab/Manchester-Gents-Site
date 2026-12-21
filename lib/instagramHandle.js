import { randomUUID } from 'node:crypto';

// Members without Instagram get a stand-in handle (the column is required and
// unique): "noinsta_<name><6 random>". It's never shown as a handle.
export const FALLBACK_HANDLE_PREFIX = 'noinsta_';

export function isFallbackHandle(handle) {
  return typeof handle === 'string' && handle.startsWith(FALLBACK_HANDLE_PREFIX);
}

export function buildFallbackHandle(firstName, lastName) {
  const safeName = [firstName, lastName]
    .filter(Boolean)
    .map((part) => part.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .find((part) => part.length > 0);
  const suffix = randomUUID().replace(/-/g, '').slice(0, 6);
  const base = safeName ? safeName.slice(0, 10) : 'member';
  return `${FALLBACK_HANDLE_PREFIX}${base}${suffix}`;
}

// `isTaken(handle)` resolves true if another account already has it.
export async function generateFallbackHandle(firstName, lastName, isTaken) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = buildFallbackHandle(firstName, lastName);
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error('Unable to generate fallback handle');
}
