-- Personal «МОЙ ШТАБ 3.0» data. Run only after reviewing in an isolated Supabase project.
-- No data from existing Tarusov Planner is modified.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.life_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint life_state_max_payload check (octet_length(payload::text) <= 1000000)
);

alter table public.life_states enable row level security;
create policy "life_select_own" on public.life_states for select to authenticated using (user_id = (select auth.uid()));
create policy "life_insert_own" on public.life_states for insert to authenticated with check (user_id = (select auth.uid()));
create policy "life_update_own" on public.life_states for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.life_states from anon;
grant select,insert,update on public.life_states to authenticated;

-- Optimistic concurrency: a stale browser cannot silently replace newer data.
create or replace function public.life_save_state(expected_revision bigint, state_payload jsonb)
returns table(revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = 'P0001'; end if;
  if expected_revision < 0 or state_payload is null or jsonb_typeof(state_payload) <> 'object'
    or octet_length(state_payload::text) > 1000000 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;

  return query
    insert into public.life_states as s (user_id,payload,revision,updated_at)
    select uid,state_payload,1,now()
    where expected_revision = 0
    on conflict (user_id) do update
      set payload=excluded.payload,revision=s.revision + 1,updated_at=now()
      where s.revision = expected_revision
    returning s.revision,s.updated_at;
  if not found then
    raise exception 'REVISION_CONFLICT' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.life_save_state(bigint,jsonb) from public,anon;
grant execute on function public.life_save_state(bigint,jsonb) to authenticated;

-- Telegram connection is private and is edited only through authenticated Edge Functions.
create table if not exists public.life_telegram_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint unique,
  link_code_hash text unique,
  link_code_expires_at timestamptz,
  timezone text not null default 'Europe/Berlin',
  morning_time time not null default '09:00',
  evening_time time not null default '21:00',
  morning_enabled boolean not null default false,
  evening_enabled boolean not null default false,
  task_reminders_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint life_telegram_code_valid check (
    (link_code_hash is null and link_code_expires_at is null)
    or (link_code_hash is not null and link_code_expires_at is not null)
  )
);
alter table public.life_telegram_links enable row level security;
revoke all on public.life_telegram_links from anon,authenticated;

create table if not exists public.life_notification_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_key text not null,
  body text not null default '',
  attempts integer not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  failure_reason text,
  unique (user_id,notification_key)
);
create index if not exists life_notification_outbox_by_date
on public.life_notification_outbox (created_at);
alter table public.life_notification_outbox enable row level security;
revoke all on public.life_notification_outbox from anon,authenticated;

comment on table public.life_states is 'Personal life-planner JSON state, owner isolated by RLS. No shared work-project data.';
comment on table public.life_telegram_links is 'Server-only Telegram chat connections. Never expose tokens or codes in public schema clients.';
