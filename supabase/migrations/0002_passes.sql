-- Graphualize: Pro passes.
--
-- One row for each purchase. A pass is bought once and runs out on its own;
-- nothing renews. Only the payment webhook writes here, with the service-role
-- key. People can read their own rows and change nothing.
--
-- Run once, after 0001_graphs.sql, in the project's SQL editor.

create table if not exists public.passes (
  id               uuid        primary key default gen_random_uuid(),
  user_id          uuid        not null references auth.users(id) on delete cascade,
  plan             text        not null,
  -- Stripe's id for the purchase. Stripe may report one more than once, and
  -- this is what stops it counting twice.
  checkout_session text        not null unique,
  payment_intent   text,
  amount           integer     not null check (amount >= 0),
  currency         text        not null,
  -- False for a purchase made with Stripe's test cards.
  live             boolean     not null,
  expires_at       timestamptz not null,
  refunded_at      timestamptz,
  created_at       timestamptz not null default now()
);

create index if not exists passes_user_idx on public.passes (user_id, expires_at desc);
create index if not exists passes_payment_idx on public.passes (payment_intent);

alter table public.passes enable row level security;

drop policy if exists "read own passes" on public.passes;
create policy "read own passes"
  on public.passes for select
  using (auth.uid() = user_id);

revoke all on public.passes from anon, authenticated;
grant select on public.passes to authenticated;
grant all on public.passes to service_role;

-- Records a purchase. A pass bought while another is running starts when that
-- one ends, so buying early loses nothing.
create or replace function public.grant_pass(
  p_user uuid, p_plan text, p_days integer, p_session text,
  p_payment text, p_amount integer, p_currency text, p_live boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- One at a time for each person, so two purchases cannot both extend from
  -- the same date.
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  insert into public.passes
    (user_id, plan, checkout_session, payment_intent, amount, currency, live, expires_at)
  select p_user, p_plan, p_session, p_payment, p_amount, p_currency, p_live,
         greatest(now(), coalesce(max(expires_at), now())) + make_interval(days => p_days)
    from public.passes
   where user_id = p_user and live = p_live and refunded_at is null
  on conflict (checkout_session) do nothing;
end;
$$;

-- Postgres lets everyone run a new function unless told otherwise, and this
-- one gives away passes.
revoke all on function public.grant_pass(uuid, text, integer, text, text, integer, text, boolean)
  from public, anon, authenticated;
grant execute on function public.grant_pass(uuid, text, integer, text, text, integer, text, boolean)
  to service_role;
