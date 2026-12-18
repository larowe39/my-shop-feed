-- TEST FIXTURE ONLY. The runner loads this into a fresh memory:// PGlite database.
-- This is not the authoritative Supabase products schema or a deployable migration.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to authenticated;

create table public.products (
  id uuid primary key,
  user_id uuid not null references auth.users(id)
);

-- The tests intentionally exercise only auth context and the rows these two
-- migrations depend on. No real Storage, Supabase Auth, PostgREST or provider.
