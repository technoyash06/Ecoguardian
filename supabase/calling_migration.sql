-- Run this in Supabase SQL Editor after schema.sql and safety_privacy_migration.sql.
-- Creates private, authenticated call sessions and WebRTC signaling rows.
begin;

create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  media_type text not null check (media_type in ('audio', 'video')),
  status text not null default 'ringing' check (status in ('ringing', 'accepted', 'declined', 'ended', 'missed', 'cancelled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  constraint call_sessions_not_self check (caller_id <> recipient_id)
);

create index if not exists call_sessions_recipient_recent_idx
  on public.call_sessions(recipient_id, created_at desc);
create index if not exists call_sessions_caller_recent_idx
  on public.call_sessions(caller_id, created_at desc);
alter table public.call_sessions enable row level security;

drop policy if exists "Call participants can view their sessions" on public.call_sessions;
create policy "Call participants can view their sessions" on public.call_sessions
  for select to authenticated using (
    (caller_id = auth.uid() or recipient_id = auth.uid())
    and not private.accounts_are_blocked(caller_id, recipient_id)
  );
drop policy if exists "Members can start calls" on public.call_sessions;
create policy "Members can start calls" on public.call_sessions
  for insert to authenticated with check (
    caller_id = auth.uid()
    and caller_id <> recipient_id
    and status = 'ringing'
    and exists (select 1 from public.profiles p where p.id = recipient_id)
    and not private.accounts_are_blocked(caller_id, recipient_id)
  );
drop policy if exists "Participants can update call state" on public.call_sessions;
create policy "Participants can update call state" on public.call_sessions
  for update to authenticated using (
    (caller_id = auth.uid() or recipient_id = auth.uid())
    and not private.accounts_are_blocked(caller_id, recipient_id)
  ) with check (
    (caller_id = auth.uid() and status in ('cancelled', 'ended'))
    or (recipient_id = auth.uid() and status in ('accepted', 'declined', 'ended', 'missed'))
  );
grant select, insert on public.call_sessions to authenticated;
grant update (status, answered_at, ended_at) on public.call_sessions to authenticated;

create or replace function private.validate_call_state_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('declined', 'ended', 'missed', 'cancelled') then
    raise exception 'This call has already finished';
  end if;

  if old.status = 'ringing' and auth.uid() = old.caller_id and new.status in ('cancelled', 'ended') then
    null;
  elsif old.status = 'ringing' and auth.uid() = old.recipient_id and new.status in ('accepted', 'declined', 'missed') then
    null;
  elsif old.status = 'accepted' and auth.uid() in (old.caller_id, old.recipient_id) and new.status = 'ended' then
    null;
  else
    raise exception 'Invalid call state transition';
  end if;

  if new.status = 'accepted' then
    new.answered_at := coalesce(new.answered_at, now());
  end if;
  if new.status in ('declined', 'ended', 'missed', 'cancelled') then
    new.ended_at := coalesce(new.ended_at, now());
  end if;
  return new;
end;
$$;
revoke all on function private.validate_call_state_change() from public, anon, authenticated;

create or replace function private.clear_call_signals_when_finished()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('declined', 'ended', 'missed', 'cancelled') and old.status not in ('declined', 'ended', 'missed', 'cancelled') then
    delete from public.call_signals where call_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.clear_call_signals_when_finished() from public, anon, authenticated;

drop trigger if exists validate_call_state_change on public.call_sessions;
create trigger validate_call_state_change
  before update of status on public.call_sessions
  for each row execute function private.validate_call_state_change();

create table if not exists public.call_signals (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.call_sessions(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  signal_type text not null check (signal_type in ('offer', 'answer', 'ice', 'hangup')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint call_signals_not_self check (sender_id <> recipient_id),
  constraint call_signals_payload_size check (pg_column_size(payload) <= 65536)
);
create index if not exists call_signals_call_recent_idx on public.call_signals(call_id, created_at);
create index if not exists call_signals_recipient_recent_idx on public.call_signals(recipient_id, created_at desc);
alter table public.call_signals enable row level security;

drop policy if exists "Call participants can read their signals" on public.call_signals;
create policy "Call participants can read their signals" on public.call_signals
  for select to authenticated using (
    (sender_id = auth.uid() or recipient_id = auth.uid())
    and exists (
      select 1 from public.call_sessions c
      where c.id = call_signals.call_id
        and (c.caller_id = auth.uid() or c.recipient_id = auth.uid())
        and not private.accounts_are_blocked(c.caller_id, c.recipient_id)
    )
  );
drop policy if exists "Members can signal their call partner" on public.call_signals;
create policy "Members can signal their call partner" on public.call_signals
  for insert to authenticated with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.call_sessions c
      where c.id = call_id
        and c.status in ('ringing', 'accepted')
        and (
          (c.caller_id = auth.uid() and c.recipient_id = call_signals.recipient_id)
          or (c.recipient_id = auth.uid() and c.caller_id = call_signals.recipient_id)
        )
        and not private.accounts_are_blocked(c.caller_id, c.recipient_id)
    )
  );
grant select, insert on public.call_signals to authenticated;
grant usage, select on sequence public.call_signals_id_seq to authenticated;

drop trigger if exists clear_call_signals_when_finished on public.call_sessions;
create trigger clear_call_signals_when_finished
  after update of status on public.call_sessions
  for each row execute function private.clear_call_signals_when_finished();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_sessions'
  ) then
    alter publication supabase_realtime add table public.call_sessions;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals'
  ) then
    alter publication supabase_realtime add table public.call_signals;
  end if;
end;
$$;

commit;
