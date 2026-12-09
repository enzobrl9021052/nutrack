import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as ExpoLinking from 'expo-linking';
import { api, setInMemoryToken, ApiError } from './api';
import { tokenStore } from './tokenStore';

WebBrowser.maybeCompleteAuthSession();

export type AuthUser = {
  user_id: string;
  email: string;
  name?: string | null;
  picture?: string | null;
};

export type ProfileState = {
  name?: string | null;
  sex: 'male' | 'female';
  age: number;
  height_cm: number;
  weight_kg: number;
  activity_level: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  goal: 'lose' | 'maintain' | 'gain';
  onboarded: boolean;
};

type AuthState = {
  loading: boolean;
  user: AuthUser | null;
  profile: ProfileState | null;
  signIn: () => Promise<void>;
  signInWithApple: (data: { identity_token: string; email?: string | null; full_name?: string | null }) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  loading: true,
  user: null,
  profile: null,
  signIn: async () => {},
  signInWithApple: async () => {},
  signOut: async () => {},
  deleteAccount: async () => {},
  refreshProfile: async () => {},
});

export const useAuth = () => useContext(AuthContext);

function extractSessionId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const processedIds = useRef<Set<string>>(new Set());
  const capturedUrlRef = useRef<string | null>(null);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await api.getProfile();
      setProfile(res.profile);
    } catch (e) {
      console.warn('getProfile failed', e);
    }
  }, []);

  const processSessionId = useCallback(async (sessionId: string) => {
    if (processedIds.current.has(sessionId)) return;
    processedIds.current.add(sessionId);
    try {
      const res = await api.exchangeSession(sessionId);
      const token = res.session_token as string;
      await tokenStore.set(token);
      setInMemoryToken(token);
      setUser(res.user);
      await fetchProfile();
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const cleanHash = window.location.hash.replace(/[#&]?session_id=[^&]*/g, '').replace(/^#&/, '#').replace(/^#$/, '');
        const cleanSearch = window.location.search.replace(/[?&]?session_id=[^&]*/g, '').replace(/^\?&/, '?').replace(/^\?$/, '');
        const newUrl = window.location.pathname + cleanSearch + cleanHash;
        try { window.history.replaceState(window.history.state, '', newUrl); } catch {}
      }
    } catch (e) {
      console.warn('Session exchange failed', e);
    }
  }, [fetchProfile]);

  useEffect(() => {
    let sub: any = null;

    const boot = async () => {
      let bootSessionId: string | null = null;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        bootSessionId = extractSessionId(window.location.hash) || extractSessionId(window.location.search);
      } else {
        try {
          const initialUrl = await Linking.getInitialURL();
          bootSessionId = extractSessionId(initialUrl) || extractSessionId(capturedUrlRef.current);
        } catch {}
      }

      if (bootSessionId) {
        await processSessionId(bootSessionId);
        setLoading(false);
        return;
      }

      const stored = await tokenStore.get();
      if (stored) {
        setInMemoryToken(stored);
        try {
          const me = await api.getMe();
          setUser(me.user);
          await fetchProfile();
        } catch (e: any) {
          if (e instanceof ApiError && e.status === 401) {
            await tokenStore.clear();
            setInMemoryToken(null);
          } else {
            console.warn('getMe failed', e);
          }
        }
      }
      setLoading(false);
    };

    if (Platform.OS !== 'web') {
      sub = Linking.addEventListener('url', ({ url }) => {
        capturedUrlRef.current = url;
        const sid = extractSessionId(url);
        if (sid) processSessionId(sid);
      });
    }

    boot();

    return () => {
      if (sub && typeof sub.remove === 'function') sub.remove();
    };
  }, [processSessionId, fetchProfile]);

  const signIn = useCallback(async () => {
    const redirectUrl =
      Platform.OS === 'web'
        ? (typeof window !== 'undefined' ? window.location.origin + '/' : '/')
        : ExpoLinking.createURL('');
    const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.location.href = authUrl;
      return;
    }

    try {
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
      let url: string | null = null;
      if (result.type === 'success' && (result as any).url) {
        url = (result as any).url;
      }
      if (!url) url = capturedUrlRef.current;
      if (!url) {
        try { url = await Linking.getInitialURL(); } catch {}
      }
      const sid = extractSessionId(url);
      if (sid) await processSessionId(sid);
    } catch (e) {
      console.warn('openAuthSessionAsync failed', e);
    }
  }, [processSessionId]);

  const signOut = useCallback(async () => {
    try { await api.logout(); } catch {}
    await tokenStore.clear();
    setInMemoryToken(null);
    setUser(null);
    setProfile(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    await tokenStore.clear();
    setInMemoryToken(null);
    setUser(null);
    setProfile(null);
  }, []);

  const signInWithApple = useCallback(async (data: { identity_token: string; email?: string | null; full_name?: string | null }) => {
    const res = await api.appleAuth(data);
    const token = res.session_token as string;
    await tokenStore.set(token);
    setInMemoryToken(token);
    setUser(res.user);
    await fetchProfile();
  }, [fetchProfile]);

  return (
    <AuthContext.Provider value={{ loading, user, profile, signIn, signInWithApple, signOut, deleteAccount, refreshProfile: fetchProfile }}>
      {children}
    </AuthContext.Provider>
  );
}
