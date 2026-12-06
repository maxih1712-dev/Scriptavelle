// Anmeldestatus und Konto-Aktionen (Supabase Auth).

import { useSyncExternalStore } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { backendConfigured, siteUrl } from './config';
import { getSupabase } from './client';

export type AuthStatus = 'disabled' | 'loading' | 'signed-out' | 'signed-in';

export interface AuthState {
  status: AuthStatus;
  user: User | null;
  displayName: string;
  /** Rückkehr über „Passwort vergessen“-Link: neues Passwort setzen */
  recovery: boolean;
  isAdmin: boolean;
}

let state: AuthState = { status: backendConfigured ? 'loading' : 'disabled', user: null, displayName: '', recovery: false, isAdmin: false };
const listeners = new Set<() => void>();
const userListeners = new Set<(user: User | null) => void>();

function set(patch: Partial<AuthState>) {
  const prevUser = state.user?.id ?? null;
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  const nextUser = state.user?.id ?? null;
  if (prevUser !== nextUser) userListeners.forEach((l) => l(state.user));
}

export function getAuth(): AuthState {
  return state;
}

export function useAuth(): AuthState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** Wird bei jedem Wechsel des angemeldeten Nutzers aufgerufen (auch null). */
export function onUserChange(fn: (user: User | null) => void) {
  userListeners.add(fn);
  return () => userListeners.delete(fn);
}

async function loadProfile(user: User) {
  const sb = await getSupabase();
  if (!sb) return;
  const [{ data: profile }, { data: admin }] = await Promise.all([
    sb.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    sb.rpc('is_admin'),
  ]);
  if (state.user?.id !== user.id) return;
  set({ displayName: profile?.display_name ?? '', isAdmin: admin === true });
}

function applySession(session: Session | null) {
  const user = session?.user ?? null;
  if (user) {
    set({ status: 'signed-in', user, displayName: state.user?.id === user.id ? state.displayName : String(user.user_metadata?.display_name ?? '') });
    loadProfile(user).catch(() => undefined);
  } else set({ status: 'signed-out', user: null, displayName: '', isAdmin: false });
}

let started: Promise<void> | null = null;
export function initAuth(): Promise<void> {
  if (started) return started;
  started = (async () => {
    const sb = await getSupabase().catch(() => null);
    if (!sb) {
      if (backendConfigured) set({ status: 'signed-out' });
      return;
    }
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') set({ recovery: true });
      // Supabase erlaubt in diesem Callback keine weiteren Auth-Aufrufe → entkoppeln
      setTimeout(() => applySession(session), 0);
    });
    const { data } = await sb.auth.getSession();
    applySession(data.session);
  })();
  return started;
}

async function client() {
  const sb = await getSupabase();
  if (!sb) throw new Error('Für diese Installation ist kein Konto-Server eingerichtet.');
  return sb;
}

export async function signUp(email: string, password: string, displayName: string) {
  const sb = await client();
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: siteUrl(), data: { display_name: displayName.trim().slice(0, 60) } },
  });
  if (error) throw error;
  // Supabase meldet bei bereits registrierter Adresse aus Datenschutzgründen keinen Fehler
  return { needsConfirmation: !data.session };
}

export async function resendConfirmation(email: string) {
  const sb = await client();
  const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: siteUrl() } });
  if (error) throw error;
}

export async function signIn(email: string, password: string) {
  const sb = await client();
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export async function signInWithProvider(provider: 'google' | 'apple') {
  const sb = await client();
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: siteUrl() } });
  if (error) throw error;
}

export async function signOut() {
  const sb = await client();
  const { error } = await sb.auth.signOut({ scope: 'local' });
  if (error) throw error;
  applySession(null);
}

export async function requestPasswordReset(email: string) {
  const sb = await client();
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: siteUrl() });
  if (error) throw error;
}

export async function updatePassword(password: string) {
  const sb = await client();
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
  set({ recovery: false });
}

export async function updateEmail(email: string) {
  const sb = await client();
  const { error } = await sb.auth.updateUser({ email: email.trim() }, { emailRedirectTo: siteUrl() });
  if (error) throw error;
}

export async function updateDisplayName(name: string) {
  const sb = await client();
  const uid = state.user?.id;
  if (!uid) throw new Error('Nicht angemeldet');
  const display_name = name.trim().slice(0, 60);
  const { error } = await sb.from('profiles').update({ display_name }).eq('id', uid);
  if (error) throw error;
  set({ displayName: display_name });
}

export async function deleteAccount() {
  const sb = await client();
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  applySession(null);
}

export async function exportAccountData(): Promise<unknown> {
  const sb = await client();
  const { data, error } = await sb.rpc('export_my_data');
  if (error) throw error;
  return data;
}

export function clearRecovery() {
  set({ recovery: false });
}
