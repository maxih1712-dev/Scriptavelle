// Anmeldestatus und Konto-Aktionen.
//
// Ein Konto (public.accounts) ist von der Anmeldeidentität getrennt:
//  * Konten mit E-Mail melden sich per E-Mail über Supabase Auth an (inkl. 2FA).
//  * Konten ohne E-Mail (und auf Wunsch alle Konten per Benutzername): das Gerät
//    erhält eine anonyme Supabase-Sitzung, die nach serverseitiger Passwortprüfung
//    mit dem Konto verknüpft wird (RPC login_username / register_username).
// Die App arbeitet ausschließlich mit der Konto-ID (AuthState.user.id).

import { useSyncExternalStore } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { backendConfigured, siteUrl } from './config';
import { initialAuthHash, navigate, routes } from '../router';
import { getSupabase, setRememberMe } from './client';

export type AuthStatus = 'disabled' | 'loading' | 'signed-out' | 'signed-in' | 'mfa';
export type Role = 'owner' | 'admin' | 'support' | 'user';

export interface Account {
  /** Konto-ID: Besitzer aller Daten */
  id: string;
  username: string | null;
  email: string | null;
  emailConfirmed: boolean;
  hasEmail: boolean;
  /** 'email' = Supabase-Auth-Sitzung der E-Mail-Identität, 'device' = Gerätesitzung (Benutzername) */
  sessionKind: 'email' | 'device';
  role: Role;
  /** Verwaltungsrolle, nur wenn E-Mail-Sitzung + bestätigte Adresse + 2FA */
  staff: Role | null;
  aal: 'aal1' | 'aal2';
  hasRecoveryCode: boolean;
  createdAt: string;
  /** noch unbestätigte neue E-Mail-Adresse (Supabase Auth) */
  pendingEmail: string | null;
}

export interface AuthState {
  status: AuthStatus;
  user: Account | null;
  displayName: string;
  /** Rückkehr über „Passwort vergessen“-Link: neues Passwort setzen */
  recovery: boolean;
  isAdmin: boolean;
  /** Profilbild als lokale Bild-URL (oder leer) */
  avatarUrl: string;
  avatarPath: string | null;
  /** Gerade erzeugter Wiederherstellungscode – wird genau einmal angezeigt, nie gespeichert */
  recoveryCode: string | null;
  /** Hinweis nach erzwungener Abmeldung (Sperre, widerrufene Sitzung) */
  notice: string | null;
}

let state: AuthState = {
  status: backendConfigured ? 'loading' : 'disabled',
  user: null,
  displayName: '',
  recovery: false,
  isAdmin: false,
  avatarUrl: '',
  avatarPath: null,
  recoveryCode: null,
  notice: null,
};
const listeners = new Set<() => void>();
const userListeners = new Set<(user: Account | null) => void>();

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

/** Wird bei jedem Wechsel des angemeldeten Kontos aufgerufen (auch null). */
export function onUserChange(fn: (user: Account | null) => void) {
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

async function loadAvatar(acc: Account, path: string | null) {
  const cached = cachedAvatar(acc.id);
  if (!path) {
    cacheAvatar(acc.id, null, '');
    set({ avatarUrl: '' });
    return;
  }
  if (cached?.path === path) return set({ avatarUrl: cached.url });
  const sb = await getSupabase();
  if (!sb) return;
  const { data } = await sb.storage.from('avatars').download(path);
  if (data && state.user?.id === acc.id) {
    const url = await blobToDataUrl(data);
    cacheAvatar(acc.id, path, url);
    set({ avatarUrl: url });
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

// Letzter bekannter Kontostand je Auth-Identität: App startet auch offline angemeldet
const ACCOUNT_CACHE = 'scriptavelle.account.v2';
type CachedAccount = { authUser: string; account: Account; displayName: string; avatarPath: string | null };
function readAccountCache(authUser: string): CachedAccount | null {
  try {
    const c = JSON.parse(localStorage.getItem(ACCOUNT_CACHE) || 'null') as CachedAccount | null;
    return c && c.authUser === authUser && c.account?.id ? c : null;
  } catch {
    return null;
  }
}
function writeAccountCache(c: CachedAccount | null) {
  try {
    if (c) localStorage.setItem(ACCOUNT_CACHE, JSON.stringify(c));
    else localStorage.removeItem(ACCOUNT_CACHE);
  } catch {
    /* egal */
  }
}

interface MeResult {
  linked?: boolean;
  revoked?: boolean;
  banned?: boolean;
  banned_until?: string;
  ban_reason?: string;
  mfa_required?: boolean;
  id?: string;
  username?: string | null;
  display_name?: string;
  avatar_path?: string | null;
  role?: Role;
  email?: string | null;
  email_confirmed?: boolean;
  has_email?: boolean;
  session_kind?: 'email' | 'device';
  aal?: 'aal1' | 'aal2';
  staff?: Role | null;
  has_recovery_code?: boolean;
  created_at?: string;
}

const isNetworkError = (e: unknown) => /failed to fetch|network|load failed|fetch failed|timeout/i.test(String((e as Error)?.message ?? e));

function signedOut(notice: string | null = null) {
  set({ status: 'signed-out', user: null, displayName: '', isAdmin: false, avatarUrl: '', avatarPath: null, notice });
}

let resolveSeq = 0;
/** Ermittelt zur aktuellen Supabase-Sitzung das Konto (RPC me). */
async function resolveSession(session: Session | null) {
  const seq = ++resolveSeq;
  if (!session) {
    writeAccountCache(null);
    return signedOut(state.notice);
  }
  const sb = await getSupabase();
  if (!sb) return;
  let me: MeResult | null = null;
  try {
    const { data, error } = await sb.rpc('me');
    if (error) throw error;
    me = (data ?? null) as MeResult | null;
  } catch (e) {
    if (seq !== resolveSeq) return;
    const cached = readAccountCache(session.user.id);
    // offline: zuletzt bekannten Stand verwenden, Daten bleiben lokal nutzbar
    if (cached && isNetworkError(e)) {
      set({ status: 'signed-in', user: cached.account, displayName: cached.displayName, avatarPath: cached.avatarPath, avatarUrl: cachedAvatar(cached.account.id)?.url ?? '', isAdmin: false });
      return;
    }
    if (!cached) return signedOut();
    return;
  }
  if (seq !== resolveSeq) return;
  if (!me || !me.linked) {
    const wasSignedIn = !!readAccountCache(session.user.id) || state.status === 'signed-in';
    writeAccountCache(null);
    // nicht verknüpft: anonyme Gerätesitzung bleibt für einen Anmeldeversuch bestehen;
    // widerrufene oder fremde Sitzungen werden lokal beendet
    if (me?.revoked || !session.user.is_anonymous) {
      await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
      return signedOut(me?.revoked && wasSignedIn ? 'Diese Sitzung wurde beendet. Bitte melde dich erneut an.' : null);
    }
    return signedOut(state.notice);
  }
  if (me.banned) {
    writeAccountCache(null);
    await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
    const until = me.banned_until ? new Date(me.banned_until).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    return signedOut(`Dieses Konto ist gesperrt${until ? ` bis ${until}` : ''}.${me.ban_reason ? ` Grund: ${me.ban_reason}` : ''}`);
  }
  if (me.mfa_required) {
    set({ status: 'mfa', user: null, displayName: '', isAdmin: false });
    return;
  }
  const account: Account = {
    id: String(me.id),
    username: me.username ?? null,
    email: me.email ?? null,
    emailConfirmed: me.email_confirmed === true,
    hasEmail: me.has_email === true,
    sessionKind: me.session_kind === 'email' ? 'email' : 'device',
    role: (me.role ?? 'user') as Role,
    staff: (me.staff ?? null) as Role | null,
    aal: me.aal === 'aal2' ? 'aal2' : 'aal1',
    hasRecoveryCode: me.has_recovery_code === true,
    createdAt: String(me.created_at ?? ''),
    pendingEmail: (session.user.new_email as string | undefined) ?? null,
  };
  const displayName = String(me.display_name ?? '');
  const avatarPath = me.avatar_path ?? null;
  writeAccountCache({ authUser: session.user.id, account, displayName, avatarPath });
  const same = state.user?.id === account.id;
  set({
    status: 'signed-in',
    user: account,
    displayName,
    avatarPath,
    isAdmin: account.staff === 'owner' || account.staff === 'admin',
    avatarUrl: same ? state.avatarUrl : (cachedAvatar(account.id)?.url ?? ''),
    notice: null,
  });
  loadAvatar(account, avatarPath).catch(() => undefined);
}

/** Konto neu laden (z. B. nach Anmeldung oder Profiländerung). */
export async function refreshAccount() {
  const sb = await getSupabase();
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  await resolveSession(data.session);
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
      if (event === 'INITIAL_SESSION') return;
      // Supabase erlaubt in diesem Callback keine weiteren Auth-Aufrufe → entkoppeln
      setTimeout(() => void resolveSession(session), 0);
    });
    const { data } = await sb.auth.getSession();
    if (data.session && recoveryPending()) set({ recovery: true });
    else if (!data.session) markRecovery(false);
    await resolveSession(data.session);
    // Rückkehr aus einem E-Mail-Link: Supabase entfernt die Tokens sofort aus der
    // Adresse, deshalb hier (nicht erst in der Callback-Seite) weiterleiten.
    if (initialAuthHash) {
      const p = new URLSearchParams(initialAuthHash);
      if (!p.get('error') && !p.get('error_description')) {
        if (p.get('type') === 'recovery') {
          markRecovery(true);
          set({ recovery: true });
          navigate(routes.account('profil'), true);
        } else if (getAuth().status === 'signed-in') navigate(routes.dashboard(), true);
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

/** Anonyme Gerätesitzung sicherstellen (Voraussetzung für Benutzername-Anmeldung). */
/** Sorgt für eine freie anonyme Gerätesitzung; true = neu angelegt. */
async function deviceSession(sb: SupabaseClient, captchaToken?: string): Promise<boolean> {
  const { data } = await sb.auth.getSession();
  if (data.session?.user.is_anonymous && state.status !== 'signed-in') return false;
  if (data.session) await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  const { error } = await sb.auth.signInAnonymously({ options: captchaToken ? { captchaToken } : undefined });
  if (error) throw error;
  return true;
}

/** RPC über die Gerätesitzung; eine abgelaufene/widerrufene Sitzung wird einmal erneuert. */
async function deviceRpc<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown>, captchaToken?: string): Promise<T> {
  const fresh = await deviceSession(sb, captchaToken);
  let r = await sb.rpc(fn, args);
  if (r.error && !fresh && r.error.code === '42501' && /Gerätesitzung/.test(r.error.message)) {
    await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
    await deviceSession(sb, captchaToken);
    r = await sb.rpc(fn, args);
  }
  if (r.error) throw r.error;
  return r.data as T;
}

export const USERNAME_RULES = '3–24 Zeichen: a–z, 0–9, Punkt, Unterstrich, Bindestrich';

/** Gleiche Regeln wie in der Datenbank (private.username_problem) – nur zur Vorabprüfung. */
export function usernameProblem(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  if (u.length < 3) return 'Mindestens 3 Zeichen.';
  if (u.length > 24) return 'Höchstens 24 Zeichen.';
  if (!/^[a-z0-9._-]+$/.test(u)) return 'Nur a–z, 0–9 sowie . _ - (keine Umlaute oder Leerzeichen).';
  if (!/^[a-z0-9]/.test(u) || !/[a-z0-9]$/.test(u)) return 'Am Anfang und Ende muss ein Buchstabe oder eine Ziffer stehen.';
  if (/[._-]{2}/.test(u)) return 'Keine zwei Sonderzeichen hintereinander.';
  return null;
}

export async function usernameAvailable(name: string): Promise<{ available: boolean; problem?: string }> {
  const sb = await client();
  const { data, error } = await sb.rpc('username_available', { p_username: name });
  if (error) throw error;
  return data as { available: boolean; problem?: string };
}

export interface RegisterInput {
  username: string;
  password: string;
  email?: string;
  displayName?: string;
  captchaToken?: string;
  rememberMe?: boolean;
}

/** Registrieren: ohne E-Mail sofort angemeldet (mit Wiederherstellungscode), mit E-Mail nach Bestätigung. */
export async function register(input: RegisterInput): Promise<{ needsConfirmation: boolean; recoveryCode?: string }> {
  const sb = await client();
  setRememberMe(input.rememberMe ?? true);
  const username = input.username.trim().toLowerCase();
  const displayName = (input.displayName ?? '').trim().slice(0, 60);
  const email = (input.email ?? '').trim();
  if (email) {
    const { data, error } = await sb.auth.signUp({
      email,
      password: input.password,
      options: { emailRedirectTo: siteUrl(), data: { username, display_name: displayName }, captchaToken: input.captchaToken },
    });
    if (error) throw error;
    return { needsConfirmation: !data.session };
  }
  const data = await deviceRpc(sb, 'register_username', { p_username: username, p_password: input.password, p_display_name: displayName }, input.captchaToken);
  const code = String((data as { recovery_code?: string })?.recovery_code ?? '');
  set({ recoveryCode: code || null });
  await refreshAccount();
  return { needsConfirmation: false, recoveryCode: code };
}

export async function resendConfirmation(email: string) {
  const sb = await client();
  const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: siteUrl() } });
  if (error) throw error;
}

export type SignInResult = 'ok' | 'mfa';

/** Anmelden mit Benutzername oder E-Mail-Adresse. */
export async function signIn(identifier: string, password: string, rememberMe = true, captchaToken?: string): Promise<SignInResult> {
  const sb = await client();
  setRememberMe(rememberMe);
  const id = identifier.trim();
  if (id.includes('@')) {
    if (state.status !== 'signed-in') await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
    const { error } = await sb.auth.signInWithPassword({ email: id, password, options: captchaToken ? { captchaToken } : undefined });
    if (error) throw error;
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    await refreshAccount();
    return aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2' ? 'mfa' : 'ok';
  }
  const r = (await deviceRpc(sb, 'login_username', { p_username: id, p_password: password }, captchaToken)) as { status: string; until?: string; reason?: string };
  if (r.status === 'invalid') throw new Error('Benutzername oder Passwort stimmt nicht.');
  if (r.status === 'email_unconfirmed') throw new Error('Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Bestätigungsmail.');
  if (r.status === 'banned') {
    const until = r.until ? new Date(r.until).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    throw new Error(`Dieses Konto ist gesperrt${until ? ` bis ${until}` : ''}.${r.reason ? ` Grund: ${r.reason}` : ''}`);
  }
  await refreshAccount();
  return 'ok';
}

export async function signInWithProvider(provider: 'google' | 'apple') {
  const sb = await client();
  const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: siteUrl() } });
  if (error) throw error;
}

export async function signOut() {
  const sb = await client();
  // Gerätesitzungen werden serverseitig gelöscht, E-Mail-Sitzungen über Supabase Auth beendet
  if (state.user?.sessionKind === 'device') await sb.rpc('logout_device').then(undefined, () => undefined);
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  writeAccountCache(null);
  signedOut();
}

export async function requestPasswordReset(email: string, captchaToken?: string) {
  const sb = await client();
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: siteUrl(), captchaToken });
  if (error) throw error;
}

/** Passwort mit Benutzername + Wiederherstellungscode zurücksetzen. Liefert den neuen Code. */
export async function recoverWithCode(username: string, code: string, newPassword: string, captchaToken?: string): Promise<string> {
  const sb = await client();
  const r = (await deviceRpc(sb, 'recover_with_code', { p_username: username.trim(), p_code: code, p_new_password: newPassword }, captchaToken)) as { status: string; recovery_code?: string; until?: string };
  if (r.status === 'invalid') throw new Error('Benutzername oder Wiederherstellungscode stimmt nicht.');
  if (r.status === 'banned') throw new Error('Dieses Konto ist gesperrt.');
  set({ recoveryCode: r.recovery_code ?? null });
  await refreshAccount();
  return r.recovery_code ?? '';
}

/** Neues Passwort nach dem E-Mail-Link (Supabase-Wiederherstellungssitzung). */
export async function updatePassword(password: string) {
  const sb = await client();
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
  markRecovery(false);
  set({ recovery: false });
}

/** Passwort ändern (prüft das aktuelle Passwort serverseitig, beendet andere Sitzungen). */
export async function changePassword(current: string, next: string) {
  const sb = await client();
  const { data, error } = await sb.rpc('change_password', { p_current: current, p_new: next });
  if (error) throw error;
  if ((data as { status: string }).status !== 'ok') throw new Error('Das aktuelle Passwort stimmt nicht.');
}

export async function regenerateRecoveryCode(password: string): Promise<string> {
  const sb = await client();
  const { data, error } = await sb.rpc('regenerate_recovery_code', { p_password: password });
  if (error) throw error;
  const r = data as { status: string; recovery_code?: string };
  if (r.status !== 'ok' || !r.recovery_code) throw new Error('Das Passwort stimmt nicht.');
  set({ recoveryCode: r.recovery_code });
  await refreshAccount();
  return r.recovery_code;
}

export function dismissRecoveryCode() {
  set({ recoveryCode: null });
}
export function dismissNotice() {
  set({ notice: null });
}

/** E-Mail-Adresse ändern (nur in der E-Mail-Sitzung) bzw. erstmals hinzufügen (Konto ohne E-Mail). */
export async function updateEmail(email: string, password?: string) {
  const sb = await client();
  const acc = state.user;
  if (!acc) throw new Error('Nicht angemeldet');
  if (acc.hasEmail && acc.sessionKind !== 'email') throw new Error('Um die E-Mail-Adresse zu ändern, melde dich bitte mit deiner bisherigen E-Mail-Adresse an.');
  if (!acc.hasEmail) {
    const { data, error } = await sb.rpc('begin_add_email', { p_password: password ?? '' });
    if (error) throw error;
    if ((data as { status: string }).status !== 'ok') throw new Error('Das Passwort stimmt nicht.');
  }
  const { error } = await sb.auth.updateUser({ email: email.trim() }, { emailRedirectTo: siteUrl() });
  if (error) throw error;
  await refreshAccount();
}

export async function setUsername(name: string) {
  const sb = await client();
  const { error } = await sb.rpc('set_username', { p_username: name });
  if (error) throw error;
  await refreshAccount();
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

// ------------------------------------------------------------ Sitzungen
export interface SessionInfo {
  id: string;
  kind: 'email' | 'device';
  label: string | null;
  created_at: string;
  last_seen_at: string;
  current: boolean;
}
export async function listSessions(): Promise<SessionInfo[]> {
  const sb = await client();
  const { data, error } = await sb.rpc('list_my_sessions');
  if (error) throw error;
  return (data ?? []) as SessionInfo[];
}
export async function revokeSession(id: string) {
  const sb = await client();
  const { error } = await sb.rpc('revoke_my_session', { p_id: id });
  if (error) throw error;
}
export async function revokeOtherSessions(): Promise<number> {
  const sb = await client();
  const { data, error } = await sb.rpc('revoke_other_sessions');
  if (error) throw error;
  return Number(data ?? 0);
}

// ------------------------------------------------------------ Zwei-Faktor (TOTP)
export async function mfaFactors() {
  const sb = await client();
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp;
}
export async function mfaEnroll() {
  const sb = await client();
  // nicht bestätigte Reste früherer Versuche entfernen
  const { data: list } = await sb.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id }).catch(() => undefined);
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Scriptavelle ${new Date().toLocaleDateString('de-DE')}`, issuer: 'Scriptavelle' });
  if (error) throw error;
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
}
/** Code prüfen: bestätigt einen neuen Faktor bzw. hebt die Sitzung auf aal2. */
export async function mfaVerify(code: string, factorId?: string) {
  const sb = await client();
  let id = factorId;
  if (!id) {
    const { data } = await sb.auth.mfa.listFactors();
    id = data?.totp[0]?.id;
  }
  if (!id) throw new Error('Kein zweiter Faktor eingerichtet.');
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code: code.replace(/\s/g, '') });
  if (error) throw error;
  await refreshAccount();
}
export async function mfaUnenroll(factorId: string) {
  const sb = await client();
  const { error } = await sb.auth.mfa.unenroll({ factorId });
  if (error) throw error;
  await refreshAccount();
}

// ------------------------------------------------------------ Support-Freigaben
export interface SupportShare {
  id: string;
  document_id: string;
  note: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}
export async function shareWithSupport(documentId: string, hours: number, note: string) {
  const sb = await client();
  const { data, error } = await sb.rpc('share_with_support', { p_document: documentId, p_hours: hours, p_note: note });
  if (error) throw error;
  return String(data);
}
export async function mySupportShares(): Promise<SupportShare[]> {
  const sb = await client();
  const { data, error } = await sb.from('support_shares').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SupportShare[];
}
export async function revokeSupportShare(id: string) {
  const sb = await client();
  const { error } = await sb.rpc('revoke_support_share', { p_id: id });
  if (error) throw error;
}
export async function myAccessLog(): Promise<{ at: string; action: string; by_role: string }[]> {
  const sb = await client();
  const { data, error } = await sb.rpc('my_access_log', { p_limit: 50 });
  if (error) throw error;
  return data ?? [];
}

export async function deleteAccount() {
  const sb = await client();
  // Dateien im Speicher zuerst entfernen (Supabase löscht sie nicht über die Datenbank)
  if (state.avatarPath) await sb.storage.from('avatars').remove([state.avatarPath]).catch(() => undefined);
  cacheAvatar('', null, '');
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  writeAccountCache(null);
  signedOut();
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
