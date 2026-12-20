-- Candidate only: review in a disposable database before any hosted rollout.
begin;

create table public.feedback_ledger (
  id uuid primary key default gen_random_uuid(),
  surface text not null check (surface in (
    'feed', 'categories', 'search', 'post', 'profile', 'photo', 'creator',
    'brand', 'category', 'saved_history', 'account_setup', 'account', 'other'
  )),
  kind text not null check (kind in ('blocked', 'disliked', 'suggestion')),
  body text not null check (char_length(btrim(body)) between 1 and 1000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

alter table public.feedback_ledger enable row level security;
revoke all on table public.feedback_ledger from public, anon, authenticated;
-- No browser role may query the table or bypass the checked submission function.
grant select on table public.feedback_ledger to service_role;

create index feedback_ledger_recent_idx on public.feedback_ledger (created_at desc);

-- Mint a transient request ID before the first write. The server never records
-- it until the message is accepted, and neither caller UID nor IP is stored.
create function public.new_ledger_request_id()
returns uuid
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  return pg_catalog.gen_random_uuid();
end;
$$;
revoke all on function public.new_ledger_request_id() from public, anon, authenticated;
grant execute on function public.new_ledger_request_id() to authenticated;

-- Signed-in users can send one-way feedback. Only a project operator can read it.
-- The pilot global cap bounds writes without storing the author or an IP.
create function public.accept_ledger_feedback(p_request_id uuid, p_surface text, p_kind text, p_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'Request ID required' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(67582174);
  -- Recognize a lost receipt before checking capacity. The atomic ID check
  -- and insert make concurrent retries indistinguishable from one write.
  if exists (select 1 from public.feedback_ledger where id = p_request_id) then
    if exists (
      select 1 from public.feedback_ledger
      where id = p_request_id and surface = p_surface and kind = p_kind and body = p_body
    ) then
      return true;
    end if;
    raise exception 'Please start a new feedback request' using errcode = '22023';
  end if;
  if (select count(*) from (
    select 1 from public.feedback_ledger
      where created_at > pg_catalog.now() - interval '1 hour' limit 100
  ) as recent) >= 100 then
    return false;
  end if;
  insert into public.feedback_ledger (id, surface, kind, body) values (p_request_id, p_surface, p_kind, p_body);
  return true;
end;
$$;
revoke all on function public.accept_ledger_feedback(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.accept_ledger_feedback(uuid, text, text, text) to authenticated;

comment on table public.feedback_ledger is
  'Private product feedback. No reporter, listing identifiers or originating URLs are stored. Operators only read this table.';

commit;
