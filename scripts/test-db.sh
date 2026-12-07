#!/usr/bin/env bash
# Datenbanktests gegen eine frische lokale Postgres-Datenbank (Postgres 15+).
# Verbindung über die üblichen PG*-Variablen, z. B.:
#   PGHOST=localhost PGPORT=5432 PGUSER=postgres npm run test:db
# Die Testdatenbank "scriptavelle_test" wird gelöscht und neu angelegt.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-scriptavelle_test}"
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/00_auth_stub.sql
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/10_rls_test.sql -f supabase/tests/20_platform_test.sql -f supabase/tests/30_accounts_test.sql 2>&1 | sed -n 's/^psql:[^ ]* NOTICE:  //p; /bestanden/p; /FEHL\|ERROR/p'
