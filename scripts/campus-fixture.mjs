// Run with a disposable PGlite installation. No network or Supabase credentials.
import fs from 'node:fs';

import { createRequire } from 'node:module';
const { PGlite } = createRequire(import.meta.url)(process.env.PGLITE_PATH || '@electric-sql/pglite');
export const db = new PGlite();
export const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const run = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.v;
await db.exec(`create schema auth;
create role anon;create role authenticated;
create table auth.users(id uuid primary key);
create table public.profiles(id uuid,display_name text,share_display_name boolean);
create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
create schema realtime;
create table realtime.messages(extension text);
alter table realtime.messages enable row level security;
grant usage on schema realtime,auth to authenticated,anon;
grant insert,select on realtime.messages to authenticated;
create function realtime.topic() returns text language sql as $$ select current_setting('test.topic') $$;`);
await db.exec(fs.readFileSync('supabase/migrations/202612160001_virtual_campus.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/202612160002_campus_repairs.sql', 'utf8'));
for (let n = 1; n <= 101; n++) await run('insert into auth.users values($1)', [id(n)]);
