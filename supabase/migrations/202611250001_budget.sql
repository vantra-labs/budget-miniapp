-- Only the server function's service_role can access the ledger and sessions.
create table public.budget_ledger (
  owner text primary key,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision integer not null default 0 check (revision >= 0)
);
create table public.budget_sessions (
  hash text primary key check (hash ~ '^[a-f0-9]{64}$'),
  owner text not null,
  expires timestamptz not null
);
create index budget_sessions_expiry on public.budget_sessions(expires);
create table public.budget_login_limits (
  owner text primary key,
  reset_at timestamptz not null,
  attempts integer not null
);
alter table public.budget_ledger enable row level security;
alter table public.budget_sessions enable row level security;
alter table public.budget_login_limits enable row level security;
revoke all on public.budget_ledger, public.budget_sessions, public.budget_login_limits from public, anon, authenticated;
grant select, insert, update on public.budget_ledger to service_role;
grant select, insert, delete on public.budget_sessions to service_role;
grant select, insert, update on public.budget_login_limits to service_role;

-- Only cryptographically verified owner logins reach this function. Invalid
-- Telegram signatures never create rows. Rate and session creation are atomic.
create function public.budget_create_session(p_owner text, p_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare attempt_count integer;
begin
  insert into public.budget_login_limits(owner, reset_at, attempts)
    values (p_owner, now() + interval '15 minutes', 1)
  on conflict (owner) do update set
    attempts = case when budget_login_limits.reset_at <= now() then 1 else budget_login_limits.attempts + 1 end,
    reset_at = case when budget_login_limits.reset_at <= now() then now() + interval '15 minutes' else budget_login_limits.reset_at end
  returning attempts into attempt_count;
  if attempt_count > 30 then return false; end if;
  delete from public.budget_sessions where expires <= now();
  insert into public.budget_sessions(hash, owner, expires)
    values (p_hash, p_owner, now() + interval '7 days');
  return true;
end;
$$;
revoke all on function public.budget_create_session(text, text) from public, anon, authenticated;
grant execute on function public.budget_create_session(text, text) to service_role;
