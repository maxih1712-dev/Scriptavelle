// Anmeldestatus und Konto-Aktionen (Supabase Auth).

import { useSyncExternalStore } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { backendConfigured, siteUrl } from './config';
import { initialAuthHash, navigate, routes } from '../router';
import { getSupabase, setRememberMe } from './client';

export type AuthStatus = 'disabled' | 'loading' | 'signed-out' | 'signed-in';

export interface AuthState {
  status: AuthStatus;
  user: User | null;
  displayName: string;
  /** Rückkehr über „Passwort vergessen“-Link: neues Passwort setzen */
  recovery: boolean;
  isAdmin: boolean;
  /** Profilbild als lokale Bild-URL (oder leer) */
  avatarUrl: string;
  avatarPath: string | null;
}

let state: AuthState = { status: backendConfigured ? 'loading' : 'disabled', user: null, displayName: '', recovery: false, isAdmin: false, avatarUrl: '', avatarPath: null };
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

const AVATAR_CACHE = 'scriptavelle.avatar.v1';

function cachedAvatar(uid: string): { path: string; url: string } | null {
  try {
    const c = JSON.parse(localStorage.getItem(AVATAR_CACHE) || 'null');
    return c && c.uid === uid && typeof c.url === 'string' ? c : null;
  } catch {
    return null;
  }
}
function cacheAvatar(uid: string, path: string | null, url: string) {
  try {
    if (!path) localStorage.removeItem(AVATAR_CACHE);
    else localStorage.setItem(AVATAR_CACHE, JSON.stringify({ uid, path, url }));
  } catch {
    /* Speicher voll – egal */
  }
}
const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

async function loadProfile(user: User) {
  const sb = await getSupabase();
  if (!sb) return;
  const [{ data: profile }, { data: admin }] = await Promise.all([
    sb.from('profiles').select('display_name, avatar_path').eq('id', user.id).maybeSingle(),
    sb.rpc('is_admin'),
  ]);
  if (state.user?.id !== user.id) return;
  const path = (profile?.avatar_path as string | null) ?? null;
  set({ displayName: profile?.display_name ?? '', isAdmin: admin === true, avatarPath: path });
  const cached = cachedAvatar(user.id);
  if (!path) {
    cacheAvatar(user.id, null, '');
    set({ avatarUrl: '' });
  } else if (cached?.path === path) {
    set({ avatarUrl: cached.url });
  } else {
    const { data } = await sb.storage.from('avatars').download(path);
    if (data && state.user?.id === user.id) {
      const url = await blobToDataUrl(data);
      cacheAvatar(user.id, path, url);
      set({ avatarUrl: url });
    }
  }
}

/** Bild auf 256 × 256 zuschneiden und verkleinern (WebP, sonst JPEG). */
async function squareImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  bmp.close?.();
  const as = (type: string) => new Promise<Blob | null>((r) => c.toBlob(r, type, 0.86));
  const webp = await as('image/webp');
  if (webp && webp.type === 'image/webp') return webp;
  const jpg = await as('image/jpeg');
  if (!jpg) throw new Error('Das Bild konnte nicht verarbeitet werden.');
  return jpg;
}

export async function uploadAvatar(file: Blob) {
  const sb = await client();
  const uid = state.user?.id;
  if (!uid) throw new Error('Nicht angemeldet');
  if (!/^image\//.test(file.type)) throw new Error('Bitte wähle ein Bild (JPG, PNG, HEIC oder WebP).');
  const img = await squareImage(file);
  const ext = img.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${uid}/avatar-${Date.now().toString(36)}.${ext}`;
  const { error } = await sb.storage.from('avatars').upload(path, await img.arrayBuffer(), { contentType: img.type, upsert: true });
  if (error) throw error;
  const { error: e2 } = await sb.from('profiles').update({ avatar_path: path }).eq('id', uid);
  if (e2) throw e2;
  const old = state.avatarPath;
  if (old && old !== path) await sb.storage.from('avatars').remove([old]).catch(() => undefined);
  const url = await blobToDataUrl(img);
  cacheAvatar(uid, path, url);
  set({ avatarPath: path, avatarUrl: url });
}

export async function removeAvatar() {
  const sb = await client();
  const uid = state.user?.id;
  if (!uid) return;
  const old = state.avatarPath;
  const { error } = await sb.from('profiles').update({ avatar_path: null }).eq('id', uid);
  if (error) throw error;
  if (old) await sb.storage.from('avatars').remove([old]).catch(() => undefined);
  cacheAvatar(uid, null, '');
  set({ avatarPath: null, avatarUrl: '' });
}

function applySession(session: Session | null) {
  const user = session?.user ?? null;
  if (user) {
    const same = state.user?.id === user.id;
    set({
      status: 'signed-in',
      user,
      displayName: same ? state.displayName : String(user.user_metadata?.display_name ?? ''),
      avatarUrl: same ? state.avatarUrl : (cachedAvatar(user.id)?.url ?? ''),
    });
    loadProfile(user).catch(() => undefined);
  } else set({ status: 'signed-out', user: null, displayName: '', isAdmin: false, avatarUrl: '', avatarPath: null });
}

// „Passwort zurücksetzen“ muss ein Neuladen überstehen (z. B. App-Update direkt nach dem Link)
const RECOVERY_FLAG = 'scriptavelle.recovery';
function markRecovery(on: boolean) {
  try {
    if (on) sessionStorage.setItem(RECOVERY_FLAG, '1');
    else sessionStorage.removeItem(RECOVERY_FLAG);
  } catch {
    /* privater Modus */
  }
}
const recoveryPending = () => {
  try {
    return sessionStorage.getItem(RECOVERY_FLAG) === '1';
  } catch {
    return false;
  }
};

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
      if (event === 'PASSWORD_RECOVERY') {
        markRecovery(true);
        set({ recovery: true });
      }
      // Supabase erlaubt in diesem Callback keine weiteren Auth-Aufrufe → entkoppeln
      setTimeout(() => applySession(session), 0);
    });
    const { data } = await sb.auth.getSession();
    if (data.session && recoveryPending()) set({ recovery: true });
    else if (!data.session) markRecovery(false);
    applySession(data.session);
    // Rückkehr aus einem E-Mail-Link: Supabase entfernt die Tokens sofort aus der
    // Adresse, deshalb hier (nicht erst in der Callback-Seite) weiterleiten.
    if (initialAuthHash) {
      const p = new URLSearchParams(initialAuthHash);
      if (!p.get('error') && !p.get('error_description')) {
        if (p.get('type') === 'recovery') {
          markRecovery(true);
          set({ recovery: true });
          navigate(routes.account('profil'), true);
        } else if (data.session) navigate(routes.dashboard(), true);
      }
    }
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

export async function signIn(email: string, password: string, rememberMe = true) {
  const sb = await client();
  setRememberMe(rememberMe);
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
  markRecovery(false);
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
  // Dateien im Speicher zuerst entfernen (Supabase löscht sie nicht über die Datenbank)
  if (state.avatarPath) await sb.storage.from('avatars').remove([state.avatarPath]).catch(() => undefined);
  cacheAvatar('', null, '');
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
  markRecovery(false);
  set({ recovery: false });
}
