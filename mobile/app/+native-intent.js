import { deepLinkPath, isOpenAppLink } from '../src/lib/tabRoutes';

// Links from outside the app: nights and galleries open inside What's on
// (L15), and one that starts the app opens inside a tab, with a way back.
// A plain "open the app" link to an app that's already running (`initial` is
// false) only brings it to the front: it stays on the screen it was on.
export function redirectSystemPath({ path, initial }) {
  try {
    if (!initial && isOpenAppLink(path)) return null;
    return deepLinkPath(path, { initial });
  } catch {
    return path;
  }
}
