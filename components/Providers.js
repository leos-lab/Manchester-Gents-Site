'use client';

import { SessionProvider } from 'next-auth/react';
import { ThemeProvider } from 'next-themes';
import AdminModeProvider from '@/components/AdminModeProvider';

export default function Providers({ session = null, children }) {
  return (
    // The server's session (app/layout.js), so the first paint is signed in.
    // No refetch on window focus: every page load already reads the session.
    <SessionProvider session={session} refetchOnWindowFocus={false}>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <AdminModeProvider>{children}</AdminModeProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
