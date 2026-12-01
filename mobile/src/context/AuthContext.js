import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react';
import { api, setAuthToken, setUnauthorizedHandler } from '../lib/api';
import { clearSession, loadSession, saveSession, saveUser } from '../lib/session';
import { unregisterPush } from '../lib/push';
import { clearSelections } from '../lib/duo';
import { clearDrafts } from '../lib/drafts';
import { forgetEvenings } from '../lib/evenings';
import { CHAT_URL } from '../config';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, token: null, user: null, chatUrl: null });

  const signOut = useCallback(async () => {
    await unregisterPush();
    await clearSession();
    setAuthToken(null);
    clearSelections();
    clearDrafts();
    forgetEvenings();
    setState({ loading: false, token: null, user: null, chatUrl: null });
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => signOut());
    loadSession()
      .then((session) => {
        if (session?.token) setAuthToken(session.token);
        setState({
          loading: false,
          token: session?.token || null,
          user: session?.user || null,
          chatUrl: session?.chatUrl || CHAT_URL
        });
      })
      .catch(() => setState((s) => ({ ...s, loading: false })));
  }, [signOut]);

  const signIn = useCallback(async (identifier, password) => {
    const result = await api.login(identifier.trim(), password);
    const chatUrl = result.chatUrl || CHAT_URL;
    await saveSession({ token: result.token, user: result.user, chatUrl });
    setAuthToken(result.token);
    setState({ loading: false, token: result.token, user: result.user, chatUrl });
  }, []);

  // Development builds only (app/dev-sign-in.js): sign in with an app token
  // from scripts/sim-sign-in.sh. The token is checked with GET /api/v1/me
  // first, then stored exactly like a normal sign-in.
  const signInWithToken = useCallback(async (token) => {
    const { me } = await api.me({ token });
    const chatUrl = CHAT_URL;
    await saveSession({ token, user: me, chatUrl });
    setAuthToken(token);
    forgetEvenings();
    setState({ loading: false, token, user: me, chatUrl });
  }, []);

  // Refresh the cached profile (name, avatar, events attended…).
  const refreshMe = useCallback(async () => {
    const { me } = await api.me();
    await saveUser(me);
    setState((s) => ({ ...s, user: me }));
    return me;
  }, []);

  // A new app token for the same member (after changing the password, the
  // server signs out other devices and hands this one a fresh token).
  const replaceToken = useCallback(async (token) => {
    if (!token) return;
    setAuthToken(token);
    setState((s) => {
      saveSession({ token, user: s.user, chatUrl: s.chatUrl }).catch(() => {});
      return { ...s, token };
    });
  }, []);

  const deleteAccount = useCallback(
    async (password) => {
      await api.deleteAccount(password);
      await signOut();
    },
    [signOut]
  );

  const value = useMemo(
    () => ({ ...state, signedIn: Boolean(state.token), signIn, signInWithToken, signOut, refreshMe, replaceToken, deleteAccount }),
    [state, signIn, signInWithToken, signOut, refreshMe, replaceToken, deleteAccount]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
