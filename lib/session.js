import { cache } from 'react';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth';
import { needsEmailCheck } from './emailCheck';

// The signed-in member's session, read once per page render (a page, its
// metadata and its server components share it) instead of once per call.
export const getSession = cache(() => getServerSession(authOptions));

// The same, but null until the member has confirmed their email: for pages
// that are open to everyone and show members more (names, photos). They get
// what a visitor gets, on the server: components/EmailCheckGate.js only hides
// a page in the browser, after its data has been sent.
export const getConfirmedSession = cache(async () => {
  const session = await getSession();
  return needsEmailCheck(session?.user) ? null : session;
});
