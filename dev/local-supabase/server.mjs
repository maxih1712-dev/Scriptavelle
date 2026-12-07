// Lokaler Supabase-Ersatz NUR für Entwicklung und automatische Tests.
//
// Bildet die Teile von Supabase nach, die Scriptavelle verwendet – mit denselben
// HTTP-Schnittstellen, die auch supabase-js anspricht:
//   /auth/v1      Registrierung, Bestätigungsmail, Anmeldung, Token-Erneuerung,
//                 Passwort vergessen/ändern, E-Mail ändern, Abmelden,
//                 anonyme Gerätesitzungen, Zwei-Faktor (TOTP)
//   /rest/v1      Tabellen und RPCs (Teilmenge von PostgREST)
//   /storage/v1   Hochladen, Herunterladen, Löschen (Profilbilder)
//   /__dev/mail   Postfach: hier landen alle „gesendeten“ E-Mails
//
// Jede Datenbankabfrage läuft in einer Transaktion als Rolle `anon` bzw.
// `authenticated` mit gesetzten JWT-Angaben. Row Level Security, Trigger und
// Funktionen greifen also exakt wie im echten Supabase-Projekt.
//
// Niemals öffentlich betreiben: Geheimnisse sind fest eingebaut.

import http from 'node:http';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';

const reqStore = new AsyncLocalStorage();

pg.types.setTypeParser(1184, (v) => new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString());
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(701, (v) => Number(v));

const PORT = Number(process.env.EMU_PORT ?? 54321);
const PUBLIC_URL = process.env.EMU_URL ?? `http://localhost:${PORT}`;
const SECRET = 'scriptavelle-local-dev-secret-not-for-production-use';
const pool = new pg.Pool({ database: process.env.EMU_DB ?? 'scriptavelle_dev', max: 10 });

// ----------------------------------------------------------------- JWT (HS256)
const b64u = (b) => Buffer.from(b).toString('base64url');
function sign(payload) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}
function verify(token) {
  const [h, b, s] = String(token).split('.');
  if (!h || !b || !s) return null;
  const want = crypto.createHmac('sha256', SECRET).update(`${h}.${b}`).digest('base64url');
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const p = JSON.parse(Buffer.from(b, 'base64url').toString());
  if (p.exp && p.exp * 1000 < Date.now()) return { expired: true };
  return p;
}
export const ANON_KEY = sign({ iss: 'supabase-local', role: 'anon', iat: 1765000000, exp: 2081000000 });

// ----------------------------------------------------------------- Hilfen
const mails = [];
const refreshTokens = new Map(); // token -> { uid, session_id }
const files = new Map(); // bucket/name -> { type, data }

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 12 * 1024 * 1024) reject(new Error('zu groß'));
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
const readJson = async (req) => {
  const raw = (await readBody(req)).toString();
  return raw ? JSON.parse(raw) : {};
};
// bcrypt wie bei Supabase Auth (pgcrypto in der Datenbank)
const hashPw = async (pw) => (await pool.query('select private.hash_secret($1) as h', [pw])).rows[0].h;
const checkPw = async (pw, stored) => !!stored && (await pool.query('select private.check_secret($1, $2) as ok', [pw, stored])).rows[0].ok;

// TOTP (RFC 6238, SHA-1, 6 Stellen, 30 s)
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32encode = (buf) => {
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
};
const b32decode = (str) => {
  let bits = '';
  for (const ch of str.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
};
export function totp(secret, t = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
const challenges = new Map(); // challenge id -> { factor, expires }
const token = () => crypto.randomBytes(24).toString('hex');
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error(`Ungültiger Bezeichner: ${s}`), { status: 400, code: 'PGRST100' });
  return `"${s}"`;
};
const gerr = (res, status, error_code, msg) => json(res, status, { code: status, error_code, msg });

async function asRole(claims, fn) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${claims?.role === 'authenticated' ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? { role: 'anon' })]);
    // wie PostgREST: Anfragekopfzeilen als JSON (für Ratenbegrenzung und Gerätebezeichnung)
    await c.query(`select set_config('request.headers', $1, true)`, [JSON.stringify(reqStore.getStore()?.headers ?? {})]);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

function claimsOf(req) {
  const auth = req.headers.authorization ?? '';
  const t = auth.startsWith('Bearer ') ? auth.slice(7) : String(req.headers.apikey ?? '');
  if (!t) return { role: 'anon' };
  const p = verify(t);
  if (!p) throw Object.assign(new Error('JWT ungültig'), { status: 401, code: 'PGRST301' });
  if (p.expired) throw Object.assign(new Error('JWT expired'), { status: 401, code: 'PGRST301' });
  return p;
}

function pgError(res, e) {
  const code = e.code ?? '';
  const status =
    e.status ??
    (code === '42501' ? 403 : code === '23505' || code === '23503' ? 409 : code === 'PGRST116' ? 406 : code.startsWith('42') ? 400 : 400);
  json(res, status, { code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null });
}

// ----------------------------------------------------------------- Auth
async function userRow(where, params) {
  const { rows } = await pool.query(`select * from auth.users where ${where} limit 1`, params);
  return rows[0];
}
function userJson(u, factors = []) {
  const meta = u.raw_user_meta_data ?? {};
  const anon = !!u.is_anonymous;
  return {
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    email_confirmed_at: u.email_confirmed_at,
    confirmed_at: u.email_confirmed_at,
    confirmation_sent_at: u.confirmation_sent_at ?? null,
    new_email: u.email_change || undefined,
    phone: '',
    last_sign_in_at: u.last_sign_in_at,
    app_metadata: anon ? { provider: 'anonymous', providers: ['anonymous'] } : { provider: 'email', providers: ['email'] },
    user_metadata: meta,
    identities: anon ? [] : [{ id: u.id, user_id: u.id, provider: 'email', identity_data: { email: u.email, sub: u.id }, identity_id: u.id }],
    factors: factors.map((f) => ({ id: f.id, friendly_name: f.friendly_name ?? undefined, factor_type: f.factor_type, status: f.status, created_at: f.created_at, updated_at: f.updated_at })),
    created_at: u.created_at,
    updated_at: u.updated_at ?? u.created_at,
    is_anonymous: anon,
  };
}
const factorsOf = async (uid) => (await pool.query('select * from auth.mfa_factors where user_id = $1 order by created_at', [uid])).rows;
const fullUser = async (u) => userJson(u, await factorsOf(u.id));
// Sitzung ausstellen (neu oder bestehende session_id erneuern, wie GoTrue)
async function session(u, existing = null, aal = null) {
  if (!existing) await pool.query('update auth.users set last_sign_in_at = now() where id = $1', [u.id]);
  const fresh = await userRow('id = $1', [u.id]);
  const now = Math.floor(Date.now() / 1000);
  const expires_in = Number(process.env.EMU_TOKEN_TTL ?? 3600);
  const session_id = existing ?? crypto.randomUUID();
  const ua = String(reqStore.getStore()?.headers?.['user-agent'] ?? '').slice(0, 200);
  if (!existing) await pool.query('insert into auth.sessions (id, user_id, aal, user_agent) values ($1, $2, $3, $4)', [session_id, u.id, aal ?? 'aal1', ua]);
  else if (aal) await pool.query('update auth.sessions set aal = $2, updated_at = now() where id = $1', [session_id, aal]);
  else await pool.query('update auth.sessions set updated_at = now() where id = $1', [session_id]);
  const cur = (await pool.query('select aal from auth.sessions where id = $1', [session_id])).rows[0]?.aal ?? 'aal1';
  const anon = !!fresh.is_anonymous;
  const access_token = sign({
    aud: 'authenticated',
    iss: `${PUBLIC_URL}/auth/v1`,
    sub: u.id,
    email: fresh.email ?? '',
    phone: '',
    role: 'authenticated',
    session_id,
    iat: now,
    exp: now + expires_in,
    app_metadata: anon ? { provider: 'anonymous', providers: ['anonymous'] } : { provider: 'email', providers: ['email'] },
    user_metadata: fresh.raw_user_meta_data ?? {},
    aal: cur,
    amr: cur === 'aal2' ? [{ method: 'totp', timestamp: now }, { method: 'password', timestamp: now }] : [{ method: anon ? 'anonymous' : 'password', timestamp: now }],
    is_anonymous: anon,
  });
  const refresh_token = token();
  refreshTokens.set(refresh_token, { uid: u.id, session_id });
  return { access_token, token_type: 'bearer', expires_in, expires_at: now + expires_in, refresh_token, user: await fullUser(fresh) };
}
function sendMail(to, subject, link, kind) {
  mails.push({ to, subject, link, kind, at: new Date().toISOString() });
  console.log(`[mail] an ${to}: ${subject}\n       ${link}`);
}
const verifyLink = (tok, type, redirect) => `${PUBLIC_URL}/auth/v1/verify?token=${tok}&type=${type}&redirect_to=${encodeURIComponent(redirect ?? '')}`;
const validEmail = (e) => typeof e === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length < 255;

async function authRoute(req, res, url) {
  const path = url.pathname.replace(/^\/auth\/v1/, '');
  const redirect = url.searchParams.get('redirect_to') ?? '';
  if (path === '/settings' && req.method === 'GET')
    return json(res, 200, { external: { email: true, google: false, apple: false }, disable_signup: false, mailer_autoconfirm: false });
  if (path === '/health') return json(res, 200, { name: 'GoTrue (lokal)' });

  if (path === '/signup' && req.method === 'POST') {
    const b = await readJson(req);
    if (!b.email && !b.phone && !b.password) {
      // anonyme Anmeldung (supabase.auth.signInAnonymously)
      if (process.env.EMU_NO_ANON === '1') return gerr(res, 422, 'anonymous_provider_disabled', 'Anonymous sign-ins are disabled');
      const id = crypto.randomUUID();
      await pool.query(
        `insert into auth.users (id, is_anonymous, raw_user_meta_data, created_at, updated_at) values ($1, true, $2, now(), now())`,
        [id, JSON.stringify(b.data ?? {})],
      );
      return json(res, 200, await session(await userRow('id = $1', [id])));
    }
    const email = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(email)) return gerr(res, 400, 'validation_failed', 'Unable to validate email address: invalid format');
    if (typeof b.password !== 'string' || b.password.length < 8) return gerr(res, 422, 'weak_password', 'Password should be at least 8 characters.');
    const existing = await userRow('lower(email) = $1', [email]);
    if (existing) {
      if (!existing.email_confirmed_at) {
        const tok = token();
        await pool.query('update auth.users set confirmation_token = $2, confirmation_sent_at = now() where id = $1', [existing.id, tok]);
        sendMail(email, 'Bestätige deine Registrierung', verifyLink(tok, 'signup', redirect), 'signup');
      }
      // wie Supabase: keine Auskunft, ob die Adresse schon registriert ist
      return json(res, 200, { ...userJson(existing), identities: [] });
    }
    const id = crypto.randomUUID();
    const tok = token();
    await pool.query(
      `insert into auth.users (id, email, encrypted_password, raw_user_meta_data, confirmation_token, confirmation_sent_at, created_at, updated_at)
       values ($1, $2, $3, $4, $5, now(), now(), now())`,
      [id, email, await hashPw(b.password), JSON.stringify(b.data ?? {}), tok],
    ).catch((e) => {
      throw Object.assign(new Error('Database error saving new user'), { status: 500, gotrue: true, detail: e.message });
    });
    sendMail(email, 'Bestätige deine Registrierung', verifyLink(tok, 'signup', redirect), 'signup');
    return json(res, 200, userJson(await userRow('id = $1', [id])));
  }

  if (path === '/resend' && req.method === 'POST') {
    const b = await readJson(req);
    const u = await userRow('lower(email) = $1', [String(b.email ?? '').trim().toLowerCase()]);
    if (u && !u.email_confirmed_at) {
      const tok = token();
      await pool.query('update auth.users set confirmation_token = $2, confirmation_sent_at = now() where id = $1', [u.id, tok]);
      sendMail(u.email, 'Bestätige deine Registrierung', verifyLink(tok, 'signup', redirect || b.options?.email_redirect_to), 'signup');
    }
    return json(res, 200, {});
  }

  if (path === '/verify' && req.method === 'GET') {
    const tok = url.searchParams.get('token') ?? '';
    const type = url.searchParams.get('type') ?? '';
    const col = type === 'recovery' ? 'recovery_token' : type === 'email_change' ? 'email_change_token' : 'confirmation_token';
    const u = tok ? await userRow(`${col} = $1`, [tok]) : null;
    const back = redirect || 'http://localhost:4310/';
    if (!u) {
      res.writeHead(303, { location: `${back}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired` });
      return res.end();
    }
    if (type === 'email_change')
      await pool.query(
        `update auth.users set email = email_change, email_change = null, email_change_token = null, email_confirmed_at = coalesce(email_confirmed_at, now()),
                is_anonymous = false, updated_at = now() where id = $1`,
        [u.id],
      );
    else if (type === 'recovery') await pool.query('update auth.users set recovery_token = null, email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [u.id]);
    else await pool.query('update auth.users set confirmation_token = null, email_confirmed_at = now(), updated_at = now() where id = $1', [u.id]);
    const s = await session(await userRow('id = $1', [u.id]));
    const hash = new URLSearchParams({
      access_token: s.access_token,
      expires_at: String(s.expires_at),
      expires_in: String(s.expires_in),
      refresh_token: s.refresh_token,
      token_type: 'bearer',
      type: type === 'email_change' ? 'email_change' : type,
    });
    res.writeHead(303, { location: `${back}#${hash}` });
    return res.end();
  }

  if (path === '/token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type');
    const b = await readJson(req);
    if (grant === 'password') {
      const u = await userRow('lower(email) = $1', [String(b.email ?? '').trim().toLowerCase()]);
      if (!u || !(await checkPw(String(b.password ?? ''), u.encrypted_password))) return gerr(res, 400, 'invalid_credentials', 'Invalid login credentials');
      if (!u.email_confirmed_at) return gerr(res, 400, 'email_not_confirmed', 'Email not confirmed');
      return json(res, 200, await session(u));
    }
    if (grant === 'refresh_token') {
      const t = refreshTokens.get(String(b.refresh_token ?? ''));
      if (!t) return gerr(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
      refreshTokens.delete(String(b.refresh_token));
      const alive = (await pool.query('select 1 from auth.sessions where id = $1', [t.session_id])).rowCount;
      if (!alive) return gerr(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
      const u = await userRow('id = $1', [t.uid]);
      if (!u) return gerr(res, 400, 'user_not_found', 'User not found');
      return json(res, 200, await session(u, t.session_id));
    }
    return gerr(res, 400, 'unsupported_grant_type', 'Unsupported grant type');
  }

  if (path === '/recover' && req.method === 'POST') {
    const b = await readJson(req);
    const u = await userRow('lower(email) = $1', [String(b.email ?? '').trim().toLowerCase()]);
    if (u) {
      const tok = token();
      await pool.query('update auth.users set recovery_token = $2 where id = $1', [u.id, tok]);
      sendMail(u.email, 'Passwort zurücksetzen', verifyLink(tok, 'recovery', redirect), 'recovery');
    }
    return json(res, 200, {});
  }

  if (path === '/authorize') return gerr(res, 400, 'validation_failed', 'Unsupported provider: provider is not enabled');

  // ab hier: angemeldet
  let claims;
  try {
    claims = claimsOf(req);
  } catch {
    return gerr(res, 401, 'bad_jwt', 'invalid JWT');
  }
  if (claims.role !== 'authenticated') return gerr(res, 401, 'no_authorization', 'This endpoint requires a valid Bearer token');
  const u = await userRow('id = $1', [claims.sub]);
  if (!u) return gerr(res, 403, 'user_not_found', 'User from sub claim in JWT does not exist');
  if (!(await pool.query('select 1 from auth.sessions where id = $1', [claims.session_id])).rowCount)
    return gerr(res, 403, 'session_not_found', 'Session from session_id claim in JWT does not exist');

  if (path === '/user' && req.method === 'GET') return json(res, 200, await fullUser(u));

  // Zwei-Faktor (TOTP)
  const fm = path.match(/^\/factors(?:\/([0-9a-f-]{36}))?(?:\/(challenge|verify))?$/);
  if (fm) {
    const [, fid, action] = fm;
    if (!fid && req.method === 'POST') {
      const b = await readJson(req);
      if (b.factor_type !== 'totp') return gerr(res, 422, 'mfa_factor_type_unsupported', 'Only totp is supported locally');
      if (u.is_anonymous) return gerr(res, 422, 'validation_failed', 'Anonymous users cannot enroll MFA');
      const id = crypto.randomUUID();
      const secret = b32encode(crypto.randomBytes(20));
      const uri = `otpauth://totp/${encodeURIComponent(b.issuer ?? 'Scriptavelle')}:${encodeURIComponent(u.email ?? '')}?secret=${secret}&issuer=${encodeURIComponent(b.issuer ?? 'Scriptavelle')}`;
      await pool.query('insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret) values ($1, $2, $3, $4, $5, $6)', [
        id,
        u.id,
        b.friendly_name ?? null,
        'totp',
        'unverified',
        secret,
      ]);
      const qr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><text x="1" y="6" font-size="2">${secret.slice(0, 8)}</text></svg>`;
      return json(res, 200, { id, type: 'totp', friendly_name: b.friendly_name, totp: { qr_code: `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`, secret, uri } });
    }
    const f = fid ? (await pool.query('select * from auth.mfa_factors where id = $1 and user_id = $2', [fid, u.id])).rows[0] : null;
    if (!f) return gerr(res, 404, 'mfa_factor_not_found', 'Factor not found');
    if (action === 'challenge' && req.method === 'POST') {
      const id = crypto.randomUUID();
      challenges.set(id, { factor: f.id, expires: Date.now() + 300000 });
      return json(res, 200, { id, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    }
    if (action === 'verify' && req.method === 'POST') {
      const b = await readJson(req);
      const ch = challenges.get(String(b.challenge_id ?? ''));
      if (!ch || ch.factor !== f.id || ch.expires < Date.now()) return gerr(res, 422, 'mfa_challenge_expired', 'Challenge expired');
      const code = String(b.code ?? '');
      const ok = [-30000, 0, 30000].some((d) => totp(f.secret, Date.now() + d) === code);
      if (!ok) return gerr(res, 422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      challenges.delete(String(b.challenge_id));
      await pool.query(`update auth.mfa_factors set status = 'verified', updated_at = now() where id = $1`, [f.id]);
      return json(res, 200, await session(u, claims.session_id, 'aal2'));
    }
    if (!action && req.method === 'DELETE') {
      if (f.status === 'verified' && claims.aal !== 'aal2') return gerr(res, 422, 'insufficient_aal', 'AAL2 required to unenroll verified factor');
      await pool.query('delete from auth.mfa_factors where id = $1', [f.id]);
      return json(res, 200, { id: f.id });
    }
  }
  if (path === '/user' && req.method === 'PUT') {
    const b = await readJson(req);
    if (typeof b.password === 'string') {
      if (b.password.length < 8) return gerr(res, 422, 'weak_password', 'Password should be at least 8 characters.');
      if (await checkPw(b.password, u.encrypted_password)) return gerr(res, 422, 'same_password', 'New password should be different from the old password.');
      await pool.query('update auth.users set encrypted_password = $2, updated_at = now() where id = $1', [u.id, await hashPw(b.password)]);
    }
    if (typeof b.email === 'string' && b.email.trim().toLowerCase() !== u.email) {
      const email = b.email.trim().toLowerCase();
      if (!validEmail(email)) return gerr(res, 400, 'validation_failed', 'Unable to validate email address: invalid format');
      if (await userRow('lower(email) = $1', [email])) return gerr(res, 422, 'email_exists', 'A user with this email address has already been registered');
      const tok = token();
      await pool.query('update auth.users set email_change = $2, email_change_token = $3 where id = $1', [u.id, email, tok]);
      sendMail(email, 'Neue E-Mail-Adresse bestätigen', verifyLink(tok, 'email_change', redirect), 'email_change');
    }
    if (b.data && typeof b.data === 'object') {
      await pool.query(`update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || $2::jsonb, updated_at = now() where id = $1`, [u.id, JSON.stringify(b.data)]);
    }
    return json(res, 200, await fullUser(await userRow('id = $1', [u.id])));
  }
  if (path === '/logout' && req.method === 'POST') {
    const scope = url.searchParams.get('scope') ?? 'global';
    if (scope === 'global') await pool.query('delete from auth.sessions where user_id = $1', [u.id]);
    else if (scope === 'others') await pool.query('delete from auth.sessions where user_id = $1 and id <> $2', [u.id, claims.session_id]);
    else await pool.query('delete from auth.sessions where id = $1', [claims.session_id]);
    res.writeHead(204);
    return res.end();
  }
  return gerr(res, 404, 'not_found', 'Not found');
}

// ----------------------------------------------------------------- PostgREST (Teilmenge)
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
function where(sp, params) {
  const parts = [];
  for (const [k, raw] of sp) {
    if (RESERVED.has(k)) continue;
    const col = ident(k);
    const dot = raw.indexOf('.');
    const op = raw.slice(0, dot);
    const v = raw.slice(dot + 1);
    const ops = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    if (ops[op]) {
      params.push(v);
      parts.push(`${col} ${ops[op]} $${params.length}`);
    } else if (op === 'is') {
      if (!['null', 'true', 'false'].includes(v)) throw Object.assign(new Error('is.* erwartet null/true/false'), { status: 400 });
      parts.push(`${col} is ${v}`);
    } else if (op === 'in') {
      const list = v.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''));
      params.push(list);
      parts.push(`${col}::text = any($${params.length})`);
    } else throw Object.assign(new Error(`Filter ${op} nicht unterstützt`), { status: 400, code: 'PGRST100' });
  }
  return parts.length ? ` where ${parts.join(' and ')}` : '';
}
const cols = (sel) => (!sel || sel === '*' ? '*' : sel.split(',').map((c) => ident(c.trim())).join(', '));
function order(sp) {
  const o = sp.get('order');
  if (!o) return '';
  return ` order by ${o
    .split(',')
    .map((p) => {
      const [c, dir, nulls] = p.split('.');
      return `${ident(c)} ${dir === 'desc' ? 'desc' : 'asc'}${nulls === 'nullsfirst' ? ' nulls first' : nulls === 'nullslast' ? ' nulls last' : ''}`;
    })
    .join(', ')}`;
}
function single(req, res, rows) {
  if ((req.headers.accept ?? '').includes('vnd.pgrst.object')) {
    if (rows.length !== 1)
      return json(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null });
    return json(res, 200, rows[0]);
  }
  return json(res, 200, rows);
}

const procCache = new Map();
async function proc(name) {
  if (procCache.has(name)) return procCache.get(name);
  const { rows } = await pool.query(
    `select p.proargnames as names, (select array_agg(format_type(t, null) order by i) from unnest(p.proargtypes) with ordinality as a(t, i)) as types,
            p.proretset as set, format_type(p.prorettype, null) as ret, p.pronargs as nargs
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`,
    [name],
  );
  if (rows.length !== 1) return null;
  procCache.set(name, rows[0]);
  return rows[0];
}

async function restRoute(req, res, url) {
  const claims = claimsOf(req);
  const path = url.pathname.replace(/^\/rest\/v1\//, '');
  const sp = url.searchParams;
  const prefer = String(req.headers.prefer ?? '');
  const wantRows = prefer.includes('return=representation');

  if (path.startsWith('rpc/')) {
    const name = path.slice(4);
    ident(name);
    const p = await proc(name);
    if (!p) return json(res, 404, { code: 'PGRST202', message: `Could not find the function public.${name}`, details: null, hint: null });
    const body = req.method === 'GET' ? Object.fromEntries(sp) : await readJson(req);
    const params = [];
    const args = [];
    (p.names ?? []).slice(0, p.nargs).forEach((n, i) => {
      if (!(n in body)) return;
      const v = body[n];
      params.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
      args.push(`${ident(n)} => $${params.length}::${p.types[i]}`);
    });
    const call = `public.${ident(name)}(${args.join(', ')})`;
    const rows = await asRole(claims, async (c) => (p.set ? (await c.query(`select * from ${call}`, params)).rows : (await c.query(`select ${call} as v`, params)).rows));
    if (p.set) return json(res, 200, rows);
    if (p.ret === 'void') {
      res.writeHead(204);
      return res.end();
    }
    return json(res, 200, rows[0]?.v ?? null);
  }

  const table = `public.${ident(path)}`;
  const sel = cols(sp.get('select'));
  if (req.method === 'GET' || req.method === 'HEAD') {
    const params = [];
    const lim = sp.get('limit') ? ` limit ${Math.min(10000, Number(sp.get('limit')) | 0)}` : '';
    const off = sp.get('offset') ? ` offset ${Number(sp.get('offset')) | 0}` : '';
    const sql = `select ${sel} from ${table}${where(sp, params)}${order(sp)}${lim}${off}`;
    const rows = await asRole(claims, async (c) => (await c.query(sql, params)).rows);
    return single(req, res, rows);
  }
  if (req.method === 'POST') {
    const body = await readJson(req);
    const list = Array.isArray(body) ? body : [body];
    if (!list.length) return json(res, 201, []);
    const keys = Object.keys(list[0]);
    keys.forEach(ident);
    const params = [];
    const values = list.map((row) => `(${keys.map((k) => (params.push(row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k]), `$${params.length}`)).join(', ')})`);
    let sql = `insert into ${table} (${keys.map(ident).join(', ')}) values ${values.join(', ')}`;
    if (prefer.includes('resolution=merge-duplicates')) {
      const conflict = (sp.get('on_conflict') ?? 'id').split(',').map(ident).join(', ');
      const upd = keys.filter((k) => !(sp.get('on_conflict') ?? 'id').split(',').includes(k));
      sql += ` on conflict (${conflict}) do ${upd.length ? `update set ${upd.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}` : 'nothing'}`;
    } else if (prefer.includes('resolution=ignore-duplicates')) sql += ' on conflict do nothing';
    sql += ` returning ${sel}`;
    const rows = await asRole(claims, async (c) => (await c.query(sql, params)).rows);
    if (!wantRows) {
      res.writeHead(201);
      return res.end();
    }
    if ((req.headers.accept ?? '').includes('vnd.pgrst.object')) return single(req, res, rows);
    return json(res, 201, rows);
  }
  if (req.method === 'PATCH') {
    const body = await readJson(req);
    const keys = Object.keys(body);
    const params = [];
    const set = keys.map((k) => (params.push(body[k] !== null && typeof body[k] === 'object' ? JSON.stringify(body[k]) : body[k]), `${ident(k)} = $${params.length}`));
    const sql = `update ${table} set ${set.join(', ')}${where(sp, params)} returning ${sel}`;
    const rows = await asRole(claims, async (c) => (await c.query(sql, params)).rows);
    if (!wantRows) {
      res.writeHead(204);
      return res.end();
    }
    return single(req, res, rows);
  }
  if (req.method === 'DELETE') {
    const params = [];
    const sql = `delete from ${table}${where(sp, params)} returning ${sel}`;
    const rows = await asRole(claims, async (c) => (await c.query(sql, params)).rows);
    if (!wantRows) {
      res.writeHead(204);
      return res.end();
    }
    return single(req, res, rows);
  }
  return json(res, 405, { message: 'Methode nicht unterstützt' });
}

// ----------------------------------------------------------------- Storage
async function storageRoute(req, res, url) {
  const claims = claimsOf(req);
  const m = url.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?([a-z0-9_-]+)(?:\/(.+))?$/);
  if (!m) return json(res, 404, { statusCode: '404', error: 'not_found', message: 'Not found' });
  const bucket = m[1];
  const name = m[2] ? decodeURIComponent(m[2]) : '';
  const notFound = () => json(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
  if (claims.role !== 'authenticated') return json(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });

  if ((req.method === 'POST' || req.method === 'PUT') && name) {
    const { rows: buckets } = await pool.query('select * from storage.buckets where id = $1', [bucket]);
    if (!buckets[0]) return json(res, 400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
    const data = await readBody(req);
    const type = String(req.headers['content-type'] ?? 'application/octet-stream').split(';')[0];
    if (buckets[0].file_size_limit && data.length > buckets[0].file_size_limit)
      return json(res, 400, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    if (buckets[0].allowed_mime_types && !buckets[0].allowed_mime_types.includes(type))
      return json(res, 400, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` });
    const upsert = req.method === 'PUT' || req.headers['x-upsert'] === 'true';
    try {
      const row = await asRole(claims, async (c) => {
        const sql = upsert
          ? `insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)
               on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now() returning id`
          : `insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3) returning id`;
        return (await c.query(sql, [bucket, name, JSON.stringify({ mimetype: type, size: data.length })])).rows[0];
      });
      files.set(`${bucket}/${name}`, { type, data });
      return json(res, 200, { Key: `${bucket}/${name}`, Id: row.id });
    } catch (e) {
      if (e.code === '23505') return json(res, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      return json(res, 400, { statusCode: '403', error: 'Unauthorized', message: e.message });
    }
  }
  if (req.method === 'GET' && name) {
    const rows = await asRole(claims, async (c) => (await c.query('select name from storage.objects where bucket_id = $1 and name = $2', [bucket, name])).rows);
    const f = files.get(`${bucket}/${name}`);
    if (!rows.length || !f) return notFound();
    res.writeHead(200, { 'content-type': f.type, 'cache-control': 'no-store' });
    return res.end(f.data);
  }
  if (req.method === 'DELETE' && !name) {
    const b = await readJson(req);
    const names = Array.isArray(b.prefixes) ? b.prefixes.map(String) : [];
    const rows = await asRole(claims, async (c) => (await c.query('delete from storage.objects where bucket_id = $1 and name = any($2) returning name, id', [bucket, names])).rows);
    for (const r of rows) files.delete(`${bucket}/${r.name}`);
    return json(res, 200, rows.map((r) => ({ name: r.name, id: r.id, bucket_id: bucket })));
  }
  return json(res, 405, { statusCode: '405', error: 'method', message: 'Methode nicht unterstützt' });
}

// ----------------------------------------------------------------- Server
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
  'access-control-allow-headers':
    'authorization, apikey, content-type, x-client-info, prefer, accept, accept-profile, content-profile, x-upsert, cache-control, x-supabase-api-version, range',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
  'access-control-max-age': '600',
};

// „Netz aus“ für Tests: alle Anfragen außer /__dev schlagen fehl
let offline = false;

const server = http.createServer(async (req, res) => {
  if (offline && !String(req.url).startsWith('/__dev')) return req.socket.destroy();
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url ?? '/', PUBLIC_URL);
  const headers = { ...req.headers, 'x-forwarded-for': req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '' };
  delete headers.authorization;
  delete headers.apikey;
  delete headers.cookie;
  return reqStore.run({ headers }, () => handle(req, res, url));
});

async function handle(req, res, url) {
  try {
    if (url.pathname.startsWith('/auth/v1')) return await authRoute(req, res, url);
    if (url.pathname.startsWith('/rest/v1')) return await restRoute(req, res, url);
    if (url.pathname.startsWith('/storage/v1')) return await storageRoute(req, res, url);
    if (url.pathname === '/__dev/mail') {
      const to = url.searchParams.get('to');
      return json(res, 200, to ? mails.filter((m) => m.to === to.toLowerCase()) : mails);
    }
    if (url.pathname === '/__dev/anon-key') return json(res, 200, { anonKey: ANON_KEY });
    if (url.pathname === '/__dev/offline' && req.method === 'POST') {
      const b = await readJson(req);
      offline = b.offline === true;
      return json(res, 200, { offline });
    }
    return json(res, 404, { message: 'Nicht gefunden' });
  } catch (e) {
    if (e.gotrue && !res.headersSent) return gerr(res, e.status, 'unexpected_failure', e.message);
    if (!res.headersSent) pgError(res, e);
    if (!e.status && !e.code) console.error(e);
  }
}

server.listen(PORT, () => {
  console.log(`Lokaler Supabase-Ersatz läuft auf ${PUBLIC_URL} (Datenbank ${process.env.EMU_DB ?? 'scriptavelle_dev'})`);
  console.log(`VITE_SUPABASE_URL=${PUBLIC_URL}`);
  console.log(`VITE_SUPABASE_ANON_KEY=${ANON_KEY}`);
});
