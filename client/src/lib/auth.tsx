import { isAuthSessionMissingError, type Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { AuthFailure } from '@/i18n/errors';

import { readWebUrl } from './config';
import { CONSENT_AT_KEY, CONSENT_VERSION_KEY } from './policy';
import { getSupabase } from './supabase';

type AuthState = { session: Session | null; loading: boolean };

const AuthContext = createContext<AuthState>({ session: null, loading: true });

/** Tracks the Supabase session; screens read it with `useSession`. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    const supabase = getSupabase();
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setState({ session: data.session, loading: false });
      })
      .catch(() => {
        if (active) setState({ session: null, loading: false });
      });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setState({ session, loading: false });
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useSession(): AuthState {
  return useContext(AuthContext);
}

/** The signed-in User's id; only use under the signed-in routes. */
export function useUserId(): string {
  const { session } = useSession();
  if (session === null) {
    throw new Error('useUserId needs a signed-in User');
  }
  return session.user.id;
}

/** Outcome of a sign-up: signed straight in, or waiting on email confirmation. */
export type SignUpResult = 'signed-in' | 'confirm-email';

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) {
    throw new AuthFailure(error.code);
  }
}

/** What the User accepted at sign-up: the policy version and when (ISO timestamp). */
export type Consent = { version: string; acceptedAt: string };

/** Signs up; the consent is stored with the account in its auth metadata. */
export async function signUp(
  email: string,
  password: string,
  consent: Consent,
): Promise<SignUpResult> {
  const { data, error } = await getSupabase().auth.signUp({
    email,
    password,
    options: {
      data: { [CONSENT_VERSION_KEY]: consent.version, [CONSENT_AT_KEY]: consent.acceptedAt },
      emailRedirectTo: webUrl('/'),
    },
  });
  if (error) {
    throw new AuthFailure(error.code);
  }
  return data.session ? 'signed-in' : 'confirm-email';
}

/**
 * Sign out on this device only. `local` scope also works after the account was
 * deleted, when the server no longer knows the session.
 */
export async function signOut(): Promise<void> {
  await getSupabase().auth.signOut({ scope: 'local' });
}

/**
 * Where an emailed link brings the User back: a route of the web app on every platform. Native
 * builds use `EXPO_PUBLIC_WEB_URL`; without it the link falls back to Supabase's site URL.
 */
export function webUrl(path: string): string | undefined {
  if (Platform.OS === 'web') return `${window.location.origin}${path}`;
  const origin = readWebUrl();
  return origin ? `${origin}${path}` : undefined;
}

/** Sends the confirmation email of an account that has not confirmed it yet. */
export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await getSupabase().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: webUrl('/') },
  });
  if (error) {
    throw new AuthFailure(error.code);
  }
}

/**
 * Asks for a password-reset email. Supabase answers the same for an email with no account, so a
 * success proves nothing about the account and the screen must word it neutrally.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
    redirectTo: webUrl('/reset-password'),
  });
  if (error) {
    throw new AuthFailure(error.code);
  }
}

/** Sets the password of the signed-in User; after a reset link the session is the link's own. */
export async function updatePassword(password: string): Promise<void> {
  const { error } = await getSupabase().auth.updateUser({ password });
  if (error) {
    // supabase-js turns the server's `session_not_found` (a revoked or signed-out session) into an
    // AuthSessionMissingError without a code; keep it recognisable as a session that is gone.
    throw new AuthFailure(isAuthSessionMissingError(error) ? 'session_not_found' : error.code);
  }
}
