-- Scriptavelle 2.0 – Konten mit Benutzername (E-Mail optional), Gerätesitzungen,
-- Rollen (OWNER/ADMIN/SUPPORT/USER), Sperren, Audit-Protokoll, Support-Freigaben.
-- Auf ein bestehendes Projekt nach 20261207000002_platform.sql anwenden.
--
-- Architektur (Begründung siehe docs/ACCOUNTS.md):
--  * Ein Konto (public.accounts) ist von der Anmeldeidentität getrennt.
--  * Konten MIT E-Mail haben eine Supabase-Auth-Identität (auth_user_id). Anmeldung
--    per E-Mail läuft vollständig über Supabase Auth (inkl. Bestätigung, Reset, 2FA).
--  * Konten OHNE E-Mail: Passwort- und Wiederherstellungscode-Hash (bcrypt) liegen in
--    private.credentials. Jedes Gerät meldet sich zuerst anonym bei Supabase Auth an
--    (echte, widerrufbare Sitzung mit Refresh-Token, CAPTCHA-fähig) und wird nach
--    serverseitiger Passwortprüfung mit dem Konto verknüpft (private.auth_links).
--    Es werden KEINE Ersatz-E-Mail-Adressen erzeugt.
--  * public.uid() liefert die Konto-ID der aktuellen Sitzung (oder NULL bei
--    unverknüpfter, widerrufener oder gesperrter Sitzung). Alle Zeilenrechte nutzen
--    public.uid() statt auth.uid().
--  * Verwaltungsrechte nur mit E-Mail-Identität, bestätigter Adresse und 2FA (aal2).

begin;

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- Kryptografische Hilfsfunktionen (pgcrypto liegt auf Supabase im Schema "extensions")
-- ---------------------------------------------------------------------------
do $do$
declare s text;
begin
  select n.nspname into s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto';
  execute format($f$create or replace function private.hash_secret(p text) returns text language sql volatile set search_path = ''
    as $b$ select %1$I.crypt(p, %1$I.gen_salt('bf', 10)) $b$$f$, s);
  execute format($f$create or replace function private.check_secret(p text, h text) returns boolean language sql volatile set search_path = ''
    as $b$ select coalesce(h ~ '^[$]2[abxy][$][0-9]{2}[$]' and %1$I.crypt(coalesce(p, ''), h) = h, false) $b$$f$, s);
  execute format($f$create or replace function private.random_bytes(n integer) returns bytea language sql volatile set search_path = ''
    as $b$ select %1$I.gen_random_bytes(n) $b$$f$, s);
end;
$do$;

-- gültiger bcrypt-Wert ohne bekanntes Passwort: gleicht die Laufzeit bei unbekannten Namen an
create or replace function private.dummy_hash() returns text language sql immutable set search_path = '' as $$
  select '$2a$10$abcdefghijklmnopqrstuuOq7V3m4dpZQ8sRcU1bCwL0xY9tNJ2fK'::text
$$;

-- Wiederherstellungscode: 20 Zeichen Crockford-Base32 (100 Bit), Anzeige in Fünfergruppen
create or replace function private.new_recovery_code() returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  b bytea := private.random_bytes(20);
  out text := '';
begin
  for i in 0..19 loop
    out := out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
    if i in (4, 9, 14) then out := out || '-'; end if;
  end loop;
  return out;
end;
$$;
create or replace function private.norm_code(p text) returns text language sql immutable set search_path = '' as $$
  select translate(upper(regexp_replace(coalesce(p, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011')
$$;

-- ---------------------------------------------------------------------------
-- Regeln für Benutzernamen und Passwörter (dieselben Regeln prüft die App vorab)
-- ---------------------------------------------------------------------------
create or replace function private.username_problem(p text) returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or char_length(p) < 3 then 'Der Benutzername braucht mindestens 3 Zeichen.'
    when char_length(p) > 24 then 'Der Benutzername darf höchstens 24 Zeichen haben.'
    when p !~ '^[a-z0-9._-]+$' then 'Erlaubt sind nur a–z, 0–9 sowie Punkt, Unterstrich und Bindestrich.'
    when p !~ '^[a-z0-9]' or p !~ '[a-z0-9]$' then 'Der Benutzername muss mit einem Buchstaben oder einer Ziffer beginnen und enden.'
    when p ~ '[._-]{2}' then 'Bitte keine zwei Sonderzeichen hintereinander.'
    when p ~ '^(admin|administrator|owner|root|support|hilfe|help|system|staff|team|mod|moderator|official|offiziell|null|undefined|anonymous|anonym|gast|guest|api|www|mail|security|sicherheit|info|kontakt|contact|service|noreply|no-reply|me|ich|konto|account|login|register|settings|einstellungen)$'
      or p ~ 'scriptavelle' or p ~ '^mhl' or p ~ '^(admin|support|owner)[._-]' then 'Dieser Benutzername ist reserviert.'
    else null
  end
$$;

create or replace function private.password_problem(p text, u text) returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or char_length(p) < 8 then 'Das Passwort muss mindestens 8 Zeichen lang sein.'
    when octet_length(p) > 72 then 'Das Passwort darf höchstens 72 Byte lang sein.'
    when lower(p) = lower(coalesce(u, '')) then 'Das Passwort darf nicht dem Benutzernamen entsprechen.'
    when p ~ '^(.)\1*$' then 'Das Passwort ist zu einfach.'
    when lower(p) in ('passwort', 'password', '12345678', '123456789', '1234567890', '87654321', 'qwertz123', 'qwerty123',
                      'passwort1', 'password1', 'iloveyou', 'abcdefgh', 'abc12345', 'hallo123', 'schule123', 'asdfghjk')
      then 'Dieses Passwort ist zu verbreitet.'
    else null
  end
$$;

-- Anfragedaten (PostgREST setzt request.headers)
create or replace function private.header(p_name text) returns text language sql stable set search_path = '' as $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> p_name, '')
$$;
create or replace function private.client_ip() returns text language sql stable set search_path = '' as $$
  select coalesce(private.header('cf-connecting-ip'), private.header('x-real-ip'),
                  nullif(trim(split_part(coalesce(private.header('x-forwarded-for'), ''), ',', 1)), ''))
$$;
create or replace function private.device_label() returns text language sql stable set search_path = '' as $$
  select left(coalesce(private.header('user-agent'), ''), 200)
$$;

-- ---------------------------------------------------------------------------
-- Ratenbegrenzung mit beliebigem Schlüssel (Gerät, Benutzername, IP, Konto)
-- ---------------------------------------------------------------------------
create table if not exists private.limits (
  key text not null,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, bucket)
);
create or replace function private.hit(p_key text, p_bucket text, p_max integer, p_window_seconds integer)
returns void language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_key is null then
    return;
  end if;
  insert into private.limits as l (key, bucket, window_start, hits) values (left(p_key, 120), p_bucket, now(), 1)
  on conflict (key, bucket) do update
    set hits = case when l.window_start < now() - make_interval(secs => p_window_seconds) then 1 else l.hits + 1 end,
        window_start = case when l.window_start < now() - make_interval(secs => p_window_seconds) then now() else l.window_start end
  returning hits into n;
  if n > p_max then
    raise exception 'Zu viele Versuche – bitte warte einige Minuten.' using errcode = 'P0429';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Konten, Zugangsdaten, Verknüpfung von Auth-Sitzungen mit Konten
-- ---------------------------------------------------------------------------
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  username text unique check (username is null or username ~ '^[a-z0-9][a-z0-9._-]{1,22}[a-z0-9]$'),
  -- E-Mail-Identität (Supabase Auth). Wird sie gelöscht, wird das Konto mitgelöscht.
  auth_user_id uuid unique references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('owner', 'admin', 'support', 'user')),
  banned_until timestamptz,
  ban_reason text check (char_length(ban_reason) <= 300),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
alter table public.accounts enable row level security;
revoke all on public.accounts from anon, authenticated;

create table if not exists private.credentials (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  password_hash text,          -- nur bei Konten ohne E-Mail-Identität (sonst gilt Supabase Auth)
  recovery_hash text,          -- Wiederherstellungscode (Einmalverwendung)
  recovery_created_at timestamptz,
  email_link_user uuid,        -- Freigabe: diese Gerätesitzung darf eine E-Mail-Adresse hinzufügen
  email_link_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists private.auth_links (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  kind text not null check (kind in ('email', 'device')),
  label text check (char_length(label) <= 200),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists auth_links_account on private.auth_links (account_id);

create table if not exists private.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_role text,
  action text not null check (char_length(action) <= 60),
  target uuid,
  details jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_at on private.audit_log (at desc);
create index if not exists audit_log_target on private.audit_log (target, at desc);

-- Bestehende E-Mail-Konten übernehmen (Konto-ID = bisherige Nutzer-ID, Daten bleiben gültig)
insert into public.accounts (id, auth_user_id, created_at, last_seen_at)
select u.id, u.id, coalesce(u.created_at, now()), u.last_sign_in_at from auth.users u
where not coalesce(u.is_anonymous, false)
on conflict (id) do nothing;
insert into private.auth_links (auth_user_id, account_id, kind)
select a.auth_user_id, a.id, 'email' from public.accounts a where a.auth_user_id is not null
on conflict (auth_user_id) do nothing;
insert into private.credentials (account_id) select a.id from public.accounts a on conflict do nothing;
update public.accounts a set role = 'admin' where a.id in (select user_id from public.admins);
drop table if exists public.admins;

-- ---------------------------------------------------------------------------
-- Konto der aktuellen Sitzung
-- ---------------------------------------------------------------------------
create or replace function public.uid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.account_id
    from private.auth_links l
    join public.accounts a on a.id = l.account_id
   where l.auth_user_id = auth.uid()
     and (a.banned_until is null or a.banned_until <= now())
     and exists (select 1 from auth.sessions s
                  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = l.auth_user_id)
     -- wer einen zweiten Faktor eingerichtet hat, muss ihn auch bestätigt haben
     and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = l.auth_user_id and f.status = 'verified'))
$$;
revoke all on function public.uid() from public;
grant execute on function public.uid() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Fremdschlüssel von auth.users auf public.accounts umstellen
-- ---------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname, c.confdeltype
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
       and c.connamespace = 'public'::regnamespace and c.conrelid <> 'public.accounts'::regclass
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references public.accounts (id) on delete %s',
                   r.tbl, r.conname, r.attname, case r.confdeltype when 'c' then 'cascade' when 'n' then 'set null' else 'no action' end);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Zeilenrechte, Funktionen und Standardwerte auf public.uid() umstellen
-- ---------------------------------------------------------------------------
do $$
declare r record; q text; c text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
     where schemaname = 'public' and (coalesce(qual, '') like '%auth.uid()%' or coalesce(with_check, '') like '%auth.uid()%')
  loop
    q := replace(r.qual, 'auth.uid()', '(select public.uid())');
    c := replace(r.with_check, 'auth.uid()', '(select public.uid())');
    execute format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename)
      || case when q is not null then format(' using (%s)', q) else '' end
      || case when c is not null then format(' with check (%s)', c) else '' end;
  end loop;
  for r in
    select p.oid from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prosrc like '%auth.uid()%' and p.proname not in ('uid', 'is_admin', 'delete_my_account', 'export_my_data')
  loop
    execute replace(pg_get_functiondef(r.oid), 'auth.uid()', 'public.uid()');
  end loop;
  for r in
    select c.relname, a.attname from pg_attrdef d
      join pg_class c on c.oid = d.adrelid
      join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
     where c.relnamespace = 'public'::regnamespace and pg_get_expr(d.adbin, d.adrelid) like '%auth.uid()%'
  loop
    execute format('alter table public.%I alter column %I set default public.uid()', r.relname, r.attname);
  end loop;
end;
$$;

-- Profilbilder: Ordner = Konto-ID
drop policy if exists avatars_select_own on storage.objects;
drop policy if exists avatars_insert_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select public.uid())::text);
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select public.uid())::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select public.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select public.uid())::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select public.uid())::text);

-- ---------------------------------------------------------------------------
-- Rollen: Verwaltungsrechte nur mit E-Mail-Sitzung, bestätigter Adresse und 2FA
-- ---------------------------------------------------------------------------
create or replace function public.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.role
    from public.accounts a
    join auth.users u on u.id = a.auth_user_id
   where a.auth_user_id = auth.uid()
     and a.role in ('owner', 'admin', 'support')
     and u.email_confirmed_at is not null
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and (a.banned_until is null or a.banned_until <= now())
     and exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid())
$$;
revoke all on function public.staff_role() from public;
grant execute on function public.staff_role() to authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.staff_role() in ('owner', 'admin'), false)
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function private.rank(p_role text) returns integer language sql immutable set search_path = '' as $$
  select case p_role when 'owner' then 3 when 'admin' then 2 when 'support' then 1 else 0 end
$$;
create or replace function private.assert_staff(p_min text) returns text language plpgsql stable security definer set search_path = '' as $$
declare r text := public.staff_role();
begin
  if r is null or private.rank(r) < private.rank(p_min) then
    raise exception 'Keine Berechtigung (Verwaltung erfordert E-Mail-Anmeldung mit Zwei-Faktor-Bestätigung)' using errcode = '42501';
  end if;
  return r;
end;
$$;

create or replace function private.audit(p_action text, p_target uuid, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into private.audit_log (actor, actor_role, action, target, details)
  values (public.uid(), coalesce(public.staff_role(), 'user'), p_action, p_target, coalesce(p_details, '{}'::jsonb));
$$;

-- ---------------------------------------------------------------------------
-- Neue Supabase-Auth-Identitäten
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username', ''))), '');
  v_problem text;
begin
  -- anonyme Gerätesitzung: wird erst nach Anmeldung/Registrierung mit einem Konto verknüpft
  if coalesce(new.is_anonymous, false) then
    return new;
  end if;
  if not coalesce((select f.enabled from public.feature_flags f where f.key = 'signup'), true) then
    raise exception 'Die Registrierung ist derzeit deaktiviert.' using errcode = 'P0001';
  end if;
  if v_name is not null then
    v_problem := private.username_problem(v_name);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = '22023';
    end if;
  end if;
  insert into public.accounts (id, username, auth_user_id) values (new.id, v_name, new.id);
  insert into private.auth_links (auth_user_id, account_id, kind) values (new.id, new.id, 'email');
  insert into private.credentials (account_id) values (new.id);
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(trim(new.raw_user_meta_data ->> 'display_name'), ''), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Eine Gerätesitzung bestätigt eine E-Mail-Adresse (anonym → dauerhaft). Nur mit vorheriger
-- Passwortfreigabe (begin_add_email) wird daraus die E-Mail-Identität des Kontos; sonst wird
-- die Sitzung vom Konto getrennt, damit niemand ohne Passwort eine Adresse unterschieben kann.
create or replace function public.handle_auth_user_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l private.auth_links;
  a public.accounts;
  c private.credentials;
begin
  if new.email is null or new.email = '' or new.email_confirmed_at is null then
    return new;
  end if;
  if old.email_confirmed_at is not null and old.email is not distinct from new.email then
    return new;
  end if;
  select * into l from private.auth_links where auth_user_id = new.id;
  if not found or l.kind <> 'device' then
    return new;
  end if;
  select * into a from public.accounts where id = l.account_id;
  select * into c from private.credentials where account_id = l.account_id;
  if a.auth_user_id is null and c.email_link_user = new.id and c.email_link_until > now() and c.password_hash is not null then
    new.encrypted_password := c.password_hash;
    update public.accounts set auth_user_id = new.id where id = a.id;
    update private.auth_links set kind = 'email' where auth_user_id = new.id;
    update private.credentials set password_hash = null, email_link_user = null, email_link_until = null, updated_at = now()
     where account_id = a.id;
    insert into private.audit_log (actor, actor_role, action, target) values (a.id, 'user', 'email_added', a.id);
  else
    delete from private.auth_links where auth_user_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated before update on auth.users for each row execute function public.handle_auth_user_update();

-- ---------------------------------------------------------------------------
-- Anmeldung und Registrierung mit Benutzername
-- ---------------------------------------------------------------------------
create or replace function private.require_free_device()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(u.is_anonymous, false)) then
    raise exception 'Gerätesitzung fehlt – bitte Seite neu laden.' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid()) then
    raise exception 'Gerätesitzung abgelaufen – bitte Seite neu laden.' using errcode = '42501';
  end if;
  if exists (select 1 from private.auth_links where auth_user_id = auth.uid()) then
    raise exception 'Dieses Gerät ist bereits angemeldet.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.username_available(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := lower(trim(coalesce(p_username, '')));
  v_problem text := private.username_problem(v_name);
begin
  perform private.hit(coalesce('auth:' || auth.uid()::text, 'ip:' || private.client_ip()), 'name_check', 120, 600);
  if v_problem is not null then
    return jsonb_build_object('available', false, 'problem', v_problem);
  end if;
  if exists (select 1 from public.accounts where username = v_name) then
    return jsonb_build_object('available', false, 'problem', 'Dieser Benutzername ist bereits vergeben.');
  end if;
  return jsonb_build_object('available', true);
end;
$$;

create or replace function public.register_username(p_username text, p_password text, p_display_name text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := lower(trim(coalesce(p_username, '')));
  v_problem text;
  v_id uuid;
  v_code text;
begin
  perform private.require_free_device();
  if not coalesce((select f.enabled from public.feature_flags f where f.key = 'signup'), true) then
    raise exception 'Die Registrierung ist derzeit deaktiviert.' using errcode = 'P0001';
  end if;
  v_problem := coalesce(private.username_problem(v_name), private.password_problem(p_password, v_name));
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  if char_length(coalesce(p_display_name, '')) > 60 then
    raise exception 'Der Anzeigename darf höchstens 60 Zeichen haben.' using errcode = '22023';
  end if;
  perform private.hit('auth:' || auth.uid()::text, 'register', 5, 3600);
  perform private.hit('ip:' || private.client_ip(), 'register', 20, 3600);
  if exists (select 1 from public.accounts where username = v_name) then
    raise exception 'Dieser Benutzername ist bereits vergeben.' using errcode = '23505';
  end if;
  insert into public.accounts (username) values (v_name) returning id into v_id;
  v_code := private.new_recovery_code();
  insert into private.credentials (account_id, password_hash, recovery_hash, recovery_created_at)
  values (v_id, private.hash_secret(p_password), private.hash_secret(private.norm_code(v_code)), now());
  insert into public.profiles (id, display_name) values (v_id, trim(coalesce(p_display_name, '')));
  insert into private.auth_links (auth_user_id, account_id, kind, label) values (auth.uid(), v_id, 'device', private.device_label());
  insert into private.audit_log (actor, actor_role, action, target) values (v_id, 'user', 'account_created', v_id);
  return jsonb_build_object('status', 'ok', 'recovery_code', v_code);
end;
$$;

-- Passwort des Kontos prüfen (E-Mail-Konten: Hash aus Supabase Auth)
create or replace function private.password_ok(p_account uuid, p_password text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_hash text;
begin
  select coalesce(u.encrypted_password, c.password_hash) into v_hash
    from public.accounts a
    left join auth.users u on u.id = a.auth_user_id
    left join private.credentials c on c.account_id = a.id
   where a.id = p_account;
  return private.check_secret(p_password, coalesce(v_hash, private.dummy_hash())) and v_hash is not null;
end;
$$;

create or replace function public.login_username(p_username text, p_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := lower(trim(coalesce(p_username, '')));
  a public.accounts;
  v_confirmed boolean;
begin
  perform private.require_free_device();
  perform private.hit('auth:' || auth.uid()::text, 'login', 20, 900);
  perform private.hit('user:' || v_name, 'login', 10, 900);
  perform private.hit('ip:' || private.client_ip(), 'login', 60, 900);
  select * into a from public.accounts where username = v_name;
  if a.id is null then
    perform private.check_secret(p_password, private.dummy_hash());
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.password_ok(a.id, p_password) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if a.auth_user_id is not null then
    select u.email_confirmed_at is not null into v_confirmed from auth.users u where u.id = a.auth_user_id;
    if not v_confirmed then
      return jsonb_build_object('status', 'email_unconfirmed');
    end if;
  end if;
  if a.banned_until is not null and a.banned_until > now() then
    return jsonb_build_object('status', 'banned', 'until', a.banned_until, 'reason', a.ban_reason);
  end if;
  insert into private.auth_links (auth_user_id, account_id, kind, label) values (auth.uid(), a.id, 'device', private.device_label());
  delete from private.limits where key = 'user:' || v_name and bucket = 'login';
  return jsonb_build_object('status', 'ok');
end;
$$;

-- Alle Sitzungen eines Kontos beenden (optional eine Gerätesitzung bzw. Auth-Sitzung behalten)
create or replace function private.revoke_all(p_account uuid, p_keep_user uuid, p_keep_session uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := 0; m integer := 0;
begin
  delete from auth.users u
   where u.id in (select l.auth_user_id from private.auth_links l
                   where l.account_id = p_account and l.kind = 'device' and l.auth_user_id is distinct from p_keep_user)
     and coalesce(u.is_anonymous, false);
  get diagnostics n = row_count;
  delete from private.auth_links l
   where l.account_id = p_account and l.kind = 'device' and l.auth_user_id is distinct from p_keep_user;
  delete from auth.sessions s
   where s.user_id = (select a.auth_user_id from public.accounts a where a.id = p_account)
     and s.id is distinct from p_keep_session;
  get diagnostics m = row_count;
  return n + m;
end;
$$;

create or replace function public.recover_with_code(p_username text, p_code text, p_new_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := lower(trim(coalesce(p_username, '')));
  a public.accounts;
  c private.credentials;
  v_problem text := private.password_problem(p_new_password, lower(trim(coalesce(p_username, ''))));
  v_code text;
begin
  perform private.require_free_device();
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform private.hit('auth:' || auth.uid()::text, 'recover', 10, 3600);
  perform private.hit('user:' || v_name, 'recover', 5, 3600);
  perform private.hit('ip:' || private.client_ip(), 'recover', 30, 3600);
  select * into a from public.accounts where username = v_name;
  select * into c from private.credentials where account_id = a.id;
  if a.id is null or c.recovery_hash is null then
    perform private.check_secret(private.norm_code(p_code), private.dummy_hash());
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.check_secret(private.norm_code(p_code), c.recovery_hash) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if a.banned_until is not null and a.banned_until > now() then
    return jsonb_build_object('status', 'banned', 'until', a.banned_until, 'reason', a.ban_reason);
  end if;
  if a.auth_user_id is not null then
    update auth.users set encrypted_password = private.hash_secret(p_new_password), updated_at = now() where id = a.auth_user_id;
  else
    update private.credentials set password_hash = private.hash_secret(p_new_password) where account_id = a.id;
  end if;
  perform private.revoke_all(a.id, null, null);
  v_code := private.new_recovery_code();
  update private.credentials set recovery_hash = private.hash_secret(private.norm_code(v_code)), recovery_created_at = now(), updated_at = now()
   where account_id = a.id;
  insert into private.auth_links (auth_user_id, account_id, kind, label) values (auth.uid(), a.id, 'device', private.device_label());
  insert into private.audit_log (actor, actor_role, action, target) values (a.id, 'user', 'recovery_code_used', a.id);
  return jsonb_build_object('status', 'ok', 'recovery_code', v_code);
end;
$$;

-- Support-Freigaben einzelner Dokumente (Tabelle; Funktionen weiter unten)
create table if not exists public.support_shares (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists support_shares_account on public.support_shares (account_id, created_at desc);
alter table public.support_shares enable row level security;
revoke all on public.support_shares from anon, authenticated;
drop policy if exists support_shares_own on public.support_shares;
create policy support_shares_own on public.support_shares for select to authenticated using (account_id = (select public.uid()));
grant select on public.support_shares to authenticated;


-- ---------------------------------------------------------------------------
-- Eigenes Konto
-- ---------------------------------------------------------------------------
create or replace function public.me()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  l private.auth_links;
  a public.accounts;
  p public.profiles;
  v_email text;
  v_confirmed boolean;
  v_recovery boolean;
begin
  if auth.uid() is null then
    return null;
  end if;
  -- Sitzung beendet (abgemeldet, widerrufen, Gerät entfernt): Client verwirft sie
  if not exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid()) then
    return jsonb_build_object('linked', false, 'revoked', true);
  end if;
  select * into l from private.auth_links where auth_user_id = auth.uid();
  if not found then
    return jsonb_build_object('linked', false);
  end if;
  select * into a from public.accounts where id = l.account_id;
  if a.banned_until is not null and a.banned_until > now() then
    return jsonb_build_object('linked', true, 'banned', true, 'banned_until', a.banned_until, 'ban_reason', a.ban_reason);
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then
    return jsonb_build_object('linked', true, 'mfa_required', true);
  end if;
  update private.auth_links set last_seen_at = now() where auth_user_id = auth.uid() and last_seen_at < now() - interval '5 minutes';
  update public.accounts set last_seen_at = now() where id = a.id and (last_seen_at is null or last_seen_at < now() - interval '5 minutes');
  select * into p from public.profiles where id = a.id;
  select u.email, u.email_confirmed_at is not null into v_email, v_confirmed from auth.users u where u.id = a.auth_user_id;
  select c.recovery_hash is not null into v_recovery from private.credentials c where c.account_id = a.id;
  return jsonb_build_object(
    'linked', true,
    'id', a.id,
    'username', a.username,
    'display_name', coalesce(p.display_name, ''),
    'avatar_path', p.avatar_path,
    'role', a.role,
    'email', v_email,
    'email_confirmed', coalesce(v_confirmed, false),
    'has_email', a.auth_user_id is not null,
    'session_kind', l.kind,
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'staff', public.staff_role(),
    'has_recovery_code', coalesce(v_recovery, false),
    'created_at', a.created_at
  );
end;
$$;

create or replace function private.current_account() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := public.uid();
begin
  if v is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  return v;
end;
$$;

create or replace function public.change_password(p_current text, p_new text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := private.current_account();
  a public.accounts;
  v_problem text;
begin
  select * into a from public.accounts where id = v;
  v_problem := private.password_problem(p_new, a.username);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform private.hit('acct:' || v::text, 'password', 10, 3600);
  if not private.password_ok(v, p_current) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if a.auth_user_id is not null then
    update auth.users set encrypted_password = private.hash_secret(p_new), updated_at = now() where id = a.auth_user_id;
  else
    update private.credentials set password_hash = private.hash_secret(p_new), updated_at = now() where account_id = v;
  end if;
  perform private.revoke_all(v, auth.uid(), nullif(auth.jwt() ->> 'session_id', '')::uuid);
  perform private.audit('password_changed', v);
  return jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.regenerate_recovery_code(p_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := private.current_account();
  v_code text;
begin
  perform private.hit('acct:' || v::text, 'recovery_code', 10, 3600);
  if not private.password_ok(v, p_password) then
    return jsonb_build_object('status', 'invalid');
  end if;
  v_code := private.new_recovery_code();
  insert into private.credentials (account_id) values (v) on conflict do nothing;
  update private.credentials set recovery_hash = private.hash_secret(private.norm_code(v_code)), recovery_created_at = now(), updated_at = now()
   where account_id = v;
  perform private.audit('recovery_code_created', v);
  return jsonb_build_object('status', 'ok', 'recovery_code', v_code);
end;
$$;

create or replace function public.set_username(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := private.current_account();
  v_name text := lower(trim(coalesce(p_username, '')));
  v_problem text := private.username_problem(lower(trim(coalesce(p_username, ''))));
begin
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform private.hit('acct:' || v::text, 'username', 5, 86400);
  if exists (select 1 from public.accounts where username = v_name and id <> v) then
    raise exception 'Dieser Benutzername ist bereits vergeben.' using errcode = '23505';
  end if;
  update public.accounts set username = v_name where id = v;
  perform private.audit('username_changed', v, jsonb_build_object('username', v_name));
  return jsonb_build_object('status', 'ok', 'username', v_name);
end;
$$;

-- Freigabe, damit diese Gerätesitzung per Supabase Auth eine E-Mail-Adresse hinzufügen darf
create or replace function public.begin_add_email(p_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := private.current_account();
  a public.accounts;
begin
  select * into a from public.accounts where id = v;
  if a.auth_user_id is not null then
    raise exception 'Für dieses Konto ist bereits eine E-Mail-Adresse hinterlegt.' using errcode = '22023';
  end if;
  if not exists (select 1 from private.auth_links l where l.auth_user_id = auth.uid() and l.kind = 'device') then
    raise exception 'Nur in einer Gerätesitzung möglich' using errcode = '42501';
  end if;
  perform private.hit('acct:' || v::text, 'add_email', 10, 3600);
  if not private.password_ok(v, p_password) then
    return jsonb_build_object('status', 'invalid');
  end if;
  update private.credentials set email_link_user = auth.uid(), email_link_until = now() + interval '24 hours', updated_at = now()
   where account_id = v;
  return jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.logout_device()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if exists (select 1 from private.auth_links l where l.auth_user_id = auth.uid() and l.kind = 'email') then
    delete from auth.sessions s where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid();
    return;
  end if;
  delete from private.auth_links where auth_user_id = auth.uid();
  delete from auth.users u where u.id = auth.uid() and coalesce(u.is_anonymous, false);
end;
$$;

create or replace function public.list_my_sessions()
returns table (id uuid, kind text, label text, created_at timestamptz, last_seen_at timestamptz, current boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.current_account();
begin
  return query
    select l.auth_user_id, 'device'::text, l.label, l.created_at, l.last_seen_at, l.auth_user_id = auth.uid()
      from private.auth_links l where l.account_id = v and l.kind = 'device'
    union all
    select s.id, 'email'::text, s.user_agent, s.created_at, coalesce(s.updated_at, s.created_at),
           s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      from auth.sessions s where s.user_id = (select a.auth_user_id from public.accounts a where a.id = v)
    order by 5 desc;
end;
$$;

create or replace function public.revoke_my_session(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := private.current_account();
begin
  delete from auth.users u
   where u.id = p_id and coalesce(u.is_anonymous, false)
     and exists (select 1 from private.auth_links l where l.auth_user_id = p_id and l.account_id = v and l.kind = 'device');
  delete from private.auth_links l where l.auth_user_id = p_id and l.account_id = v and l.kind = 'device';
  delete from auth.sessions s where s.id = p_id and s.user_id = (select a.auth_user_id from public.accounts a where a.id = v);
  perform private.audit('session_revoked', v);
end;
$$;

create or replace function public.revoke_other_sessions()
returns integer language plpgsql security definer set search_path = '' as $$
declare v uuid := private.current_account(); n integer;
begin
  n := private.revoke_all(v, auth.uid(), nullif(auth.jwt() ->> 'session_id', '')::uuid);
  perform private.audit('sessions_revoked', v, jsonb_build_object('count', n));
  return n;
end;
$$;

-- Konto löschen: alle Anmeldeidentitäten (E-Mail und Geräte) und alle Daten
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v uuid := private.current_account();
begin
  if (select a.role from public.accounts a where a.id = v) = 'owner'
     and (select count(*) from public.accounts a where a.role = 'owner') = 1 then
    raise exception 'Das letzte Owner-Konto kann nicht gelöscht werden.' using errcode = '42501';
  end if;
  delete from auth.users u where u.id in (select l.auth_user_id from private.auth_links l where l.account_id = v);
  delete from public.accounts where id = v;
end;
$$;

-- Datenexport um Kontodaten ergänzen
create or replace function public.export_my_data()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', a.id, 'username', a.username, 'role', a.role, 'created_at', a.created_at,
                                          'email', (select u.email from auth.users u where u.id = a.auth_user_id))
                  from public.accounts a where a.id = (select public.uid())),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select public.uid())),
    'settings', (select to_jsonb(s) from public.user_settings s where s.user_id = (select public.uid())),
    'folders', coalesce((select jsonb_agg(to_jsonb(f)) from public.folders f where f.user_id = (select public.uid())), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(to_jsonb(d)) from public.documents d where d.user_id = (select public.uid()) and not d.purged), '[]'::jsonb),
    'document_versions', coalesce((select jsonb_agg(to_jsonb(v)) from public.document_versions v where v.user_id = (select public.uid())), '[]'::jsonb),
    'handwritings', coalesce((select jsonb_agg(to_jsonb(h)) from public.handwritings h where h.user_id = (select public.uid())), '[]'::jsonb),
    'support_shares', coalesce((select jsonb_agg(to_jsonb(x)) from public.support_shares x where x.account_id = (select public.uid())), '[]'::jsonb),
    'access_log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'by_role', l.actor_role) order by l.at)
                              from private.audit_log l where l.target = (select public.uid())), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- Support-Freigabe einzelner Dokumente (zeitlich begrenzt, widerrufbar, protokolliert)
-- ---------------------------------------------------------------------------
create or replace function public.share_with_support(p_document uuid, p_hours integer, p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := private.current_account();
  v_id uuid;
begin
  if p_hours is null or p_hours < 1 or p_hours > 168 then
    raise exception 'Die Freigabe muss zwischen 1 Stunde und 7 Tagen liegen.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.documents d where d.id = p_document and d.user_id = v and not d.purged and d.deleted_at is null) then
    raise exception 'Dokument nicht gefunden' using errcode = '42501';
  end if;
  if (select count(*) from public.support_shares s where s.account_id = v and s.revoked_at is null and s.expires_at > now()) >= 5 then
    raise exception 'Höchstens 5 aktive Freigaben gleichzeitig.' using errcode = '22023';
  end if;
  insert into public.support_shares (account_id, document_id, note, expires_at)
  values (v, p_document, left(trim(coalesce(p_note, '')), 500), now() + make_interval(hours => p_hours))
  returning id into v_id;
  perform private.audit('support_share_created', v, jsonb_build_object('share', v_id, 'hours', p_hours));
  return v_id;
end;
$$;

create or replace function public.revoke_support_share(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := private.current_account();
begin
  update public.support_shares set revoked_at = now() where id = p_id and account_id = v and revoked_at is null;
  if found then
    perform private.audit('support_share_revoked', v, jsonb_build_object('share', p_id));
  end if;
end;
$$;

create or replace function public.my_access_log(p_limit integer default 50)
returns table (at timestamptz, action text, by_role text)
language sql stable security definer set search_path = '' as $$
  select l.at, l.action, l.actor_role from private.audit_log l
   where l.target = (select public.uid()) order by l.at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

create or replace function public.support_list_shares()
returns table (id uuid, username text, note text, created_at timestamptz, expires_at timestamptz, opened integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_staff('support');
  return query
    select s.id, a.username, s.note, s.created_at, s.expires_at,
           (select count(*)::integer from private.audit_log l where l.action = 'support_document_opened' and l.details ->> 'share' = s.id::text)
      from public.support_shares s join public.accounts a on a.id = s.account_id
     where s.revoked_at is null and s.expires_at > now()
     order by s.created_at desc;
end;
$$;

create or replace function public.support_open_share(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.support_shares;
  d public.documents;
begin
  perform private.assert_staff('support');
  select * into s from public.support_shares where id = p_id and revoked_at is null and expires_at > now();
  if not found then
    raise exception 'Freigabe abgelaufen oder widerrufen' using errcode = '42501';
  end if;
  select * into d from public.documents where id = s.document_id;
  perform private.audit('support_document_opened', s.account_id, jsonb_build_object('share', s.id));
  return jsonb_build_object('title', d.title, 'body', d.body, 'settings', d.settings, 'updated_at', d.updated_at, 'expires_at', s.expires_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Verwaltung (Owner/Admin/Support) – keine Dokumentinhalte, nur echte Zahlen
-- ---------------------------------------------------------------------------
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_staff('support');
  return jsonb_build_object(
    'users_total', (select count(*) from public.accounts),
    'users_email', (select count(*) from public.accounts where auth_user_id is not null),
    'users_username_only', (select count(*) from public.accounts where auth_user_id is null),
    'users_confirmed', (select count(*) from public.accounts a join auth.users u on u.id = a.auth_user_id where u.email_confirmed_at is not null),
    'users_new_7d', (select count(*) from public.accounts where created_at > now() - interval '7 days'),
    'active_1d', (select count(*) from public.accounts a left join auth.users u on u.id = a.auth_user_id
                   where greatest(a.last_seen_at, u.last_sign_in_at) > now() - interval '1 day'),
    'active_7d', (select count(*) from public.accounts a left join auth.users u on u.id = a.auth_user_id
                   where greatest(a.last_seen_at, u.last_sign_in_at) > now() - interval '7 days'),
    'active_30d', (select count(*) from public.accounts a left join auth.users u on u.id = a.auth_user_id
                   where greatest(a.last_seen_at, u.last_sign_in_at) > now() - interval '30 days'),
    'banned', (select count(*) from public.accounts where banned_until > now()),
    'staff', (select count(*) from public.accounts where role <> 'user'),
    'devices', (select count(*) from private.auth_links where kind = 'device'),
    'documents_total', (select count(*) from public.documents where not purged and deleted_at is null),
    'documents_changed_7d', (select count(*) from public.documents where updated_at > now() - interval '7 days'),
    'handwritings_total', (select count(*) from public.handwritings where deleted_at is null),
    'errors_24h', (select count(*) from public.error_reports where created_at > now() - interval '1 day'),
    'feedback_open', (select count(*) from public.feedback where not handled),
    'support_shares_active', (select count(*) from public.support_shares where revoked_at is null and expires_at > now())
  );
end;
$$;

create or replace function private.mask_email(e text) returns text language sql immutable set search_path = '' as $$
  select case when e is null then null else left(split_part(e, '@', 1), 1) || '•••@' || split_part(e, '@', 2) end
$$;

create or replace function public.admin_list_users(p_query text default '', p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, username text, display_name text, email text, email_confirmed boolean, role text, created_at timestamptz,
               last_seen_at timestamptz, banned_until timestamptz, ban_reason text, documents integer, devices integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  r text := private.assert_staff('support');
  q text := lower(trim(coalesce(p_query, '')));
begin
  return query
    select a.id, a.username, coalesce(p.display_name, ''),
           case when private.rank(r) >= 2 then u.email else private.mask_email(u.email) end,
           u.email_confirmed_at is not null, a.role, a.created_at, greatest(a.last_seen_at, u.last_sign_in_at),
           a.banned_until, a.ban_reason,
           (select count(*)::integer from public.documents d where d.user_id = a.id and not d.purged and d.deleted_at is null),
           (select count(*)::integer from private.auth_links l where l.account_id = a.id and l.kind = 'device')
      from public.accounts a
      left join public.profiles p on p.id = a.id
      left join auth.users u on u.id = a.auth_user_id
     where q = '' or a.username like '%' || q || '%' or lower(coalesce(p.display_name, '')) like '%' || q || '%'
        or (private.rank(r) >= 2 and lower(coalesce(u.email, '')) like '%' || q || '%') or a.id::text = q
     order by a.created_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.admin_set_role(p_account uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.accounts;
begin
  perform private.assert_staff('owner');
  if p_role not in ('owner', 'admin', 'support', 'user') then
    raise exception 'Unbekannte Rolle' using errcode = '22023';
  end if;
  select * into t from public.accounts where id = p_account;
  if not found then
    raise exception 'Konto nicht gefunden' using errcode = '22023';
  end if;
  if t.role = 'owner' and p_role <> 'owner' and (select count(*) from public.accounts where role = 'owner') = 1 then
    raise exception 'Es muss mindestens ein Owner-Konto bestehen bleiben.' using errcode = '42501';
  end if;
  if p_role <> 'user' and not exists (select 1 from auth.users u where u.id = t.auth_user_id and u.email_confirmed_at is not null) then
    raise exception 'Verwaltungsrollen erfordern eine bestätigte E-Mail-Adresse.' using errcode = '22023';
  end if;
  update public.accounts set role = p_role where id = p_account;
  perform private.audit('role_changed', p_account, jsonb_build_object('from', t.role, 'to', p_role));
end;
$$;

create or replace function public.admin_ban(p_account uuid, p_until timestamptz, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  r text := private.assert_staff('admin');
  t public.accounts;
begin
  select * into t from public.accounts where id = p_account;
  if not found then
    raise exception 'Konto nicht gefunden' using errcode = '22023';
  end if;
  if t.id = public.uid() or private.rank(t.role) >= private.rank(r) then
    raise exception 'Dieses Konto kann nicht gesperrt werden.' using errcode = '42501';
  end if;
  if p_until is null or p_until <= now() then
    raise exception 'Ungültiges Ende der Sperre' using errcode = '22023';
  end if;
  update public.accounts set banned_until = p_until, ban_reason = left(trim(coalesce(p_reason, '')), 300) where id = p_account;
  perform private.revoke_all(p_account, null, null);
  perform private.audit('account_banned', p_account, jsonb_build_object('until', p_until, 'reason', left(coalesce(p_reason, ''), 300)));
end;
$$;

create or replace function public.admin_unban(p_account uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_staff('admin');
  update public.accounts set banned_until = null, ban_reason = null where id = p_account;
  perform private.audit('account_unbanned', p_account);
end;
$$;

create or replace function public.admin_revoke_sessions(p_account uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r text := private.assert_staff('admin');
  n integer;
begin
  if (select private.rank(a.role) from public.accounts a where a.id = p_account) >= private.rank(r) and p_account <> public.uid() then
    raise exception 'Keine Berechtigung für dieses Konto' using errcode = '42501';
  end if;
  n := private.revoke_all(p_account, null, null);
  perform private.audit('sessions_revoked_by_staff', p_account, jsonb_build_object('count', n));
  return n;
end;
$$;

create or replace function public.admin_list_audit(p_limit integer default 100, p_before bigint default null)
returns table (id bigint, at timestamptz, actor_username text, actor_role text, action text, target_username text, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_staff('admin');
  return query
    select l.id, l.at, ac.username, l.actor_role, l.action, tg.username, l.details
      from private.audit_log l
      left join public.accounts ac on ac.id = l.actor
      left join public.accounts tg on tg.id = l.target
     where p_before is null or l.id < p_before
     order by l.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

create or replace function public.admin_system_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_staff('admin');
  return jsonb_build_object(
    'db_time', now(),
    'postgres', current_setting('server_version'),
    'schema_version', (select c.value from public.app_config c where c.key = 'schema_version'),
    'sessions_24h', (select count(*) from auth.sessions s where coalesce(s.updated_at, s.created_at) > now() - interval '1 day'),
    'devices_unlinked', (select count(*) from auth.users u where coalesce(u.is_anonymous, false)
                           and not exists (select 1 from private.auth_links l where l.auth_user_id = u.id)),
    'rate_limited_keys', (select count(*) from private.limits where window_start > now() - interval '1 hour' and hits > 10),
    'errors_1h', (select count(*) from public.error_reports where created_at > now() - interval '1 hour'),
    'last_error_at', (select max(created_at) from public.error_reports),
    'database_bytes', pg_database_size(current_database())
  );
end;
$$;

-- Supportanfragen und Fehlerberichte: auch für die Support-Rolle
create or replace function public.admin_list_feedback(p_limit integer default 50)
returns table (id bigint, message text, app_version text, created_at timestamptz, handled boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_staff('support');
  return query select f.id, f.message, f.app_version, f.created_at, f.handled
    from public.feedback f order by f.handled, f.created_at desc limit least(greatest(p_limit, 1), 200);
end;
$$;
create or replace function public.admin_mark_feedback(p_id bigint, p_handled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_staff('support');
  update public.feedback set handled = p_handled where id = p_id;
  perform private.audit('feedback_marked', null, jsonb_build_object('id', p_id, 'handled', p_handled));
end;
$$;
create or replace function public.admin_list_errors(p_limit integer default 50)
returns setof public.error_reports
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_staff('support');
  return query select e.id, null::uuid, e.message, e.stack, e.app_version, e.user_agent, e.route, e.created_at
    from public.error_reports e order by e.created_at desc limit least(greatest(p_limit, 1), 200);
end;
$$;

create or replace function public.admin_set_flag(p_key text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_staff('admin');
  update public.feature_flags set enabled = p_enabled, updated_at = now() where key = p_key;
  if not found then
    raise exception 'Unbekannter Schalter' using errcode = '22023';
  end if;
  perform private.audit('flag_changed', null, jsonb_build_object('key', p_key, 'enabled', p_enabled));
end;
$$;

create or replace function public.admin_set_config(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_staff('admin');
  if p_key not in ('maintenance', 'hidden_fonts', 'announcement', 'seasonal', 'intro') then
    raise exception 'Unbekannter Schlüssel' using errcode = '22023';
  end if;
  if p_key = 'maintenance' and (jsonb_typeof(p_value -> 'enabled') is distinct from 'boolean' or char_length(coalesce(p_value ->> 'message', '')) > 500) then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  if p_key = 'hidden_fonts' and (jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 200) then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  if p_key = 'announcement' and (char_length(coalesce(p_value ->> 'text', '')) > 300 or coalesce(p_value ->> 'level', 'info') not in ('info', 'warning')) then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  if p_key = 'seasonal' and coalesce(p_value ->> 'mode', '') not in ('auto', 'on', 'off') then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  if p_key = 'intro' and coalesce(p_value ->> 'mode', '') not in ('auto', 'full', 'short', 'off') then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  insert into public.app_config (key, value, updated_at) values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform private.audit('config_changed', null, jsonb_build_object('key', p_key, 'value', p_value));
end;
$$;

insert into public.app_config (key, value) values
  ('seasonal', '{"mode": "auto"}'::jsonb),
  ('intro', '{"mode": "auto"}'::jsonb),
  ('schema_version', '"3"'::jsonb)
on conflict (key) do nothing;
update public.app_config set value = '"3"'::jsonb where key = 'schema_version';

-- ---------------------------------------------------------------------------
-- Aufräumen (täglich per pg_cron, siehe DEPLOYMENT.md)
-- ---------------------------------------------------------------------------
create or replace function private.purge_stale()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a integer; b integer; c integer;
begin
  -- unverknüpfte Gerätesitzungen älter als 1 Tag
  delete from auth.users u where coalesce(u.is_anonymous, false) and u.created_at < now() - interval '1 day'
     and not exists (select 1 from private.auth_links l where l.auth_user_id = u.id);
  get diagnostics a = row_count;
  -- nie bestätigte E-Mail-Registrierungen älter als 7 Tage (gibt Benutzernamen frei)
  delete from auth.users u where not coalesce(u.is_anonymous, false) and u.email_confirmed_at is null
     and u.created_at < now() - interval '7 days';
  get diagnostics b = row_count;
  delete from private.limits where window_start < now() - interval '2 days';
  delete from public.support_shares where expires_at < now() - interval '90 days';
  delete from private.audit_log where at < now() - interval '400 days';
  get diagnostics c = row_count;
  return jsonb_build_object('devices', a, 'unconfirmed', b, 'audit', c);
end;
$$;

-- ---------------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'me()', 'register_username(text, text, text)', 'login_username(text, text)', 'recover_with_code(text, text, text)',
    'change_password(text, text)', 'regenerate_recovery_code(text)', 'set_username(text)', 'begin_add_email(text)',
    'logout_device()', 'list_my_sessions()', 'revoke_my_session(uuid)', 'revoke_other_sessions()', 'delete_my_account()',
    'export_my_data()', 'share_with_support(uuid, integer, text)', 'revoke_support_share(uuid)', 'my_access_log(integer)',
    'support_list_shares()', 'support_open_share(uuid)', 'admin_stats()', 'admin_list_users(text, integer, integer)',
    'admin_set_role(uuid, text)', 'admin_ban(uuid, timestamptz, text)', 'admin_unban(uuid)', 'admin_revoke_sessions(uuid)',
    'admin_list_audit(integer, bigint)', 'admin_system_status()', 'admin_list_feedback(integer)', 'admin_mark_feedback(bigint, boolean)',
    'admin_list_errors(integer)', 'admin_set_flag(text, boolean)', 'admin_set_config(text, jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.handle_auth_user_update() from public, anon, authenticated;
-- private Funktionen sind nur für den Eigentümer (security definer) erreichbar
revoke all on all functions in schema private from public;
revoke all on all tables in schema private from public;

-- Ankündigung „Scriptavelle AI“ (nur Hinweis + Demo, keine KI-Anfragen) zentral ein-/ausschaltbar
insert into public.feature_flags (key, enabled, description) values
  ('ai_teaser', true, 'Ankündigung „Scriptavelle AI – Demnächst verfügbar“ anzeigen')
on conflict (key) do nothing;

commit;
