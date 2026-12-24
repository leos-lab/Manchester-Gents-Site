import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, getAuthToken, setAuthToken, setEmailUnverifiedHandler, setUnauthorizedHandler } from '../lib/api';
import { needsEmailCheck } from '../lib/emailCheck';
import { refreshProfile } from '../lib/refreshProfile';
import { replaceSessionToken } from '../lib/newToken';
import { clearSession, loadSession, saveChatUrl, saveSession, saveUser } from '../lib/session';
import { unregisterPush } from '../lib/push';
import { clearSelections } from '../lib/duo';
import { clearDrafts } from '../lib/drafts';
import { clearPlace } from '../lib/chatPlace';
import { photoSends } from '../lib/photoSends';
import { clearChatPhotos } from '../lib/chatPhotoFiles';
import { forgetEvenings } from '../lib/evenings';
import { CHAT_URL } from '../config';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, token: null, user: null, chatUrl: null });

  // Re-entrant: a 401 from another request (or deleting the account) can ask
  // to sign out while it's already happening; they share the one sign-out.
  const signingOut = useRef(null);
  const signOut = useCallback(() => {
    signingOut.current ??= (async () => {
      await unregisterPush();
      await clearSession().catch(() => {});
      setAuthToken(null);
      clearSelections();
      clearDrafts();
      clearPlace();
      photoSends.clear();
      forgetEvenings();
      clearChatPhotos();
      setState({ loading: false, token: null, user: null, chatUrl: null });
    })().finally(() => {
      signingOut.current = null;
    });
    return signingOut.current;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => signOut());
    setEmailUnverifiedHandler(() => setState((s) => (!s.token || needsEmailCheck(s.user) ? s : { ...s, user: { ...s.user, emailVerified: false } })));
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
    const { me, refreshedToken } = await api.me({ token });
    const sessionToken = refreshedToken || token;
    const chatUrl = CHAT_URL;
    await saveSession({ token: sessionToken, user: me, chatUrl });
    setAuthToken(sessionToken);
    forgetEvenings();
    photoSends.clear();
    setState({ loading: false, token: sessionToken, user: me, chatUrl });
  }, []);

  // A new app token for the same member (after changing the password, the
  // server signs out other devices and hands this one a fresh token; GET
  // /api/v1/me also hands one over once the current one is 30 days old).
  // Resolves false, having done nothing, once signing out (src/lib/newToken.js).
  const latest = useRef(state);
  latest.current = state;
  const replaceToken = useCallback(
    (token) =>
      replaceSessionToken(token, {
        getToken: getAuthToken,
        isSigningOut: () => signingOut.current !== null,
        hold: (next) => {
          setAuthToken(next);
          setState((s) => (s.token ? { ...s, token: next } : s));
        },
        save: (next) => saveSession({ token: next, user: latest.current.user, chatUrl: latest.current.chatUrl }),
        clear: clearSession
      }),
    []
  );

  // The member as a PATCH /api/v1/me reply (or any other `me`) gives it.
  const updateUser = useCallback(async (me) => {
    if (!me) return;
    setState((s) => (s.token ? { ...s, user: me } : s));
    await saveUser(me).catch(() => {});
  }, []);

  // Refresh the cached profile (name, avatar, events attended…). A reply that
  // arrives late can't bring a session back (src/lib/refreshProfile.js).
  const userId = useRef(null);
  userId.current = state.user?.id ?? null;
  const refreshMe = useCallback(
    () =>
      refreshProfile({
        fetchMe: api.me,
        getToken: getAuthToken,
        isSigningOut: () => signingOut.current !== null,
        userId: () => userId.current,
        replaceToken,
        keepUser: updateUser
      }),
    [replaceToken, updateUser]
  );

  // The chat server's address from GET /api/v1/chat/token (ChatContext), so a
  // move of the chat server reaches phones that signed in before it.
  const updateChatUrl = useCallback((url) => {
    if (!url || typeof url !== 'string') return;
    setState((s) => (s.token && s.chatUrl !== url ? { ...s, chatUrl: url } : s));
    saveChatUrl(url).catch(() => {});
  }, []);

  const deleteAccount = useCallback(
    async (password) => {
      await api.deleteAccount(password);
      await signOut();
    },
    [signOut]
  );

  const value = useMemo(
    () => ({
      ...state,
      signedIn: Boolean(state.token),
      // Signed in, but still to confirm their email (app/check-email.js).
      emailPending: Boolean(state.token) && needsEmailCheck(state.user),
      signIn,
      signInWithToken,
      signOut,
      refreshMe,
      replaceToken,
      updateUser,
      updateChatUrl,
      deleteAccount
    }),
    [state, signIn, signInWithToken, signOut, refreshMe, replaceToken, updateUser, updateChatUrl, deleteAccount]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
