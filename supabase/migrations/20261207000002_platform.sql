-- Scriptavelle – Plattform-Update
-- Unterordner, Ordnerfarben und -symbole, Sortierung per Drag-and-drop,
-- angeheftete Dokumente, Profilbilder (privater Storage-Bucket).
-- Auf ein bestehendes Projekt nach 20261206000001_init.sql anwenden.

-- ---------------------------------------------------------------------------
-- Ordner: Hierarchie, Farbe, Symbol, Reihenfolge
-- ---------------------------------------------------------------------------

alter table public.folders
  add column if not exists parent_id uuid references public.folders (id) on delete set null,
  add column if not exists color text not null default 'ink' check (color ~ '^[a-z]{2,12}$'),
  add column if not exists icon text not null default 'folder' check (icon ~ '^[a-z0-9-]{2,20}$'),
  add column if not exists position double precision;

-- Übergeordneter Ordner muss demselben Konto gehören; keine Kreise, höchstens 8 Ebenen.
create or replace function public.tg_folders_parent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cur uuid := new.parent_id;
  depth integer := 0;
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'Ein Ordner kann nicht in sich selbst liegen' using errcode = '22023';
  end if;
  if not exists (select 1 from public.folders f where f.id = new.parent_id and f.user_id = new.user_id) then
    -- fremder oder unbekannter Ordner: auf oberste Ebene legen statt abzulehnen (Sync-freundlich)
    new.parent_id := null;
    return new;
  end if;
  while cur is not null loop
    depth := depth + 1;
    if cur = new.id or depth > 8 then
      raise exception 'Ungültige Ordnerverschachtelung' using errcode = '22023';
    end if;
    select f.parent_id into cur from public.folders f where f.id = cur;
  end loop;
  return new;
end;
$$;
drop trigger if exists folders_parent on public.folders;
create trigger folders_parent before insert or update of parent_id on public.folders for each row execute function public.tg_folders_parent();

-- ---------------------------------------------------------------------------
-- Dokumente: anheften, Reihenfolge
-- ---------------------------------------------------------------------------

alter table public.documents
  add column if not exists pinned boolean not null default false,
  add column if not exists position double precision;

-- save_document um die neuen Felder erweitern (alte Signatur entfernen, damit
-- PostgREST eindeutig auflösen kann)
drop function if exists public.save_document(uuid, integer, text, text, jsonb, uuid, boolean, boolean, integer, timestamptz, timestamptz, boolean, boolean);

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
  p_snapshot boolean default false,
  p_pinned boolean default false,
  p_position double precision default null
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
  purge boolean := coalesce(p_purged, false);
begin
  if uid is null then
    raise exception 'Anmeldung erforderlich' using errcode = '42501';
  end if;
  if fid is not null and not exists (select 1 from public.folders f where f.id = fid and f.user_id = uid) then
    fid := null;
  end if;

  select * into cur from public.documents d where d.id = p_id for update;
  if not found then
    if exists (select 1 from public.documents d where d.id = p_id) then
      raise exception 'Kein Zugriff' using errcode = '42501';
    end if;
    insert into public.documents (id, user_id, folder_id, title, body, settings, title_locked, favorite, current_page, deleted_at, client_created_at, purged, pinned, position)
    values (p_id, uid, fid, left(coalesce(p_title, ''), 200), coalesce(p_body, ''), coalesce(p_settings, '{}'::jsonb),
            coalesce(p_title_locked, false), coalesce(p_favorite, false), greatest(0, least(coalesce(p_current_page, 0), 10000)),
            p_deleted_at, p_client_created_at, purge, coalesce(p_pinned, false), p_position)
    returning * into res;
    return jsonb_build_object('status', 'ok', 'version', res.version, 'updated_at', res.updated_at);
  end if;

  if cur.version <> p_base_version and not purge then
    return jsonb_build_object('status', 'conflict', 'remote', to_jsonb(cur));
  end if;

  if p_snapshot then
    perform set_config('scriptavelle.force_snapshot', 'on', true);
  end if;

  update public.documents d set
    folder_id = fid,
    title = case when purge then '' else left(coalesce(p_title, ''), 200) end,
    body = case when purge then '' else coalesce(p_body, '') end,
    settings = case when purge then '{}'::jsonb else coalesce(p_settings, '{}'::jsonb) end,
    title_locked = coalesce(p_title_locked, false),
    favorite = coalesce(p_favorite, false),
    current_page = greatest(0, least(coalesce(p_current_page, 0), 10000)),
    deleted_at = p_deleted_at,
    purged = purge,
    pinned = case when purge then false else coalesce(p_pinned, false) end,
    position = p_position
  where d.id = p_id
  returning * into res;

  perform set_config('scriptavelle.force_snapshot', 'off', true);
  return jsonb_build_object('status', 'ok', 'version', res.version, 'updated_at', res.updated_at);
end;
$$;
revoke all on function public.save_document(uuid, integer, text, text, jsonb, uuid, boolean, boolean, integer, timestamptz, timestamptz, boolean, boolean, boolean, double precision) from public, anon;
grant execute on function public.save_document(uuid, integer, text, text, jsonb, uuid, boolean, boolean, integer, timestamptz, timestamptz, boolean, boolean, boolean, double precision) to authenticated;

-- ---------------------------------------------------------------------------
-- Profilbild (privat, nur für das eigene Konto lesbar)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists avatar_path text check (avatar_path is null or (char_length(avatar_path) <= 200 and avatar_path ~ '^[0-9a-f-]{36}/[a-z0-9._-]{1,60}$'));

-- Pfad muss im eigenen Ordner liegen
create or replace function public.tg_profiles_avatar()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.avatar_path is not null and split_part(new.avatar_path, '/', 1) <> new.id::text then
    raise exception 'Ungültiger Bildpfad' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_avatar on public.profiles;
create trigger profiles_avatar before insert or update of avatar_path on public.profiles for each row execute function public.tg_profiles_avatar();

grant update (display_name, avatar_path) on public.profiles to authenticated;

-- Bucket: privat, höchstens 1 MB, nur Bilder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Zugriff nur auf den eigenen Ordner <user-id>/…
drop policy if exists avatars_select_own on storage.objects;
drop policy if exists avatars_insert_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;
drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
