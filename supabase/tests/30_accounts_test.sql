-- Datenbanktests Scriptavelle 2.0: Konten ohne E-Mail, Anmeldung per Benutzername,
-- Wiederherstellungscode, Gerätesitzungen, E-Mail nachtragen, Rollen mit 2FA, Sperren,
-- Support-Freigaben, Audit-Protokoll.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'TEST FEHLGESCHLAGEN: %', what; end if;
  raise notice 'ok – %', what;
end $$;
create or replace function pg_temp.fails(sql text, state text default null) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return state is null or sqlstate = state;
end $$;
-- neue anonyme Gerätesitzung (wie supabase.auth.signInAnonymously)
create or replace function pg_temp.mk_device(u text) returns void language plpgsql as $$
begin
  insert into auth.users (id, is_anonymous, created_at) values (u::uuid, true, now());
  insert into auth.sessions (id, user_id) values (u::uuid, u::uuid);
end $$;
create or replace function pg_temp.as_device(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'session_id', u, 'aal', 'aal1', 'is_anonymous', true)::text, false);
end $$;
create or replace function pg_temp.as_email(u text, aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'session_id', u, 'aal', aal, 'is_anonymous', false)::text, false);
end $$;
create temp table t (k text primary key, v text);
grant all on t to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f1');
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f2');
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f3');
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f4');
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f5');
-- Owner (E-Mail, bestätigt) und Support-Mitarbeiterin (E-Mail, bestätigt)
insert into auth.users (id, email, email_confirmed_at, encrypted_password, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.test', now(), private.hash_secret('Owner-Passwort-1'), '{"username":"chefin"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'support@example.test', now(), private.hash_secret('Support-Passwort-1'), '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'lena@example.test', null, private.hash_secret('Lena-Passwort-1'), '{"username":"lena"}');
insert into auth.sessions (id, user_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2');
update public.accounts set role = 'owner' where id = '00000000-0000-0000-0000-0000000000a1';
update public.accounts set role = 'support' where id = '00000000-0000-0000-0000-0000000000a2';
set client_min_messages = notice;

select pg_temp.check((select username from public.accounts where id = '00000000-0000-0000-0000-0000000000a1') = 'chefin', 'E-Mail-Registrierung übernimmt Benutzernamen aus den Metadaten');
select pg_temp.check(not exists (select 1 from public.accounts a join private.auth_links l on l.account_id = a.id where l.auth_user_id = '00000000-0000-0000-0000-0000000000f1'), 'Anonyme Gerätesitzung erzeugt kein Konto');

-- ---------------------------------------------------------------- Verfügbarkeit (auch ohne Sitzung)
set role anon;
select set_config('request.jwt.claims', '', false);
select pg_temp.check((public.username_available('max.muster') ->> 'available')::boolean, 'Freier Benutzername wird erkannt');
select pg_temp.check(not (public.username_available('admin') ->> 'available')::boolean, 'Reservierter Name wird abgelehnt');
select pg_temp.check(not (public.username_available('Scriptavelle-Team') ->> 'available')::boolean, 'Markenname wird abgelehnt');
select pg_temp.check(not (public.username_available('ab') ->> 'available')::boolean, 'Zu kurzer Name wird abgelehnt');
select pg_temp.check(not (public.username_available('max..muster') ->> 'available')::boolean, 'Doppelte Sonderzeichen werden abgelehnt');
select pg_temp.check(not (public.username_available('chefin') ->> 'available')::boolean, 'Vergebener Name wird erkannt');
select pg_temp.check(pg_temp.fails($$select public.register_username('max.muster', 'Sicheres-Passwort-1')$$, '42501'), 'Registrierung ohne Gerätesitzung verweigert');
reset role;

-- ---------------------------------------------------------------- Registrierung ohne E-Mail
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.uid() is null, 'Unverknüpfte Gerätesitzung hat kein Konto');
select pg_temp.check((public.me() ->> 'linked')::boolean = false, 'me() meldet unverknüpfte Sitzung');
select pg_temp.check(pg_temp.fails($$select public.register_username('max.muster', 'passwort')$$, '22023'), 'Schwaches Passwort wird abgelehnt');
select pg_temp.check(pg_temp.fails($$select public.register_username('max.muster', 'max.muster')$$, '22023'), 'Passwort gleich Benutzername wird abgelehnt');
select pg_temp.check(pg_temp.fails($$select public.register_username('max.muster', 'kurz')$$, '22023'), 'Zu kurzes Passwort wird abgelehnt');
insert into t select 'code1', public.register_username('Max.Muster', 'Sicheres-Passwort-1', 'Max') ->> 'recovery_code';
select pg_temp.check((select v ~ '^[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{5}$' from t where k = 'code1'), 'Wiederherstellungscode wird einmalig ausgegeben');
select pg_temp.check(public.me() ->> 'username' = 'max.muster' and not (public.me() ->> 'has_email')::boolean and public.me() ->> 'session_kind' = 'device', 'me() liefert Konto ohne E-Mail');
select pg_temp.check(public.me() ->> 'display_name' = 'Max', 'Anzeigename gespeichert');
insert into t select 'max', public.uid()::text;
insert into public.folders (id, name) values ('10000000-0000-0000-0000-0000000000f1', 'Physik');
select public.save_document('20000000-0000-0000-0000-0000000000f1', 0, 'Notiz', 'Geheimer Text', '{}', null, false, false, 0, null, now());
select pg_temp.check((select count(*) from public.documents) = 1, 'Konto ohne E-Mail speichert Dokumente in der Cloud');
select pg_temp.check(pg_temp.fails($$select public.register_username('noch.einer', 'Sicheres-Passwort-1')$$, '42501'), 'Verknüpftes Gerät kann kein zweites Konto anlegen');
reset role;
select pg_temp.check((select password_hash like '$2a$10$%' and recovery_hash like '$2a$10$%' from private.credentials where account_id = (select v::uuid from t where k = 'max')), 'Passwort und Code nur als bcrypt-Hash gespeichert');
select pg_temp.check(not exists (select 1 from private.credentials where password_hash like '%Sicheres%'), 'Kein Klartextpasswort gespeichert');
select pg_temp.check(not exists (select 1 from auth.users where email like '%max%'), 'Keine Ersatz-E-Mail-Adresse erzeugt');

-- ---------------------------------------------------------------- Anmeldung mit Benutzername
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check(pg_temp.fails($$select public.register_username('max.muster', 'Sicheres-Passwort-1')$$, '23505'), 'Doppelter Benutzername wird abgelehnt');
select pg_temp.check(public.login_username('max.muster', 'falsch-falsch') ->> 'status' = 'invalid', 'Falsches Passwort wird abgelehnt');
select pg_temp.check(public.login_username('niemand.da', 'Sicheres-Passwort-1') ->> 'status' = 'invalid', 'Unbekannter Name ergibt dieselbe Antwort');
select pg_temp.check(public.uid() is null and (select count(*) from public.documents) = 0, 'Ohne Anmeldung kein Zugriff auf fremde Dokumente');
select pg_temp.check(public.login_username(' MAX.Muster ', 'Sicheres-Passwort-1') ->> 'status' = 'ok', 'Anmeldung mit Benutzername (Groß/Klein egal)');
select pg_temp.check((select body from public.documents where id = '20000000-0000-0000-0000-0000000000f1') = 'Geheimer Text', 'Zweites Gerät sieht dieselben Cloud-Daten');
select pg_temp.check((select count(*) from public.list_my_sessions()) = 2, 'Sitzungsliste zeigt beide Geräte');
-- Ratenbegrenzung pro Benutzername
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f3');
do $$ begin
  for i in 1..10 loop perform public.login_username('max.muster', 'falsch-' || i); end loop;
end $$;
select pg_temp.check(pg_temp.fails($$select public.login_username('max.muster', 'Sicheres-Passwort-1')$$, 'P0429'), 'Nach 10 Fehlversuchen ist der Name vorübergehend gesperrt');
reset role;
delete from private.limits;

-- ---------------------------------------------------------------- Sitzungen widerrufen
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.revoke_other_sessions() = 1, 'Andere Sitzungen beenden');
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check(public.uid() is null, 'Beendete Sitzung hat sofort keinen Zugriff mehr');
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f2'), 'Beendete Gerätesitzung wird bei Supabase Auth gelöscht');

-- ---------------------------------------------------------------- Passwort ändern
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.change_password('falsch-falsch', 'Anderes-Passwort-2') ->> 'status' = 'invalid', 'Passwortänderung prüft aktuelles Passwort');
select pg_temp.check(public.change_password('Sicheres-Passwort-1', 'Anderes-Passwort-2') ->> 'status' = 'ok', 'Passwort geändert');
reset role;

-- ---------------------------------------------------------------- Wiederherstellungscode
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f3');
select pg_temp.check(public.recover_with_code('max.muster', 'AAAAA-AAAAA-AAAAA-AAAAA', 'Neues-Passwort-3') ->> 'status' = 'invalid', 'Falscher Code wird abgelehnt');
insert into t select 'code2', public.recover_with_code('max.muster', lower(replace((select v from t where k = 'code1'), '-', ' ')), 'Neues-Passwort-3') ->> 'recovery_code';
select pg_temp.check((select v is not null and v <> (select v from t where k = 'code1') from t where k = 'code2'), 'Code (unabhängig von Schreibweise) setzt Passwort zurück und erzeugt neuen Code');
select pg_temp.check(public.uid() = (select v::uuid from t where k = 'max'), 'Gerät ist nach Wiederherstellung angemeldet');
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.uid() is null, 'Wiederherstellung beendet alle anderen Sitzungen');
reset role;
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f6');
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f6');
select pg_temp.check(public.recover_with_code('max.muster', (select v from t where k = 'code1'), 'Noch-ein-Passwort-4') ->> 'status' = 'invalid', 'Alter Code ist nur einmal gültig');
select pg_temp.check(public.login_username('max.muster', 'Anderes-Passwort-2') ->> 'status' = 'invalid', 'Altes Passwort gilt nicht mehr');
select pg_temp.check(public.login_username('max.muster', 'Neues-Passwort-3') ->> 'status' = 'ok', 'Neues Passwort gilt');
reset role;

-- ---------------------------------------------------------------- E-Mail nachträglich hinzufügen
-- f6 versucht es ohne Passwortfreigabe → Gerät wird vom Konto getrennt
update auth.users set email = 'fremd@example.test', email_confirmed_at = now(), is_anonymous = false where id = '00000000-0000-0000-0000-0000000000f6';
select pg_temp.check(not exists (select 1 from private.auth_links where auth_user_id = '00000000-0000-0000-0000-0000000000f6'), 'E-Mail ohne Passwortfreigabe trennt die Sitzung vom Konto');
select pg_temp.check((select auth_user_id from public.accounts where username = 'max.muster') is null, 'Konto bleibt ohne fremde E-Mail');
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f3');
select pg_temp.check(public.begin_add_email('falsch-falsch') ->> 'status' = 'invalid', 'E-Mail hinzufügen verlangt das Passwort');
select pg_temp.check(public.begin_add_email('Neues-Passwort-3') ->> 'status' = 'ok', 'E-Mail-Freigabe erteilt');
reset role;
-- so bestätigt Supabase Auth die Adresse (anonym → dauerhaft)
update auth.users set email = 'max@example.test', email_confirmed_at = now(), is_anonymous = false where id = '00000000-0000-0000-0000-0000000000f3';
select pg_temp.check((select auth_user_id from public.accounts where username = 'max.muster') = '00000000-0000-0000-0000-0000000000f3', 'Bestätigte Adresse wird E-Mail-Identität des Kontos');
select pg_temp.check(private.check_secret('Neues-Passwort-3', (select encrypted_password from auth.users where id = '00000000-0000-0000-0000-0000000000f3')), 'Bisheriges Passwort gilt auch für die E-Mail-Anmeldung');
select pg_temp.check((select password_hash is null from private.credentials where account_id = (select v::uuid from t where k = 'max')), 'Passwort wird nur noch an einer Stelle gespeichert');
set role authenticated;
select pg_temp.as_email('00000000-0000-0000-0000-0000000000f3');
select pg_temp.check(public.me() ->> 'email' = 'max@example.test' and (public.me() ->> 'has_email')::boolean, 'me() zeigt hinterlegte E-Mail');
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f4');
select pg_temp.check(public.login_username('max.muster', 'Neues-Passwort-3') ->> 'status' = 'ok', 'Benutzername-Anmeldung funktioniert weiter (Passwort aus Supabase Auth)');
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f5');
select pg_temp.check(public.login_username('lena', 'Lena-Passwort-1') ->> 'status' = 'email_unconfirmed', 'Unbestätigte E-Mail-Konten werden erkannt');
reset role;

-- ---------------------------------------------------------------- Rollen nur mit E-Mail + 2FA
set role authenticated;
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.check(public.staff_role() is null, 'Owner ohne 2FA hat keine Verwaltungsrechte');
select pg_temp.check(pg_temp.fails($$select public.admin_stats()$$, '42501'), 'Verwaltung ohne 2FA verweigert');
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a1', 'aal2');
select pg_temp.check(public.staff_role() = 'owner', 'Owner mit 2FA erkannt');
select pg_temp.check((public.admin_stats() ->> 'users_username_only')::int = 0 and (public.admin_stats() ->> 'users_total')::int >= 4, 'Statistik zählt echte Konten');
select pg_temp.check((select count(*) from public.documents) = 0, 'Owner sieht keine fremden Dokumente');
select pg_temp.check((select email from public.admin_list_users('max')) = 'max@example.test', 'Owner sieht E-Mail in der Benutzerliste');
select pg_temp.check(pg_temp.fails($$select public.admin_set_role((select v::uuid from t where k = 'max'), 'unsinn')$$, '22023'), 'Unbekannte Rolle abgelehnt');
select public.admin_set_role((select v::uuid from t where k = 'max'), 'admin');
select pg_temp.check(pg_temp.fails($$select public.admin_set_role('00000000-0000-0000-0000-0000000000a1', 'user')$$, '42501'), 'Letzter Owner kann nicht herabgestuft werden');
reset role;
select pg_temp.check((select role from public.accounts where username = 'max.muster') = 'admin', 'Owner vergibt Rolle');
set role authenticated;
-- Admin per Gerätesitzung (Benutzername-Anmeldung) hat keine Verwaltungsrechte
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000f4', 'role', 'authenticated', 'session_id', '00000000-0000-0000-0000-0000000000f4', 'aal', 'aal2')::text, false);
select pg_temp.check(public.staff_role() is null, 'Gerätesitzung erhält nie Verwaltungsrechte');
select pg_temp.as_email('00000000-0000-0000-0000-0000000000f3', 'aal2');
select pg_temp.check(public.is_admin(), 'Admin mit E-Mail-Sitzung und 2FA');
select pg_temp.check(pg_temp.fails($$select public.admin_set_role('00000000-0000-0000-0000-0000000000a2', 'admin')$$, '42501'), 'Nur der Owner vergibt Rollen');
select pg_temp.check(pg_temp.fails($$select public.admin_ban('00000000-0000-0000-0000-0000000000a1', now() + interval '1 day', 'x')$$, '42501'), 'Admin kann Owner nicht sperren');
reset role;
update public.accounts set role = 'user' where username = 'max.muster';

-- ---------------------------------------------------------------- Sperren
set role authenticated;
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a1', 'aal2');
select public.admin_ban((select v::uuid from t where k = 'max'), now() + interval '1 day', 'Spam');
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f4');
select pg_temp.check(public.uid() is null, 'Gesperrtes Konto verliert sofort den Zugriff');
reset role;
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f7');
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f7');
select pg_temp.check(public.login_username('max.muster', 'Neues-Passwort-3') ->> 'status' = 'banned', 'Gesperrtes Konto kann sich nicht anmelden');
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a1', 'aal2');
select public.admin_unban((select v::uuid from t where k = 'max'));
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f7');
select pg_temp.check(public.login_username('max.muster', 'Neues-Passwort-3') ->> 'status' = 'ok', 'Entsperrtes Konto kann sich wieder anmelden');

-- ---------------------------------------------------------------- Support-Freigabe
select pg_temp.check(pg_temp.fails($$select public.share_with_support('20000000-0000-0000-0000-0000000000f1', 500)$$, '22023'), 'Freigabe höchstens 7 Tage');
insert into t select 'share', public.share_with_support('20000000-0000-0000-0000-0000000000f1', 2, 'Export klappt nicht')::text;
select pg_temp.check((select count(*) from public.support_shares) = 1, 'Nutzer sieht eigene Freigabe');
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a2', 'aal1');
select pg_temp.check(pg_temp.fails($$select * from public.support_list_shares()$$, '42501'), 'Support ohne 2FA verweigert');
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a2', 'aal2');
select pg_temp.check((select count(*) from public.support_list_shares()) = 1, 'Support sieht aktive Freigabe');
select pg_temp.check((select count(*) from public.documents) = 0, 'Support sieht ohne Freigabe keine Dokumente');
select pg_temp.check(public.support_open_share((select v::uuid from t where k = 'share')) ->> 'body' = 'Geheimer Text', 'Support öffnet freigegebenes Dokument');
select pg_temp.check((select email from public.admin_list_users('max')) = 'm•••@example.test', 'Support sieht E-Mail nur maskiert');
select pg_temp.check(pg_temp.fails($$select * from public.admin_list_audit()$$, '42501'), 'Audit-Protokoll nur für Admins');
select pg_temp.check(pg_temp.fails($$select public.admin_ban((select v::uuid from t where k = 'max'), now() + interval '1 day')$$, '42501'), 'Support darf nicht sperren');
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f7');
select pg_temp.check(exists (select 1 from public.my_access_log() where action = 'support_document_opened'), 'Nutzer sieht Supportzugriff im Protokoll');
select public.revoke_support_share((select v::uuid from t where k = 'share'));
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a2', 'aal2');
select pg_temp.check(pg_temp.fails($$select public.support_open_share((select v::uuid from t where k = 'share'))$$, '42501'), 'Widerrufene Freigabe ist nicht mehr lesbar');

-- ---------------------------------------------------------------- Konfiguration und Audit
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a1', 'aal2');
select public.admin_set_config('seasonal', '{"mode": "on"}');
select pg_temp.check((select value ->> 'mode' from public.app_config where key = 'seasonal') = 'on', 'Owner schaltet Weihnachtsmodus');
select pg_temp.check(pg_temp.fails($$select public.admin_set_config('seasonal', '{"mode": "immer"}')$$, '22023'), 'Ungültiger Weihnachtsmodus abgelehnt');
select public.admin_set_config('intro', '{"mode": "short"}');
select pg_temp.check((select count(*) from public.admin_list_audit(500) where action in ('account_banned', 'account_unbanned', 'role_changed', 'config_changed', 'support_document_opened')) >= 6, 'Verwaltungsaktionen werden protokolliert');
select pg_temp.check((public.admin_system_status() ->> 'schema_version') = '"3"' or (public.admin_system_status() -> 'schema_version') = '"3"'::jsonb, 'Systemstatus liefert Schema-Version');
select public.admin_set_flag('signup', false);
reset role;
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f8');
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f8');
select pg_temp.check(pg_temp.fails($$select public.register_username('neu.hier', 'Sicheres-Passwort-1')$$, 'P0001'), 'Abgeschaltete Registrierung greift serverseitig');
reset role;
update public.feature_flags set enabled = true where key = 'signup';

-- ---------------------------------------------------------------- Abmelden und Konto löschen
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f8');
select public.register_username('loesch.mich', 'Sicheres-Passwort-1');
insert into public.folders (id, name) values ('10000000-0000-0000-0000-0000000000f9', 'Weg damit');
select public.logout_device();
reset role;
select pg_temp.check(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f8'), 'Abmelden löscht die Gerätesitzung');
select pg_temp.check(exists (select 1 from public.accounts where username = 'loesch.mich'), 'Konto bleibt nach Abmelden bestehen');
select pg_temp.mk_device('00000000-0000-0000-0000-0000000000f9');
set role authenticated;
select pg_temp.as_device('00000000-0000-0000-0000-0000000000f9');
select pg_temp.check(public.login_username('loesch.mich', 'Sicheres-Passwort-1') ->> 'status' = 'ok', 'Erneute Anmeldung nach Abmelden');
select public.delete_my_account();
reset role;
select pg_temp.check(not exists (select 1 from public.accounts where username = 'loesch.mich')
  and not exists (select 1 from public.folders where name = 'Weg damit')
  and not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f9'), 'Kontolöschung entfernt Konto, Daten und Gerätesitzungen');
set role authenticated;
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a1', 'aal2');
select pg_temp.check(pg_temp.fails($$select public.delete_my_account()$$, '42501'), 'Letzter Owner kann sein Konto nicht löschen');
reset role;
select pg_temp.check(not has_schema_privilege('authenticated', 'private', 'usage') and not has_schema_privilege('anon', 'private', 'usage'), 'Schema private ist für Clients gesperrt');
select pg_temp.check(not has_table_privilege('authenticated', 'public.accounts', 'select'), 'Kontotabelle nicht direkt lesbar');

-- Zweiter Faktor ist Pflicht, sobald eingerichtet
insert into auth.mfa_factors (id, user_id, status) values ('00000000-0000-0000-0000-00000000aaa2', '00000000-0000-0000-0000-0000000000a2', 'verified');
set role authenticated;
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a2', 'aal1');
select pg_temp.check(public.uid() is null and (public.me() ->> 'mfa_required')::boolean, 'Eingerichteter zweiter Faktor wird erzwungen');
select pg_temp.as_email('00000000-0000-0000-0000-0000000000a2', 'aal2');
select pg_temp.check(public.uid() = '00000000-0000-0000-0000-0000000000a2', 'Mit zweitem Faktor Zugriff');
reset role;

select 'Kontotests bestanden' as ergebnis;
