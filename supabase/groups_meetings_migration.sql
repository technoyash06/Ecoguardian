-- Run after schema.sql, onboarding_migration.sql, safety_privacy_migration.sql,
-- and calling_migration.sql in the Supabase SQL Editor.
begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.rescue_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 60),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.rescue_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.rescue_groups(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists group_messages_group_created_idx on public.group_messages(group_id, created_at);

create or replace function private.is_group_member(p_group_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = auth.uid());
$$;
create or replace function private.is_group_owner(p_group_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rescue_groups g where g.id = p_group_id and g.created_by = auth.uid());
$$;
revoke all on function private.is_group_member(uuid) from public, anon;
revoke all on function private.is_group_owner(uuid) from public, anon;
grant execute on function private.is_group_member(uuid), private.is_group_owner(uuid) to authenticated;

alter table public.rescue_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
drop policy if exists "Members can view their groups" on public.rescue_groups;
create policy "Members can view their groups" on public.rescue_groups for select to authenticated
  using (created_by = auth.uid() or private.is_group_member(id));
drop policy if exists "Members can create groups" on public.rescue_groups;
create policy "Members can create groups" on public.rescue_groups for insert to authenticated
  with check (created_by = auth.uid());
drop policy if exists "Group owners can rename groups" on public.rescue_groups;
create policy "Group owners can rename groups" on public.rescue_groups for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists "Group members can view membership" on public.group_members;
create policy "Group members can view membership" on public.group_members for select to authenticated
  using (user_id = auth.uid() or private.is_group_owner(group_id) or private.is_group_member(group_id));
drop policy if exists "Group owners can add members" on public.group_members;
create policy "Group owners can add members" on public.group_members for insert to authenticated
  with check (
    role = 'member'
    and exists (select 1 from public.rescue_groups g where g.id = group_id and g.created_by = auth.uid())
    and not private.accounts_are_blocked(auth.uid(), user_id)
  );
drop policy if exists "Group owners can remove members" on public.group_members;
create policy "Group owners can remove members" on public.group_members for delete to authenticated
  using (exists (select 1 from public.rescue_groups g where g.id = group_id and g.created_by = auth.uid()));
drop policy if exists "Members can read group messages" on public.group_messages;
create policy "Members can read group messages" on public.group_messages for select to authenticated
  using (private.is_group_member(group_id) and not private.accounts_are_blocked(auth.uid(), sender_id));
drop policy if exists "Members can send group messages" on public.group_messages;
create policy "Members can send group messages" on public.group_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and private.is_group_member(group_id)
  );
grant select, insert, update on public.rescue_groups to authenticated;
grant select, insert, delete on public.group_members to authenticated;
grant select, insert on public.group_messages to authenticated;

-- The creator is automatically made an administrator.
create or replace function private.add_group_creator()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.group_members (group_id, user_id, role) values (new.id, new.created_by, 'admin')
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.add_group_creator() from public, anon, authenticated;
drop trigger if exists add_group_creator on public.rescue_groups;
create trigger add_group_creator after insert on public.rescue_groups
  for each row execute function private.add_group_creator();

create table if not exists public.scheduled_meetings (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.rescue_groups(id) on delete set null,
  title text not null check (length(trim(title)) between 2 and 100),
  description text not null default '' check (length(description) <= 2000),
  starts_at timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes between 5 and 480),
  meeting_type text not null check (meeting_type in ('ecoguardian', 'zoom')),
  media_type text not null default 'video' check (media_type in ('audio', 'video')),
  meeting_code text unique,
  password_hash text,
  zoom_url text,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint meeting_type_details check (
    (meeting_type = 'ecoguardian' and meeting_code is not null and password_hash is not null and zoom_url is null)
    or (meeting_type = 'zoom' and meeting_code is null and password_hash is null and zoom_url like 'https://%')
  )
);
alter table public.scheduled_meetings add column if not exists media_type text not null default 'video' check (media_type in ('audio', 'video'));
create table if not exists public.meeting_participants (
  meeting_id uuid not null references public.scheduled_meetings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id) on delete cascade,
  response text not null default 'invited' check (response in ('invited', 'accepted', 'declined', 'left')),
  joined_at timestamptz,
  primary key (meeting_id, user_id)
);
create index if not exists meeting_participants_user_idx on public.meeting_participants(user_id, meeting_id);
create index if not exists scheduled_meetings_starts_idx on public.scheduled_meetings(starts_at);

create or replace function private.is_meeting_participant(p_meeting_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meeting_participants p where p.meeting_id = p_meeting_id and p.user_id = auth.uid());
$$;
create or replace function private.is_accepted_meeting_participant(p_meeting_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meeting_participants p where p.meeting_id = p_meeting_id and p.user_id = auth.uid() and p.response = 'accepted');
$$;
create or replace function private.is_meeting_owner(p_meeting_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.scheduled_meetings m where m.id = p_meeting_id and m.created_by = auth.uid());
$$;
revoke all on function private.is_meeting_participant(uuid), private.is_accepted_meeting_participant(uuid), private.is_meeting_owner(uuid) from public, anon;
grant execute on function private.is_meeting_participant(uuid), private.is_accepted_meeting_participant(uuid), private.is_meeting_owner(uuid) to authenticated;

alter table public.scheduled_meetings enable row level security;
alter table public.meeting_participants enable row level security;
drop policy if exists "Meeting participants can view meetings" on public.scheduled_meetings;
create policy "Meeting participants can view meetings" on public.scheduled_meetings for select to authenticated
  using (created_by = auth.uid() or private.is_meeting_participant(id));
drop policy if exists "Meeting participants can update meeting status" on public.scheduled_meetings;
drop policy if exists "Meeting participants can view attendees" on public.meeting_participants;
create policy "Meeting participants can view attendees" on public.meeting_participants for select to authenticated
  using (user_id = auth.uid() or private.is_meeting_owner(meeting_id) or private.is_meeting_participant(meeting_id));
drop policy if exists "Invitees can respond to meetings" on public.meeting_participants;
create policy "Invitees can respond to meetings" on public.meeting_participants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.scheduled_meetings from authenticated;
grant select on public.scheduled_meetings to authenticated;
revoke update on public.meeting_participants from authenticated;
grant select on public.meeting_participants to authenticated;

create or replace function private.validate_meeting_participant_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or old.user_id <> auth.uid() or new.user_id <> old.user_id
     or new.meeting_id <> old.meeting_id or new.invited_by <> old.invited_by then
    raise exception 'You may only respond to your own meeting invitation';
  end if;
  if old.response = 'invited' and new.response not in ('accepted', 'declined') then
    raise exception 'Choose accept or decline for this invitation';
  end if;
  if old.response = 'accepted' and new.response not in ('accepted', 'left') then
    raise exception 'An accepted participant may only leave the meeting';
  end if;
  if old.response in ('declined', 'left') and new.response not in ('accepted', 'declined', 'left') then
    raise exception 'Invalid meeting response';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_meeting_participant_update() from public, anon, authenticated;
drop trigger if exists validate_meeting_participant_update on public.meeting_participants;
create trigger validate_meeting_participant_update before update on public.meeting_participants
  for each row execute function private.validate_meeting_participant_update();

create or replace function public.respond_to_scheduled_meeting(p_meeting_id uuid, p_response text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_meeting public.scheduled_meetings%rowtype; v_count integer;
begin
  if auth.uid() is null then raise exception 'Sign in to respond to this meeting'; end if;
  if p_response not in ('accepted', 'declined', 'left') then raise exception 'Choose accept, decline, or leave'; end if;
  select * into v_meeting from public.scheduled_meetings where id = p_meeting_id;
  if not found then raise exception 'Meeting not found'; end if;
  update public.meeting_participants set response = p_response,
    joined_at = case when p_response = 'accepted' then now() else null end
    where meeting_id = p_meeting_id and user_id = auth.uid();
  if not found then raise exception 'You are not invited to this meeting'; end if;
  select count(*) into v_count from public.meeting_participants where meeting_id = p_meeting_id and response = 'accepted';
  if v_count >= 2 and v_meeting.status = 'scheduled' then
    update public.scheduled_meetings set status = 'live' where id = p_meeting_id;
    v_meeting.status := 'live';
  elsif v_count < 2 and v_meeting.status = 'live' then
    update public.scheduled_meetings set status = 'scheduled' where id = p_meeting_id;
    v_meeting.status := 'scheduled';
  end if;
  return jsonb_build_object('id', p_meeting_id, 'status', v_meeting.status, 'accepted_count', v_count);
end;
$$;
revoke all on function public.respond_to_scheduled_meeting(uuid,text) from public, anon;
grant execute on function public.respond_to_scheduled_meeting(uuid,text) to authenticated;

create or replace function public.create_scheduled_meeting(
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_duration_minutes integer,
  p_meeting_type text,
  p_group_id uuid default null,
  p_invitee_ids uuid[] default '{}',
  p_zoom_url text default null,
  p_media_type text default 'video'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_meeting_id uuid;
  v_code text;
  v_password text;
  v_invitee uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to create a meeting'; end if;
  if length(trim(p_title)) < 2 or length(trim(p_title)) > 100 then raise exception 'Meeting title must be 2–100 characters'; end if;
  if p_duration_minutes < 5 or p_duration_minutes > 480 then raise exception 'Meeting duration must be 5 minutes to 8 hours'; end if;
  if p_meeting_type not in ('ecoguardian', 'zoom') then raise exception 'Choose an EcoGuardian or Zoom meeting'; end if;
  if p_media_type not in ('audio', 'video') then raise exception 'Choose a voice or video call'; end if;
  if p_group_id is not null and not exists (
    select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = auth.uid()
  ) then raise exception 'You are not a member of this group'; end if;
  if p_meeting_type = 'zoom' and coalesce(p_zoom_url, '') not like 'https://%' then raise exception 'Enter a secure Zoom meeting URL'; end if;

  if p_meeting_type = 'ecoguardian' then
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    v_password := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    insert into public.scheduled_meetings (created_by, group_id, title, description, starts_at, duration_minutes, meeting_type, media_type, meeting_code, password_hash)
    values (auth.uid(), p_group_id, trim(p_title), coalesce(p_description, ''), p_starts_at, p_duration_minutes,
      p_meeting_type, p_media_type, v_code, extensions.crypt(v_password, extensions.gen_salt('bf')))
    returning id into v_meeting_id;
  else
    insert into public.scheduled_meetings (created_by, group_id, title, description, starts_at, duration_minutes, meeting_type, media_type, zoom_url)
    values (auth.uid(), p_group_id, trim(p_title), coalesce(p_description, ''), p_starts_at, p_duration_minutes,
      p_meeting_type, p_media_type, trim(p_zoom_url))
    returning id into v_meeting_id;
  end if;

  insert into public.meeting_participants (meeting_id, user_id, invited_by, response, joined_at)
  values (v_meeting_id, auth.uid(), auth.uid(), 'accepted', now());
  if p_group_id is not null then
    insert into public.meeting_participants (meeting_id, user_id, invited_by, response)
    select v_meeting_id, m.user_id, auth.uid(), 'invited' from public.group_members m
    where m.group_id = p_group_id and m.user_id <> auth.uid()
      and not private.accounts_are_blocked(auth.uid(), m.user_id)
    on conflict do nothing;
  end if;
  foreach v_invitee in array coalesce(p_invitee_ids, '{}') loop
    if v_invitee <> auth.uid() and exists (select 1 from public.profiles p where p.id = v_invitee)
       and not private.accounts_are_blocked(auth.uid(), v_invitee) then
      insert into public.meeting_participants (meeting_id, user_id, invited_by, response)
      values (v_meeting_id, v_invitee, auth.uid(), 'invited') on conflict do nothing;
    end if;
  end loop;
  return jsonb_build_object('id', v_meeting_id, 'meeting_code', v_code, 'meeting_password', v_password,
    'meeting_type', p_meeting_type, 'media_type', p_media_type);
end;
$$;
revoke all on function public.create_scheduled_meeting(text,text,timestamptz,integer,text,uuid,uuid[],text,text) from public, anon;
grant execute on function public.create_scheduled_meeting(text,text,timestamptz,integer,text,uuid,uuid[],text,text) to authenticated;

create or replace function public.join_ecoguardian_meeting(p_meeting_code text, p_password text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_meeting public.scheduled_meetings%rowtype;
  v_count integer;
begin
  if auth.uid() is null then raise exception 'Sign in to join a meeting'; end if;
  select * into v_meeting from public.scheduled_meetings where meeting_code = upper(trim(p_meeting_code))
    and meeting_type = 'ecoguardian' and status in ('scheduled', 'live');
  if not found then raise exception 'Meeting ID not found or already ended'; end if;
  if extensions.crypt(coalesce(p_password, ''), v_meeting.password_hash) <> v_meeting.password_hash then
    raise exception 'Incorrect meeting password';
  end if;
  if private.accounts_are_blocked(v_meeting.created_by, auth.uid()) then raise exception 'This meeting is unavailable'; end if;
  insert into public.meeting_participants (meeting_id, user_id, invited_by, response, joined_at)
  values (v_meeting.id, auth.uid(), v_meeting.created_by, 'accepted', now())
  on conflict (meeting_id, user_id) do update set response = 'accepted', joined_at = now();
  select count(*) into v_count from public.meeting_participants where meeting_id = v_meeting.id and response = 'accepted';
  if v_count >= 2 and v_meeting.status = 'scheduled' then
    update public.scheduled_meetings set status = 'live' where id = v_meeting.id;
    v_meeting.status := 'live';
  end if;
  return jsonb_build_object('id', v_meeting.id, 'title', v_meeting.title, 'meeting_code', v_meeting.meeting_code,
    'status', v_meeting.status, 'participant_count', v_count);
end;
$$;
revoke all on function public.join_ecoguardian_meeting(text,text) from public, anon;
grant execute on function public.join_ecoguardian_meeting(text,text) to authenticated;

create table if not exists public.meeting_signals (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.scheduled_meetings(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  signal_type text not null check (signal_type in ('offer', 'answer', 'ice', 'leave')),
  payload jsonb not null default '{}'::jsonb check (pg_column_size(payload) <= 65536),
  created_at timestamptz not null default now(),
  constraint meeting_signals_not_self check (sender_id <> recipient_id)
);
create index if not exists meeting_signals_pair_idx on public.meeting_signals(meeting_id, recipient_id, created_at);
alter table public.meeting_signals enable row level security;
drop policy if exists "Meeting members can read signals" on public.meeting_signals;
create policy "Meeting members can read signals" on public.meeting_signals for select to authenticated
  using (recipient_id = auth.uid() or sender_id = auth.uid());
drop policy if exists "Accepted members can signal one another" on public.meeting_signals;
create policy "Accepted members can signal one another" on public.meeting_signals for insert to authenticated
  with check (
    sender_id = auth.uid()
    and private.is_accepted_meeting_participant(meeting_signals.meeting_id)
    and exists (select 1 from public.meeting_participants b where b.meeting_id = meeting_signals.meeting_id and b.user_id = meeting_signals.recipient_id and b.response = 'accepted')
  );
grant select, insert on public.meeting_signals to authenticated;
grant usage, select on sequence public.meeting_signals_id_seq to authenticated;

create or replace function public.end_scheduled_meeting(p_meeting_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to end this meeting'; end if;
  update public.scheduled_meetings set status = 'ended'
    where id = p_meeting_id and created_by = auth.uid() and status in ('scheduled', 'live');
  if not found then raise exception 'Only the meeting organizer can end this meeting'; end if;
  delete from public.meeting_signals where meeting_id = p_meeting_id;
end;
$$;
revoke all on function public.end_scheduled_meeting(uuid) from public, anon;
grant execute on function public.end_scheduled_meeting(uuid) to authenticated;

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null,
  title text not null,
  body text not null default '',
  resource_type text not null,
  resource_id text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  pushed_at timestamptz
);
create index if not exists user_notifications_user_recent_idx on public.user_notifications(user_id, created_at desc);
alter table public.user_notifications enable row level security;
drop policy if exists "Members can view their notifications" on public.user_notifications;
create policy "Members can view their notifications" on public.user_notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists "Members can mark their notifications read" on public.user_notifications;
create policy "Members can mark their notifications read" on public.user_notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, update (read_at) on public.user_notifications to authenticated;

create or replace function private.record_user_notification(
  p_user_id uuid, p_actor_id uuid, p_kind text, p_title text, p_body text,
  p_resource_type text, p_resource_id text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null or p_actor_id = p_user_id or private.accounts_are_blocked(p_actor_id, p_user_id) then return; end if;
  insert into public.user_notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
  values (p_user_id, p_actor_id, p_kind, p_title, left(coalesce(p_body, ''), 240), p_resource_type, p_resource_id);
end;
$$;
revoke all on function private.record_user_notification(uuid,uuid,text,text,text,text,text) from public, anon, authenticated;

create or replace function private.notify_group_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_group_name text;
begin
  select name into v_group_name from public.rescue_groups where id = new.group_id;
  insert into public.user_notifications (user_id, actor_id, kind, title, body, resource_type, resource_id)
  select m.user_id, new.sender_id, 'group_message', coalesce(v_group_name, 'Group message'), new.body, 'group_message', new.id::text
  from public.group_members m where m.group_id = new.group_id and m.user_id <> new.sender_id
    and not private.accounts_are_blocked(new.sender_id, m.user_id);
  return new;
end;
$$;
revoke all on function private.notify_group_message() from public, anon, authenticated;
drop trigger if exists notify_group_message on public.group_messages;
create trigger notify_group_message after insert on public.group_messages for each row execute function private.notify_group_message();

create or replace function private.notify_group_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text; v_owner uuid;
begin
  select name, created_by into v_name, v_owner from public.rescue_groups where id = new.group_id;
  if new.user_id <> v_owner then
    perform private.record_user_notification(new.user_id, v_owner, 'group_invite', 'Added to a group',
      coalesce(v_name, 'EcoGuardian group'), 'group', new.group_id::text);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_group_member() from public, anon, authenticated;
drop trigger if exists notify_group_member on public.group_members;
create trigger notify_group_member after insert on public.group_members for each row execute function private.notify_group_member();

create or replace function private.notify_direct_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.record_user_notification(new.recipient_id, new.sender_id, 'direct_message', 'New message',
    case when length(coalesce(new.body, '')) > 0 then new.body else 'Sent you an attachment' end,
    'direct_message', new.id::text);
  return new;
end;
$$;
revoke all on function private.notify_direct_message() from public, anon, authenticated;
drop trigger if exists notify_direct_message on public.direct_messages;
create trigger notify_direct_message after insert on public.direct_messages for each row execute function private.notify_direct_message();

create or replace function private.notify_meeting_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  if new.response = 'invited' then
    select title into v_title from public.scheduled_meetings where id = new.meeting_id;
    perform private.record_user_notification(new.user_id, new.invited_by, 'meeting_invite', 'Meeting invitation',
      coalesce(v_title, 'EcoGuardian meeting'), 'meeting', new.meeting_id::text);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_meeting_invite() from public, anon, authenticated;
drop trigger if exists notify_meeting_invite on public.meeting_participants;
create trigger notify_meeting_invite after insert on public.meeting_participants for each row execute function private.notify_meeting_invite();

create or replace function private.notify_meeting_live()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'scheduled' and new.status = 'live' then
    perform private.record_user_notification(p.user_id, auth.uid(), 'meeting_live', 'Your meeting is live',
      new.title, 'meeting', new.id::text)
    from public.meeting_participants p
    where p.meeting_id = new.id and p.response = 'accepted';
  end if;
  return new;
end;
$$;
revoke all on function private.notify_meeting_live() from public, anon, authenticated;
drop trigger if exists notify_meeting_live on public.scheduled_meetings;
create trigger notify_meeting_live after update of status on public.scheduled_meetings
  for each row execute function private.notify_meeting_live();

create or replace function private.notify_incoming_call()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.record_user_notification(new.recipient_id, new.caller_id, 'incoming_call',
    case when new.media_type = 'video' then 'Incoming video call' else 'Incoming voice call' end,
    'Open EcoGuardian Messages to answer.', 'direct_call', new.id::text);
  return new;
end;
$$;
revoke all on function private.notify_incoming_call() from public, anon, authenticated;
drop trigger if exists notify_incoming_call on public.call_sessions;
create trigger notify_incoming_call after insert on public.call_sessions for each row execute function private.notify_incoming_call();

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='rescue_groups') then alter publication supabase_realtime add table public.rescue_groups; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='group_members') then alter publication supabase_realtime add table public.group_members; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='group_messages') then alter publication supabase_realtime add table public.group_messages; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='scheduled_meetings') then alter publication supabase_realtime add table public.scheduled_meetings; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='meeting_participants') then alter publication supabase_realtime add table public.meeting_participants; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='meeting_signals') then alter publication supabase_realtime add table public.meeting_signals; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='user_notifications') then alter publication supabase_realtime add table public.user_notifications; end if;
end;
$$;

commit;
