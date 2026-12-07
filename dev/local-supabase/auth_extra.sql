-- NUR LOKAL: Spalten, die der lokale Supabase-Ersatz für Passwörter und Bestätigungslinks braucht
alter table auth.users
  add column if not exists encrypted_password text,
  add column if not exists confirmation_token text,
  add column if not exists confirmation_sent_at timestamptz,
  add column if not exists recovery_token text,
  add column if not exists email_change text,
  add column if not exists email_change_token text,
  add column if not exists updated_at timestamptz default now();
