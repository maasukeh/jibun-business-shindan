#!/bin/sh
# 使い方: tests/db/run.sh  （ローカルのPostgreSQLに一時DBを作り、マイグレーション→シード→検証）
set -e
P="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5544} -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists shindan_test" -c "create database shindan_test"
for r in anon authenticated service_role; do $P -c "drop role if exists $r" >/dev/null 2>&1 || true; done
$P -d shindan_test -f tests/db/supabase-roles.sql
$P -d shindan_test -f supabase/migrations/0001_schema.sql
$P -d shindan_test -f supabase/migrations/0002_functions.sql
$P -d shindan_test -f supabase/migrations/0004_trials.sql
$P -d shindan_test -f supabase/migrations/0005_instructor_links.sql
$P -d shindan_test -f supabase/seed.sql
$P -d shindan_test -f supabase/migrations/0006_featured_course.sql
$P -d shindan_test -f tests/db/test.sql
$P -d shindan_test -f tests/db/test_trials.sql
