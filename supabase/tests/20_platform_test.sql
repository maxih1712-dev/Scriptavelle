-- Datenbanktests zum Plattform-Update: Unterordner, Anheften, Profilbilder.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000d1', 'd@example.test', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'e@example.test', now());
insert into auth.sessions (id, user_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1');
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'session_id', u)::text, false);
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'TEST FEHLGESCHLAGEN: %', what; end if;
  raise notice 'ok – %', what;
end $$;
create or replace function pg_temp.fails(sql text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return true;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
set client_min_messages = notice;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into public.folders (id, name, color, icon) values ('d0000000-0000-0000-0000-000000000001', 'Schule', 'teal', 'book');
insert into public.folders (id, name, parent_id) values ('d0000000-0000-0000-0000-000000000002', 'Mathe', 'd0000000-0000-0000-0000-000000000001');
select pg_temp.check((select parent_id from public.folders where id = 'd0000000-0000-0000-0000-000000000002') = 'd0000000-0000-0000-0000-000000000001', 'Unterordner angelegt');
select pg_temp.check(pg_temp.fails($$update public.folders set parent_id = 'd0000000-0000-0000-0000-000000000002' where id = 'd0000000-0000-0000-0000-000000000001'$$), 'Ordnerkreis wird abgelehnt');
select pg_temp.check(pg_temp.fails($$insert into public.folders (id, name, color) values (gen_random_uuid(), 'x', 'Rot!')$$), 'Ungültige Farbe wird abgelehnt');
select pg_temp.check((select save_document('d1000000-0000-0000-0000-000000000001', 0, 'Mathe', 'x^2', '{"seed":42}', 'd0000000-0000-0000-0000-000000000002', false, false, 0, null, now(), false, false, true, 2.5) ->> 'status') = 'ok', 'Dokument mit Anheften und Position gespeichert');
select pg_temp.check((select pinned and position = 2.5 and settings ->> 'seed' = '42' from public.documents where id = 'd1000000-0000-0000-0000-000000000001'), 'Anheften, Position und Zufallswert gespeichert');

-- Nutzer E darf D's Ordner nicht als Elternordner verwenden
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
insert into public.folders (id, name, parent_id) values ('e0000000-0000-0000-0000-000000000001', 'Fremd', 'd0000000-0000-0000-0000-000000000001');
select pg_temp.check((select parent_id is null from public.folders where id = 'e0000000-0000-0000-0000-000000000001'), 'Fremder Elternordner wird ignoriert');
select pg_temp.check((select count(*) from public.folders) = 1, 'E sieht nur eigene Ordner');
select pg_temp.check((select count(*) from public.documents) = 0, 'E sieht keine fremden Dokumente');

-- Profilbilder: nur im eigenen Ordner
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000000d1/avatar.webp');
select pg_temp.check(pg_temp.fails($$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000000e1/avatar.webp')$$), 'Bild in fremden Ordner wird abgelehnt');
update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000000d1/avatar.webp' where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.check(pg_temp.fails($$update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000000e1/avatar.webp' where id = '00000000-0000-0000-0000-0000000000d1'$$), 'Fremder Bildpfad im Profil wird abgelehnt');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from storage.objects) = 0, 'E sieht D''s Profilbild nicht');
select pg_temp.check((select count(*) from public.profiles) = 1, 'E sieht nur das eigene Profil');
reset role;
\echo 'Plattform-Tests bestanden.'
