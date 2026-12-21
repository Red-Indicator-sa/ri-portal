#!/usr/bin/env bash
# Runs the RLS test suite against a throwaway database on a local PostgreSQL.
#   PGHOST=/tmp/pg PGPORT=54322 PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=ri_portal_test
P="psql -v ON_ERROR_STOP=1 -q -t -A"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
$P -d $DB -f tests/00_supabase_stub.sql >/dev/null
for f in migrations/*.sql; do $P -d $DB -f "$f" >/dev/null; done
$P -d $DB -f tests/01_rls.sql 2>&1 | sed -n 's/^.*NOTICE:  //p; /PASSED/p'
