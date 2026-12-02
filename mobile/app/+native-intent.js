import { deepLinkPath } from '../src/lib/tabRoutes';

// Links from outside the app: nights and galleries open inside What's on (L15).
export function redirectSystemPath({ path }) {
  try {
    return deepLinkPath(path);
  } catch {
    return path;
  }
}
