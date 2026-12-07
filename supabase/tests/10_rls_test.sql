-- Datenbanktests: Zeilenrechte, Konfliktprüfung, Versionsverlauf, Admin-Grenzen,
-- Ratenbegrenzung, Kontolöschung. Läuft mit `npm run test:db` gegen eine leere
-- lokale Postgres-Datenbank (siehe scripts/test-db.sh). Jeder Fehlschlag bricht ab.

\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- Testnutzer: A (normal), B (normal), C (Admin)
insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test', '{"display_name":"Anna"}', now(), now()),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test', '{}', now() - interval '10 days', now()),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test', '{}', now(), now());
-- Sitzungen (Sitzungs-ID = Nutzer-ID der Einfachheit halber) und Admin-Rolle
insert into auth.sessions (id, user_id) select id, id from auth.users;
update public.accounts set role = 'admin' where id = '00000000-0000-0000-0000-00000000000c';

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'session_id', u, 'aal', 'aal1')::text, false);
end $$;
create or replace function pg_temp.as_staff(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'session_id', u, 'aal', 'aal2')::text, false);
end $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'TEST FEHLGESCHLAGEN: %', what; end if;
  raise notice 'ok – %', what;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
set client_min_messages = notice;

-- Profil wurde automatisch angelegt
select pg_temp.check((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'Anna', 'Profil bei Registrierung angelegt');

-- ---------------------------------------------------------------- Nutzer A
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

insert into public.folders (id, name) values ('10000000-0000-0000-0000-000000000001', 'Mathe');
select pg_temp.check((select save_document('20000000-0000-0000-0000-000000000001', 0, 'Hausaufgabe', 'Text v1', '{"fontId":"x"}', '10000000-0000-0000-0000-000000000001', false, false, 0, null, now()) ->> 'status') = 'ok', 'A legt Dokument an');
select pg_temp.check((select version from public.documents where id = '20000000-0000-0000-0000-000000000001') = 1, 'Version startet bei 1');
select pg_temp.check((select save_document('20000000-0000-0000-0000-000000000001', 1, 'Hausaufgabe', 'Text v2', '{}', null, false, true, 2, null, null) ->> 'version')::int = 2, 'Speichern auf aktueller Version erhöht Version');
select pg_temp.check((select save_document('20000000-0000-0000-0000-000000000001', 1, 'Hausaufgabe', 'Text alt', '{}', null, false, false, 0, null, null) ->> 'status') = 'conflict', 'Veralteter Stand ergibt Konflikt');
select pg_temp.check((select body from public.documents where id = '20000000-0000-0000-0000-000000000001') = 'Text v2', 'Konflikt überschreibt nichts');
select pg_temp.check((select count(*) from public.document_versions where document_id = '20000000-0000-0000-0000-000000000001') = 1, 'Erster Stand im Verlauf gesichert');
-- innerhalb von 10 Minuten kein weiterer Stand, außer erzwungen
select save_document('20000000-0000-0000-0000-000000000001', 2, 'Hausaufgabe', 'Text v3', '{}', null, false, true, 0, null, null);
select pg_temp.check((select count(*) from public.document_versions where document_id = '20000000-0000-0000-0000-000000000001') = 1, 'Verlauf drosselt Zwischenstände');
select save_document('20000000-0000-0000-0000-000000000001', 3, 'Hausaufgabe', 'Text v4 (wiederhergestellt)', '{}', null, false, true, 0, null, null, false, true);
select pg_temp.check((select count(*) from public.document_versions where document_id = '20000000-0000-0000-0000-000000000001') = 2, 'Wiederherstellen sichert aktuellen Stand');
select pg_temp.check((select body from public.document_versions where document_id = '20000000-0000-0000-0000-000000000001' order by id desc limit 1) = 'Text v3', 'Gesicherter Stand ist der vorherige Inhalt');

-- Besitzer und Version lassen sich nicht manipulieren
do $$ begin
  update public.documents set user_id = '00000000-0000-0000-0000-00000000000b' where id = '20000000-0000-0000-0000-000000000001';
  raise exception 'TEST FEHLGESCHLAGEN: Besitzerwechsel möglich';
exception when insufficient_privilege or check_violation then raise notice 'ok – Besitzerwechsel verhindert';
end $$;
update public.documents set version = 999 where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select version from public.documents where id = '20000000-0000-0000-0000-000000000001') = 5, 'Version wird vom Server vergeben');

-- Verlauf kann nicht von Hand beschrieben werden
do $$ begin
  insert into public.document_versions (document_id, user_id, version, title, body, settings)
  values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 1, 'x', 'x', '{}');
  raise exception 'TEST FEHLGESCHLAGEN: Verlauf beschreibbar';
exception when insufficient_privilege then raise notice 'ok – Verlauf nur lesbar';
end $$;

-- Größenbegrenzung
do $$ begin
  perform save_document('20000000-0000-0000-0000-000000000009', 0, 't', repeat('x', 1000001), '{}', null, false, false, 0, null, null);
  raise exception 'TEST FEHLGESCHLAGEN: übergroßes Dokument angenommen';
exception when check_violation then raise notice 'ok – Dokumentgröße begrenzt';
end $$;

select pg_temp.check((select save_settings(0, '{"favoriteFonts":["a"]}') ->> 'status') = 'ok', 'Einstellungen speichern');
select pg_temp.check((select save_settings(0, '{"favoriteFonts":["b"]}') ->> 'status') = 'conflict', 'Einstellungen: Konflikt erkannt');
insert into public.handwritings (id, name, source, data, consent_at) values ('drawn:1', 'Meine Schrift', 'drawn', '{"glyphs":[]}', now());

-- Fehlerberichte/Rückmeldungen: schreiben ja, lesen nein
select public.report_error('Testfehler', null, '1.0.0', 'test', '/start');
select public.send_feedback('Tolle App', '1.0.0');
do $$ begin
  perform * from public.feedback;
  raise exception 'TEST FEHLGESCHLAGEN: Feedback lesbar';
exception when insufficient_privilege then raise notice 'ok – Rückmeldungen für Nutzer nicht lesbar';
end $$;
-- Ratenbegrenzung: 5 Rückmeldungen pro Stunde
do $$ begin
  perform public.send_feedback('2', null); perform public.send_feedback('3', null);
  perform public.send_feedback('4', null); perform public.send_feedback('5', null);
  perform public.send_feedback('6', null);
  raise exception 'TEST FEHLGESCHLAGEN: keine Ratenbegrenzung';
exception when sqlstate 'P0429' then raise notice 'ok – Ratenbegrenzung greift';
end $$;

-- Kein Admin
do $$ begin
  perform public.admin_stats();
  raise exception 'TEST FEHLGESCHLAGEN: admin_stats ohne Adminrecht';
exception when insufficient_privilege then raise notice 'ok – admin_stats verweigert';
end $$;
do $$ begin
  perform public.admin_set_flag('signup', false);
  raise exception 'TEST FEHLGESCHLAGEN: Schalter ohne Adminrecht änderbar';
exception when insufficient_privilege then raise notice 'ok – Schalter nur für Admins';
end $$;
do $$ begin
  update public.feature_flags set enabled = false where key = 'signup';
  raise exception 'TEST FEHLGESCHLAGEN: Schalter direkt änderbar';
exception when insufficient_privilege then raise notice 'ok – Schalter nicht direkt änderbar';
end $$;
do $$ begin
  update public.accounts set role = 'owner' where id = '00000000-0000-0000-0000-00000000000a';
  raise exception 'TEST FEHLGESCHLAGEN: Selbsternennung zum Admin';
exception when insufficient_privilege then raise notice 'ok – Selbsternennung verhindert';
end $$;

-- ---------------------------------------------------------------- Nutzer B
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.documents) = 0, 'B sieht keine Dokumente von A');
select pg_temp.check((select count(*) from public.document_versions) = 0, 'B sieht keinen Verlauf von A');
select pg_temp.check((select count(*) from public.folders) = 0, 'B sieht keine Ordner von A');
select pg_temp.check((select count(*) from public.handwritings) = 0, 'B sieht keine Handschriften von A');
select pg_temp.check((select count(*) from public.user_settings) = 0, 'B sieht keine Einstellungen von A');
select pg_temp.check((select count(*) from public.profiles) = 1, 'B sieht nur das eigene Profil');
update public.documents set body = 'gehackt' where id = '20000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select body from public.documents where id = '20000000-0000-0000-0000-000000000001') <> 'gehackt', 'B kann Dokument von A nicht ändern');
set role authenticated;
do $$ begin
  perform public.save_document('20000000-0000-0000-0000-000000000001', 5, 'x', 'gehackt', '{}', null, false, false, 0, null, null);
  raise exception 'TEST FEHLGESCHLAGEN: fremdes Dokument über RPC änderbar';
exception when insufficient_privilege or unique_violation then raise notice 'ok – fremdes Dokument über RPC geschützt';
end $$;
-- fremder Ordner wird beim Speichern verworfen
select save_document('20000000-0000-0000-0000-0000000000b1', 0, 'B', 'B-Text', '{}', '10000000-0000-0000-0000-000000000001', false, false, 0, null, null);
select pg_temp.check((select folder_id from public.documents where id = '20000000-0000-0000-0000-0000000000b1') is null, 'Fremder Ordner wird nicht übernommen');
select pg_temp.check((select (export_my_data() -> 'documents' -> 0 ->> 'body')) = 'B-Text' and jsonb_array_length(export_my_data() -> 'documents') = 1, 'Datenexport enthält nur eigene Daten');

-- ---------------------------------------------------------------- anonym
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
select pg_temp.check((select count(*) from public.feature_flags) = 6, 'Funktionsschalter öffentlich lesbar');
select pg_temp.check((select (value ->> 'enabled')::boolean = false from public.app_config where key = 'maintenance'), 'Wartungsstatus öffentlich lesbar');
do $$ begin
  perform * from public.documents;
  raise exception 'TEST FEHLGESCHLAGEN: anonym Dokumente lesbar';
exception when insufficient_privilege then raise notice 'ok – anonym kein Dokumentzugriff';
end $$;
do $$ begin
  perform public.send_feedback('spam', null);
  raise exception 'TEST FEHLGESCHLAGEN: anonymes Feedback';
exception when insufficient_privilege then raise notice 'ok – anonym kein Feedback';
end $$;

-- ---------------------------------------------------------------- Admin C
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(not public.is_admin(), 'Admin ohne 2FA (aal1) hat keine Verwaltungsrechte');
select pg_temp.as_staff('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(public.is_admin(), 'C ist Admin (mit 2FA)');
select pg_temp.check((public.admin_stats() ->> 'users_total')::int = 3, 'Admin sieht Nutzerzahl');
select pg_temp.check((public.admin_stats() ->> 'active_7d')::int = 2, 'Admin sieht aktive Nutzer');
select pg_temp.check((public.admin_stats() ->> 'documents_total')::int = 2, 'Admin sieht Dokumentanzahl');
select pg_temp.check((select count(*) from public.documents) = 0, 'Admin sieht KEINE Dokumentinhalte');
select pg_temp.check((select count(*) from public.handwritings) = 0, 'Admin sieht KEINE Handschriften');
select pg_temp.check((select count(*) from public.admin_list_errors(10) where user_id is null) = 1, 'Fehlerliste ohne Nutzerkennung');
select pg_temp.check((select count(*) from public.admin_list_feedback(10)) = 1, 'Admin liest Rückmeldungen');
select public.admin_set_flag('template_scan', false);
select pg_temp.check(not (select enabled from public.feature_flags where key = 'template_scan'), 'Admin schaltet Funktion ab');
select public.admin_set_config('maintenance', '{"enabled": true, "message": "Kurze Wartung"}');
select pg_temp.check((select (value ->> 'enabled')::boolean from public.app_config where key = 'maintenance'), 'Admin aktiviert Wartungsmodus');
do $$ begin
  perform public.admin_set_config('maintenance', '{"enabled": "ja"}');
  raise exception 'TEST FEHLGESCHLAGEN: ungültige Konfiguration angenommen';
exception when invalid_parameter_value then raise notice 'ok – Konfiguration wird geprüft';
end $$;

-- ---------------------------------------------------------------- Löschungen
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select save_document('20000000-0000-0000-0000-000000000001', 5, '', '', '{}', null, false, false, 0, now(), null, true);
select pg_temp.check((select purged and body = '' from public.documents where id = '20000000-0000-0000-0000-000000000001'), 'Endgültiges Löschen leert Inhalt (Löschmarke)');
select pg_temp.check((select count(*) from public.document_versions where document_id = '20000000-0000-0000-0000-000000000001') = 0, 'Endgültiges Löschen entfernt Verlauf');
select public.delete_my_account();
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a'), 'Konto gelöscht');
select pg_temp.check(not exists (select 1 from public.documents where user_id = '00000000-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.folders where user_id = '00000000-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.handwritings where user_id = '00000000-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.user_settings where user_id = '00000000-0000-0000-0000-00000000000a')
  and not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), 'Kontolöschung entfernt alle Daten');
select pg_temp.check((select count(*) from public.feedback where user_id is null) = 1, 'Rückmeldungen bleiben anonymisiert');

\echo 'Alle Datenbanktests bestanden.'
