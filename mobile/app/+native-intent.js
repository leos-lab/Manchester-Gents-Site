import { emailLinkPath, keepForSignIn } from '../src/lib/emailLinks.js';
import { deepLinkPath, isOpenAppLink } from '../src/lib/tabRoutes.js';
import { noteOpenedBy, takePlace } from '../src/lib/reopenPlace.js';

// Links from outside the app: nights and galleries open inside What's on
// (L15), and one that starts the app opens inside a tab, with a way back.
// The links in our emails (https://…/go/…) become the app's own screens.
// A plain "open the app" link to an app that's already running (`initial` is
// false) only brings it to the front: it stays on the screen it was on.
// Reopened by an update, it starts where they were (src/lib/reopenPlace.js).
export function redirectSystemPath({ path: link, initial }) {
  let path = link;
  try {
    if (initial) {
      path = takePlace() || link;
      noteOpenedBy(path);
    }
    const screen = emailLinkPath(path);
    if (screen) {
      keepForSignIn(screen);
      return screen === '/' && !initial ? null : screen;
    }
    if (!initial && isOpenAppLink(path)) return null;
    return deepLinkPath(path, { initial });
  } catch {
    return path;
  }
}
