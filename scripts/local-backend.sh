#!/usr/bin/env bash
# Startet einen lokalen Ersatz für Supabase (Auth, Datenbank, Storage) gegen eine
# lokale Postgres-Datenbank mit dem echten Schema – für Entwicklung und Tests.
#   PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./scripts/local-backend.sh
# Danach in einem zweiten Terminal:
#   VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=<siehe Ausgabe> npm run dev
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${EMU_DB:-scriptavelle_dev}"
if [ "${KEEP_DB:-0}" != "1" ]; then
  psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/00_auth_stub.sql
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f dev/local-supabase/auth_extra.sql
  for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
fi
EMU_DB="$DB" PGDATABASE="$DB" exec node dev/local-supabase/server.mjs
