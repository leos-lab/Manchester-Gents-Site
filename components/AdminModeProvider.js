'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const AdminModeContext = createContext({ adminMode: false, toggleAdminMode: () => {} });

export function useAdminMode() {
  return useContext(AdminModeContext);
}

// Signing in or joining starts with admin mode off. Never throws: with storage
// blocked, the redirect that follows must still happen.
export function resetAdminMode() {
  try {
    window.localStorage.setItem('adminMode', 'false');
  } catch {
    // Nothing was saved, so there's nothing to forget.
  }
}

export default function AdminModeProvider({ children }) {
  const [adminMode, setAdminMode] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    // Some in-app browsers block storage, and this runs on every page.
    try {
      setAdminMode(window.localStorage.getItem('adminMode') === 'true');
    } catch {
      // Admin mode just starts off.
    }
  }, []);

  const value = useMemo(
    () => ({
      adminMode,
      toggleAdminMode: () => {
        setAdminMode((prev) => {
          const next = !prev;
          try {
            window.localStorage.setItem('adminMode', String(next));
          } catch {
            // Not remembered: it still changes on this page.
          }
          return next;
        });
      }
    }),
    [adminMode]
  );

  return <AdminModeContext.Provider value={value}>{children}</AdminModeContext.Provider>;
}
