-- Scriptavelle – Grundschema
-- Läuft auf einem Supabase-Projekt (Postgres 15+). Setzt die von Supabase
-- bereitgestellten Schemas/Rollen voraus: auth.users, auth.uid(),
-- Rollen anon, authenticated, service_role.
--
-- Grundsätze:
--  * Jede Tabelle hat Row Level Security. Nutzer sehen und ändern nur eigene Zeilen.
--  * Administratoren haben KEINEN Zugriff auf Dokumentinhalte, Handschriften
--    oder Einstellungen anderer Nutzer – nur auf Zählwerte über RPCs.
--  * Größen- und Mengenbegrenzungen werden in der Datenbank erzwungen.
--  * Datensparsam: kein Geburtsdatum, keine Klasse/Schule, kein Klarname nötig.

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------------

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- keine Policies: nur über is_admin() / service_role erreichbar
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Versionszähler und Zeitstempel bei jeder Änderung; Besitzer unveränderlich
create or replace function public.tg_bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();
  else
    if new.user_id is distinct from old.user_id then
      raise exception 'Besitzer kann nicht geändert werden' using errcode = '42501';
    end if;
    new.version := old.version + 1;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- einfache Ratenbegrenzung pro Nutzer und Zweck (Zeitfenster in Sekunden)
create table public.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (user_id, bucket)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.hit_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r public.rate_limits;
begin
  if uid is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  insert into public.rate_limits as rl (user_id, bucket, window_start, hits)
  values (uid, p_bucket, now(), 1)
  on conflict (user_id, bucket) do update
    set hits = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then 1 else rl.hits + 1 end,
        window_start = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then now() else rl.window_start end
  returning * into r;
  if r.hits > p_max then
    raise exception 'Zu viele Anfragen – bitte später erneut versuchen' using errcode = 'P0429';
  end if;
end;
$$;
revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profile
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;

create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
grant select, update (display_name) on public.profiles to authenticated;

create or replace function public.tg_profiles_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger profiles_touch before update on public.profiles for each row execute function public.tg_profiles_touch();

-- Profil beim Registrieren anlegen
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(trim(new.raw_user_meta_data ->> 'display_name'), ''), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Ordner
-- ---------------------------------------------------------------------------

create table public.folders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index folders_user_updated on public.folders (user_id, updated_at);
alter table public.folders enable row level security;
revoke all on public.folders from anon, authenticated;
create policy folders_own on public.folders for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.folders to authenticated;
create trigger folders_version before insert or update on public.folders for each row execute function public.tg_bump_version();

-- ---------------------------------------------------------------------------
-- Dokumente
-- ---------------------------------------------------------------------------

create table public.documents (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete set null,
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (octet_length(body) <= 1000000),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 65536),
  title_locked boolean not null default false,
  favorite boolean not null default false,
  current_page integer not null default 0 check (current_page between 0 and 10000),
  version integer not null default 1,
  client_created_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- endgültig gelöscht: Inhalt geleert, Zeile bleibt als Löschmarke für andere Geräte
  purged boolean not null default false
);
create index documents_user_updated on public.documents (user_id, updated_at);
alter table public.documents enable row level security;
revoke all on public.documents from anon, authenticated;
create policy documents_own on public.documents for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.documents to authenticated;
create trigger documents_version before insert or update on public.documents for each row execute function public.tg_bump_version();

-- Mengenbegrenzung
create or replace function public.tg_documents_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.documents d where d.user_id = new.user_id) >= 5000 then
    raise exception 'Höchstzahl an Dokumenten erreicht' using errcode = 'P0413';
  end if;
  return new;
end;
$$;
create trigger documents_quota before insert on public.documents for each row execute function public.tg_documents_quota();

create or replace function public.tg_folders_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.folders f where f.user_id = new.user_id) >= 500 then
    raise exception 'Höchstzahl an Ordnern erreicht' using errcode = 'P0413';
  end if;
  return new;
end;
$$;
create trigger folders_quota before insert on public.folders for each row execute function public.tg_folders_quota();

-- ---------------------------------------------------------------------------
-- Versionsverlauf
-- ---------------------------------------------------------------------------

create table public.document_versions (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version integer not null,
  title text not null,
  body text not null,
  settings jsonb not null,
  created_at timestamptz not null default now()
);
create index document_versions_doc on public.document_versions (document_id, created_at desc);
alter table public.document_versions enable row level security;
revoke all on public.document_versions from anon, authenticated;
create policy document_versions_select_own on public.document_versions for select to authenticated using (user_id = auth.uid());
grant select on public.document_versions to authenticated;

-- Vor einer inhaltlichen Änderung den alten Stand sichern: höchstens alle
-- 10 Minuten (oder erzwungen beim Wiederherstellen), maximal 50 Stände je Dokument.
create or replace function public.tg_documents_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_at timestamptz;
  forced boolean := coalesce(current_setting('scriptavelle.force_snapshot', true), '') = 'on';
begin
  if old.purged or old.body = '' or (new.body = old.body and new.title = old.title and new.settings = old.settings) then
    return new;
  end if;
  select max(created_at) into last_at from public.document_versions where document_id = old.id;
  if forced or last_at is null or last_at < now() - interval '10 minutes' then
    insert into public.document_versions (document_id, user_id, version, title, body, settings)
    values (old.id, old.user_id, old.version, old.title, old.body, old.settings);
    delete from public.document_versions v
    where v.document_id = old.id
      and v.id not in (select id from public.document_versions where document_id = old.id order by created_at desc, id desc limit 50);
  end if;
  return new;
end;
$$;
create trigger documents_snapshot before update on public.documents for each row execute function public.tg_documents_snapshot();

-- Endgültig gelöschte Dokumente: Verlauf entfernen
create or replace function public.tg_documents_purge_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.purged and not old.purged then
    delete from public.document_versions where document_id = new.id;
  end if;
  return new;
end;
$$;
create trigger documents_purge_history after update on public.documents for each row execute function public.tg_documents_purge_history();

-- Speichern mit Konfliktprüfung. p_base_version = Version, auf der die
-- lokale Änderung beruht (0 = neu). Antwort: {"status":"ok","version":n,"updated_at":…}
-- oder {"status":"conflict","remote":{…}} ohne etwas zu überschreiben.
create or replace function public.save_document(
  p_id uuid,
  p_base_version integer,
  p_title text,
  p_body text,
  p_settings jsonb,
  p_folder_id uuid,
  p_title_locked boolean,
  p_favorite boolean,
  p_current_page integer,
  p_deleted_at timestamptz,
  p_client_created_at timestamptz,
  p_purged boolean default false,
  p_snapshot boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cur public.documents;
  res public.documents;
  fid uuid := p_folder_id;
begin
  if uid is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  -- unbekannter/fremder Ordner -> ohne Ordner
  if fid is not null and not exists (select 1 from public.folders f where f.id = fid and f.user_id = uid) then
    fid := null;
  end if;

  select * into cur from public.documents d where d.id = p_id for update;
  if not found then
    if exists (select 1 from public.documents d where d.id = p_id) then
      raise exception 'Kein Zugriff' using errcode = '42501';
    end if;
    insert into public.documents (id, user_id, folder_id, title, body, settings, title_locked, favorite, current_page, deleted_at, client_created_at, purged)
    values (p_id, uid, fid, left(coalesce(p_title, ''), 200), coalesce(p_body, ''), coalesce(p_settings, '{}'::jsonb),
            coalesce(p_title_locked, false), coalesce(p_favorite, false), greatest(0, least(coalesce(p_current_page, 0), 10000)),
            p_deleted_at, p_client_created_at, coalesce(p_purged, false))
    returning * into res;
    return jsonb_build_object('status', 'ok', 'version', res.version, 'updated_at', res.updated_at);
  end if;

  if cur.version <> p_base_version and not coalesce(p_purged, false) then
    return jsonb_build_object('status', 'conflict', 'remote', to_jsonb(cur));
  end if;

  if p_snapshot then
    perform set_config('scriptavelle.force_snapshot', 'on', true);
  end if;

  update public.documents d set
    folder_id = fid,
    title = case when coalesce(p_purged, false) then '' else left(coalesce(p_title, ''), 200) end,
    body = case when coalesce(p_purged, false) then '' else coalesce(p_body, '') end,
    settings = case when coalesce(p_purged, false) then '{}'::jsonb else coalesce(p_settings, '{}'::jsonb) end,
    title_locked = coalesce(p_title_locked, false),
    favorite = coalesce(p_favorite, false),
    current_page = greatest(0, least(coalesce(p_current_page, 0), 10000)),
    deleted_at = p_deleted_at,
    purged = coalesce(p_purged, false)
  where d.id = p_id
  returning * into res;

  perform set_config('scriptavelle.force_snapshot', 'off', true);
  return jsonb_build_object('status', 'ok', 'version', res.version, 'updated_at', res.updated_at);
end;
$$;
revoke all on function public.save_document(uuid, integer, text, text, jsonb, uuid, boolean, boolean, integer, timestamptz, timestamptz, boolean, boolean) from public, anon;
grant execute on function public.save_document(uuid, integer, text, text, jsonb, uuid, boolean, boolean, integer, timestamptz, timestamptz, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Einstellungen (Favoriten, Presets, Papiervorlagen, Darstellung …)
-- ---------------------------------------------------------------------------

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object' and pg_column_size(prefs) <= 262144),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
revoke all on public.user_settings from anon, authenticated;
create policy user_settings_own on public.user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.user_settings to authenticated;
create trigger user_settings_version before insert or update on public.user_settings for each row execute function public.tg_bump_version();

create or replace function public.save_settings(p_base_version integer, p_prefs jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cur public.user_settings;
  res public.user_settings;
begin
  if uid is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  select * into cur from public.user_settings s where s.user_id = uid for update;
  if not found then
    insert into public.user_settings (user_id, prefs) values (uid, p_prefs) returning * into res;
  elsif cur.version <> p_base_version then
    return jsonb_build_object('status', 'conflict', 'remote', to_jsonb(cur));
  else
    update public.user_settings s set prefs = p_prefs where s.user_id = uid returning * into res;
  end if;
  return jsonb_build_object('status', 'ok', 'version', res.version, 'updated_at', res.updated_at);
end;
$$;
revoke all on function public.save_settings(integer, jsonb) from public, anon;
grant execute on function public.save_settings(integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Eigene Handschriften (gezeichnet oder eingescannt)
-- ---------------------------------------------------------------------------

create table public.handwritings (
  id text primary key check (char_length(id) <= 80),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  source text not null default 'drawn' check (source in ('drawn', 'scan')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 3145728),
  -- Bestätigung: eigene Handschrift bzw. Einwilligung der schreibenden Person, keine Unterschrift
  consent_at timestamptz not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index handwritings_user_updated on public.handwritings (user_id, updated_at);
alter table public.handwritings enable row level security;
revoke all on public.handwritings from anon, authenticated;
create policy handwritings_own on public.handwritings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.handwritings to authenticated;
create trigger handwritings_version before insert or update on public.handwritings for each row execute function public.tg_bump_version();

create or replace function public.tg_handwritings_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.handwritings h where h.user_id = new.user_id) >= 30 then
    raise exception 'Höchstzahl an eigenen Handschriften erreicht' using errcode = 'P0413';
  end if;
  return new;
end;
$$;
create trigger handwritings_quota before insert on public.handwritings for each row execute function public.tg_handwritings_quota();

-- ---------------------------------------------------------------------------
-- Rückmeldungen und Fehlerberichte (nur schreiben; lesen nur Admins per RPC)
-- ---------------------------------------------------------------------------

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  message text not null check (char_length(message) between 1 and 4000),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now(),
  handled boolean not null default false
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create table public.error_reports (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  message text not null check (char_length(message) <= 2000),
  stack text check (char_length(stack) <= 8000),
  app_version text check (char_length(app_version) <= 40),
  user_agent text check (char_length(user_agent) <= 300),
  route text check (char_length(route) <= 80),
  created_at timestamptz not null default now()
);
create index error_reports_created on public.error_reports (created_at desc);
alter table public.error_reports enable row level security;
revoke all on public.error_reports from anon, authenticated;

create or replace function public.send_feedback(p_message text, p_app_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.hit_rate_limit('feedback', 5, 3600);
  if char_length(trim(coalesce(p_message, ''))) = 0 then
    raise exception 'Leere Nachricht' using errcode = '22023';
  end if;
  insert into public.feedback (user_id, message, app_version)
  values (auth.uid(), left(trim(p_message), 4000), left(p_app_version, 40));
end;
$$;
revoke all on function public.send_feedback(text, text) from public, anon;
grant execute on function public.send_feedback(text, text) to authenticated;

create or replace function public.report_error(p_message text, p_stack text, p_app_version text, p_user_agent text, p_route text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.hit_rate_limit('error', 30, 3600);
  insert into public.error_reports (user_id, message, stack, app_version, user_agent, route)
  values (auth.uid(), left(coalesce(p_message, ''), 2000), left(p_stack, 8000), left(p_app_version, 40), left(p_user_agent, 300), left(p_route, 80));
end;
$$;
revoke all on function public.report_error(text, text, text, text, text) from public, anon;
grant execute on function public.report_error(text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Öffentliche Konfiguration: Funktionsschalter, Wartungsmodus, Schriftverwaltung
-- ---------------------------------------------------------------------------

create table public.feature_flags (
  key text primary key check (key ~ '^[a-z0-9_]{1,40}$'),
  enabled boolean not null default true,
  description text not null default '' check (char_length(description) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.feature_flags enable row level security;
revoke all on public.feature_flags from anon, authenticated;
create policy feature_flags_read on public.feature_flags for select to anon, authenticated using (true);
grant select on public.feature_flags to anon, authenticated;

create table public.app_config (
  key text primary key check (key ~ '^[a-z0-9_]{1,40}$'),
  value jsonb not null check (pg_column_size(value) <= 16384),
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
create policy app_config_read on public.app_config for select to anon, authenticated using (true);
grant select on public.app_config to anon, authenticated;

insert into public.feature_flags (key, enabled, description) values
  ('signup', true, 'Neue Konten können registriert werden'),
  ('template_scan', true, 'Handschrift aus Vorlage scannen'),
  ('handwriting_creator', true, 'Eigene Handschrift am Gerät zeichnen'),
  ('feedback', true, 'Rückmeldungen aus der App senden'),
  ('font_import', true, 'Eigene Schriftdateien (TTF/OTF) importieren');

insert into public.app_config (key, value) values
  ('maintenance', '{"enabled": false, "message": ""}'::jsonb),
  ('hidden_fonts', '[]'::jsonb),
  ('announcement', '{"text": ""}'::jsonb);

-- ---------------------------------------------------------------------------
-- Konto: Datenexport und Löschung
-- ---------------------------------------------------------------------------

create or replace function public.export_my_data()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'settings', (select to_jsonb(s) from public.user_settings s where s.user_id = auth.uid()),
    'folders', coalesce((select jsonb_agg(to_jsonb(f)) from public.folders f where f.user_id = auth.uid()), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(to_jsonb(d)) from public.documents d where d.user_id = auth.uid() and not d.purged), '[]'::jsonb),
    'document_versions', coalesce((select jsonb_agg(to_jsonb(v)) from public.document_versions v where v.user_id = auth.uid()), '[]'::jsonb),
    'handwritings', coalesce((select jsonb_agg(to_jsonb(h)) from public.handwritings h where h.user_id = auth.uid()), '[]'::jsonb)
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- Löscht das eigene Konto mit allen Daten (Kaskade über auth.users).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Administration (nur Zählwerte und Betriebsdaten, keine Inhalte)
-- ---------------------------------------------------------------------------

create or replace function public.assert_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Nur für Administratoren' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.assert_admin() from public, anon, authenticated;

create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'users_total', (select count(*) from auth.users),
    'users_confirmed', (select count(*) from auth.users where email_confirmed_at is not null),
    'users_new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_1d', (select count(*) from auth.users where last_sign_in_at > now() - interval '1 day'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'active_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'documents_total', (select count(*) from public.documents where not purged and deleted_at is null),
    'documents_changed_7d', (select count(*) from public.documents where updated_at > now() - interval '7 days'),
    'handwritings_total', (select count(*) from public.handwritings where deleted_at is null),
    'errors_24h', (select count(*) from public.error_reports where created_at > now() - interval '1 day'),
    'feedback_open', (select count(*) from public.feedback where not handled)
  );
end;
$$;

create or replace function public.admin_list_errors(p_limit integer default 50)
returns setof public.error_reports
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  -- user_id wird nicht ausgegeben
  return query select e.id, null::uuid, e.message, e.stack, e.app_version, e.user_agent, e.route, e.created_at
    from public.error_reports e order by e.created_at desc limit least(greatest(p_limit, 1), 200);
end;
$$;

create or replace function public.admin_list_feedback(p_limit integer default 50)
returns table (id bigint, message text, app_version text, created_at timestamptz, handled boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query select f.id, f.message, f.app_version, f.created_at, f.handled
    from public.feedback f order by f.handled, f.created_at desc limit least(greatest(p_limit, 1), 200);
end;
$$;

create or replace function public.admin_mark_feedback(p_id bigint, p_handled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.feedback set handled = p_handled where id = p_id;
end;
$$;

create or replace function public.admin_set_flag(p_key text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.feature_flags set enabled = p_enabled, updated_at = now() where key = p_key;
  if not found then
    raise exception 'Unbekannter Schalter' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.admin_set_config(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_key not in ('maintenance', 'hidden_fonts', 'announcement') then
    raise exception 'Unbekannter Schlüssel' using errcode = '22023';
  end if;
  if p_key = 'maintenance' and (jsonb_typeof(p_value -> 'enabled') <> 'boolean' or char_length(coalesce(p_value ->> 'message', '')) > 500) then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  if p_key = 'hidden_fonts' and (jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 200) then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  if p_key = 'announcement' and char_length(coalesce(p_value ->> 'text', '')) > 300 then
    raise exception 'Ungültiger Wert' using errcode = '22023';
  end if;
  insert into public.app_config (key, value, updated_at) values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;

create or replace function public.admin_purge_errors(p_older_than_days integer default 30)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  perform public.assert_admin();
  delete from public.error_reports where created_at < now() - make_interval(days => greatest(p_older_than_days, 1));
  get diagnostics n = row_count;
  return n;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_stats()', 'admin_list_errors(integer)', 'admin_list_feedback(integer)', 'admin_mark_feedback(bigint, boolean)',
    'admin_set_flag(text, boolean)', 'admin_set_config(text, jsonb)', 'admin_purge_errors(integer)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

commit;
