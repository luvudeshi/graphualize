-- Graphualize: Pro, paid monthly.
--
-- One row for each Stripe subscription, kept as Stripe last described it. Only
-- the payment webhook writes here, with the service-role key. People can read
-- their own rows and change nothing.
--
-- Replaces the one-off passes of 0002, which were never sold. If any were, this
-- stops and changes nothing.
--
-- Run once, after 0002_passes.sql, in the project's SQL editor.

begin;

do $$
declare sold boolean := false;
begin
  if to_regclass('public.passes') is not null then
    execute 'select exists (select 1 from public.passes)' into sold;
  end if;
  if sold then
    raise exception 'public.passes has purchases in it, so it was left alone.';
  end if;
end;
$$;

drop function if exists public.grant_pass(uuid, text, integer, text, text, integer, text, boolean);
drop table if exists public.passes;

create table if not exists public.subscriptions (
  -- Stripe's own id, so hearing about one twice updates it.
  id                   text        primary key,
  user_id              uuid        not null references auth.users(id) on delete cascade,
  customer             text        not null,
  plan                 text        not null,
  -- Stripe's word: active, past_due, canceled, and so on.
  status               text        not null,
  current_period_end   timestamptz not null,
  -- When it will stop, if it has been cancelled; null while it renews.
  ends_at              timestamptz,
  -- False for one started with Stripe's test cards.
  live                 boolean     not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists subscriptions_user_idx
  on public.subscriptions (user_id, current_period_end desc);

alter table public.subscriptions enable row level security;

drop policy if exists "read own subscriptions" on public.subscriptions;
create policy "read own subscriptions"
  on public.subscriptions for select
  using (auth.uid() = user_id);

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

commit;
