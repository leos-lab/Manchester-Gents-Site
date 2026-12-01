import { cache } from 'react';
import { getServerSession } from 'next-auth';
import { authOptions } from './auth';

// The signed-in member's session, read once per page render (a page, its
// metadata and its server components share it) instead of once per call.
export const getSession = cache(() => getServerSession(authOptions));
