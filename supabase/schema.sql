-- EcoGuardian rescue community schema.
-- Run once in the Supabase SQL editor. All community rows require a signed-in
-- user; precise report coordinates are visible to authenticated community members.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text not null unique,
  display_name text not null default 'Rescue neighbor',
  city text not null default '',
  avatar_url text not null default '',
  avatar_config jsonb not null default '{}'::jsonb,
  impact_points integer not null default 0 check (impact_points >= 0),
  created_at timestamptz not null default now()
);

create or replace function public.create_rescue_profile()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  safe_name text;
  safe_handle text;
begin
  safe_name := coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1), 'Rescue neighbor');
  safe_handle := trim(both '_' from regexp_replace(lower(coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1), 'neighbor')), '[^a-z0-9]+', '_', 'g')) || '_' || left(new.id::text, 6);
  insert into public.profiles (id, handle, display_name)
  values (new.id, safe_handle, safe_name)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists create_rescue_profile_after_signup on auth.users;
create trigger create_rescue_profile_after_signup
  after insert on auth.users
  for each row execute procedure public.create_rescue_profile();

alter table public.profiles enable row level security;
drop policy if exists "Profiles are readable by members" on public.profiles;
create policy "Profiles are readable by members" on public.profiles for select to authenticated using (true);
drop policy if exists "Members can update own profile" on public.profiles;
create policy "Members can update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
grant select, update on public.profiles to authenticated;

-- Private onboarding choices. Age range and daily goal are only readable by
-- the account owner; community profile fields remain in public.profiles.
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  age integer check (age is null or age between 1 and 120),
  age_range text not null check (age_range in ('13_17', '18_24', '25_34', '35_44', '45_plus', 'prefer_not_to_say')),
  daily_goal_minutes integer not null default 10 check (daily_goal_minutes in (5, 10, 15, 20)),
  onboarding_completed boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
drop policy if exists "Members can read own preferences" on public.user_preferences;
create policy "Members can read own preferences" on public.user_preferences for select to authenticated using (user_id = auth.uid());
drop policy if exists "Members can create own preferences" on public.user_preferences;
create policy "Members can create own preferences" on public.user_preferences for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Members can update own preferences" on public.user_preferences;
create policy "Members can update own preferences" on public.user_preferences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.user_preferences to authenticated;

create table if not exists public.rescue_reports (
  id text primary key,
  animal_name text not null default 'Animal',
  report_type text not null,
  location_area text not null,
  action_needed text not null default 'Needs rescue advice',
  animal_count integer not null default 1 check (animal_count > 0 and animal_count <= 100),
  description text not null default '',
  observed_at text not null default '',
  status text not null default 'New report',
  status_updated_at timestamptz not null default now(),
  status_updated_by uuid references auth.users(id) on delete set null,
  latitude double precision,
  longitude double precision,
  image_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint rescue_reports_valid_latitude check (latitude is null or latitude between -90 and 90),
  constraint rescue_reports_valid_longitude check (longitude is null or longitude between -180 and 180),
  constraint rescue_reports_description_length check (length(description) <= 1200)
);
alter table public.rescue_reports add column if not exists latitude double precision;
alter table public.rescue_reports add column if not exists longitude double precision;
alter table public.rescue_reports add column if not exists image_path text;
alter table public.rescue_reports add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.rescue_reports add column if not exists status_updated_at timestamptz not null default now();
alter table public.rescue_reports add column if not exists status_updated_by uuid references auth.users(id) on delete set null;
update public.rescue_reports set status = case
  when status in ('New report', 'New', 'Care needed', 'Needs help') then 'New report'
  when status in ('Help on the way', 'Being cared for', 'Rescuer responding') then 'Help on the way'
  when status in ('Animal safe', 'Safe') then 'Animal safe'
  when status in ('Resolved', 'Closed') then 'Resolved'
  else 'New report'
end;
alter table public.rescue_reports drop constraint if exists rescue_reports_status_check;
alter table public.rescue_reports add constraint rescue_reports_status_check check (status in ('New report', 'Help on the way', 'Animal safe', 'Resolved'));
alter table public.rescue_reports enable row level security;
drop policy if exists "Prototype reports are readable" on public.rescue_reports;
drop policy if exists "Prototype reports can be submitted" on public.rescue_reports;
drop policy if exists "Authenticated members can read rescue reports" on public.rescue_reports;
create policy "Authenticated members can read rescue reports" on public.rescue_reports for select to authenticated using (true);
drop policy if exists "Members can submit rescue reports" on public.rescue_reports;
create policy "Members can submit rescue reports" on public.rescue_reports for insert to authenticated with check (
  created_by = auth.uid()
  and length(location_area) between 2 and 120
  and animal_count between 1 and 100
);
grant select, insert on public.rescue_reports to authenticated;

create table if not exists public.report_helpers (
  report_id text not null references public.rescue_reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'responding' check (status in ('responding', 'arrived', 'finished')),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
alter table public.report_helpers enable row level security;
drop policy if exists "Helpers are visible to members" on public.report_helpers;
create policy "Helpers are visible to members" on public.report_helpers for select to authenticated using (true);
drop policy if exists "Members can volunteer for rescue reports" on public.report_helpers;
create policy "Members can volunteer for rescue reports" on public.report_helpers for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Members can remove own rescue help" on public.report_helpers;
create policy "Members can remove own rescue help" on public.report_helpers for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.report_helpers to authenticated;
alter table public.report_helpers replica identity full;

drop policy if exists "Report owners and responders can update rescue status" on public.rescue_reports;
create policy "Report owners and responders can update rescue status" on public.rescue_reports for update to authenticated using (
  created_by = auth.uid()
  or exists (select 1 from public.report_helpers h where h.report_id = rescue_reports.id and h.user_id = auth.uid())
) with check (
  status_updated_by = auth.uid()
  and (
    created_by = auth.uid()
    or exists (select 1 from public.report_helpers h where h.report_id = rescue_reports.id and h.user_id = auth.uid())
  )
);
grant update (status, status_updated_at, status_updated_by) on public.rescue_reports to authenticated;

create table if not exists public.animal_profiles (
  id text primary key,
  name text not null,
  species text not null,
  age text not null default 'Age unknown',
  sex text not null default 'Not listed',
  location_area text not null,
  note text not null default '',
  status text not null default 'Ask partner',
  category text not null default 'Adoption' check (category in ('Adoption', 'Foster')),
  image_url text not null default '',
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.animal_profiles enable row level security;
drop policy if exists "Published animal profiles are readable" on public.animal_profiles;
create policy "Published animal profiles are readable" on public.animal_profiles for select to authenticated using (is_published = true);
grant select on public.animal_profiles to authenticated;

create table if not exists public.community_posts (
  id text primary key,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default 'Rescue neighbor',
  body text not null,
  created_at timestamptz not null default now(),
  constraint community_posts_body_length check (length(body) between 1 and 1000)
);
alter table public.community_posts add column if not exists author_id uuid references auth.users(id) on delete set null;
alter table public.community_posts enable row level security;
drop policy if exists "Prototype community posts are readable" on public.community_posts;
drop policy if exists "Prototype community posts can be submitted" on public.community_posts;
drop policy if exists "Members can read community posts" on public.community_posts;
create policy "Members can read community posts" on public.community_posts for select to authenticated using (true);
drop policy if exists "Members can submit own community posts" on public.community_posts;
create policy "Members can submit own community posts" on public.community_posts for insert to authenticated with check (author_id = auth.uid() and length(body) between 1 and 1000);
grant select, insert on public.community_posts to authenticated;

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  constraint friend_request_not_self check (requester_id <> recipient_id),
  constraint friend_request_once unique (requester_id, recipient_id)
);
alter table public.friend_requests enable row level security;
drop policy if exists "Members can read own friend requests" on public.friend_requests;
create policy "Members can read own friend requests" on public.friend_requests for select to authenticated using (requester_id = auth.uid() or recipient_id = auth.uid());
drop policy if exists "Members can request friends" on public.friend_requests;
create policy "Members can request friends" on public.friend_requests for insert to authenticated with check (requester_id = auth.uid() and requester_id <> recipient_id and status = 'pending');
drop policy if exists "Recipients can respond to requests" on public.friend_requests;
create policy "Recipients can respond to requests" on public.friend_requests for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid() and status in ('accepted', 'declined'));
drop policy if exists "Either member can end a friendship" on public.friend_requests;
create policy "Either member can end a friendship" on public.friend_requests for delete to authenticated using (requester_id = auth.uid() or recipient_id = auth.uid());
grant select, insert, update, delete on public.friend_requests to authenticated;

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null default '',
  attachment_path text,
  attachment_name text,
  attachment_type text,
  attachment_size integer,
  created_at timestamptz not null default now(),
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  constraint direct_message_not_self check (sender_id <> recipient_id),
  constraint direct_message_content check ((length(body) between 1 and 2000) or (length(body) = 0 and attachment_path is not null)),
  constraint direct_message_attachment_metadata check (
    (attachment_path is null and attachment_name is null and attachment_type is null and attachment_size is null)
    or (attachment_path is not null and attachment_name is not null and attachment_type is not null and attachment_size between 0 and 10485760)
  )
);
create index if not exists direct_messages_pair_created_idx on public.direct_messages(sender_id, recipient_id, created_at);
alter table public.direct_messages enable row level security;
drop policy if exists "Members can read their direct messages" on public.direct_messages;
create policy "Members can read their direct messages" on public.direct_messages for select to authenticated using (sender_id = auth.uid() or recipient_id = auth.uid());
drop policy if exists "Friends can send direct messages" on public.direct_messages;
drop policy if exists "Members can message any account" on public.direct_messages;
create policy "Members can message any account" on public.direct_messages for insert to authenticated with check (
  sender_id = auth.uid()
  and sender_id <> recipient_id
  and ((length(body) between 1 and 2000) or (length(body) = 0 and attachment_path is not null))
  and (attachment_path is null or (storage.foldername(attachment_path))[1] = auth.uid()::text)
  and exists (select 1 from public.profiles recipient_profile where recipient_profile.id = recipient_id)
);
drop policy if exists "Recipients can mark direct messages read" on public.direct_messages;
create policy "Recipients can mark direct messages read" on public.direct_messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
grant select, insert on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;

create table if not exists public.impact_events (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  points integer not null check (points between 0 and 200),
  created_at timestamptz not null default now()
);
alter table public.impact_events enable row level security;
drop policy if exists "Members can see their own impact" on public.impact_events;
create policy "Members can see their own impact" on public.impact_events for select to authenticated using (user_id = auth.uid());
drop policy if exists "Members can add their own impact" on public.impact_events;
create policy "Members can add their own impact" on public.impact_events for insert to authenticated with check (user_id = auth.uid());
grant select, insert on public.impact_events to authenticated;

create or replace function public.add_impact_points()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.profiles set impact_points = impact_points + new.points where id = new.user_id;
  return new;
end;
$$;
drop trigger if exists add_impact_points_after_event on public.impact_events;
create trigger add_impact_points_after_event after insert on public.impact_events for each row execute procedure public.add_impact_points();

alter table public.rescue_reports replica identity full;
alter table public.community_posts replica identity full;
alter table public.animal_profiles replica identity full;
alter table public.friend_requests replica identity full;
alter table public.direct_messages replica identity full;

-- Enable Realtime for reports, posts, listings, friends and private messages.
do $$
declare table_name text;
begin
  foreach table_name in array array['rescue_reports', 'report_helpers', 'community_posts', 'animal_profiles', 'friend_requests', 'direct_messages'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    exception when duplicate_object then null;
      when undefined_object then raise notice 'Enable Realtime for % in the Supabase dashboard.', table_name;
    end;
  end loop;
end $$;

-- Private animal-report photos. Authenticated circle members can view them;
-- each uploader can only add or remove files inside their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rescue-report-photos', 'rescue-report-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

do $$
declare legacy_policy record;
begin
  for legacy_policy in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and cmd in ('SELECT', 'ALL')
      and coalesce(qual, '') ilike '%profile-avatars%'
      and (roles @> array['anon']::name[] or roles @> array['public']::name[])
  loop
    execute format('drop policy %I on storage.objects', legacy_policy.policyname);
  end loop;
end $$;

drop policy if exists "Members can upload rescue report photos" on storage.objects;
create policy "Members can upload rescue report photos" on storage.objects for insert to authenticated
with check (bucket_id = 'rescue-report-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Members can read rescue report photos" on storage.objects;
create policy "Members can read rescue report photos" on storage.objects for select to authenticated
using (bucket_id = 'rescue-report-photos');
drop policy if exists "Members can delete own rescue report photos" on storage.objects;
create policy "Members can delete own rescue report photos" on storage.objects for delete to authenticated
using (bucket_id = 'rescue-report-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Private profile photos. Signed-in community members can view; only the
-- account owner can upload, replace, or remove files in their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Members can read profile avatars" on storage.objects;
create policy "Members can read profile avatars" on storage.objects for select to authenticated
using (bucket_id = 'profile-avatars');
drop policy if exists "Members can upload own profile avatars" on storage.objects;
create policy "Members can upload own profile avatars" on storage.objects for insert to authenticated
with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Members can update own profile avatars" on storage.objects;
create policy "Members can update own profile avatars" on storage.objects for update to authenticated
using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Members can delete own profile avatars" on storage.objects;
create policy "Members can delete own profile avatars" on storage.objects for delete to authenticated
using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Private direct-message attachments. Files are limited to 10 MB and are
-- readable only by a sender or recipient with a matching message row.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-attachments', 'message-attachments', false, 10485760, null)
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = null;

drop policy if exists "Members can upload own message attachments" on storage.objects;
create policy "Members can upload own message attachments" on storage.objects for insert to authenticated
with check (bucket_id = 'message-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Message participants can read attachments" on storage.objects;
create policy "Message participants can read attachments" on storage.objects for select to authenticated
using (bucket_id = 'message-attachments' and exists (
  select 1 from public.direct_messages message
  where message.attachment_path = storage.objects.name
    and (message.sender_id = auth.uid() or message.recipient_id = auth.uid())
));
drop policy if exists "Members can delete own message attachments" on storage.objects;
create policy "Members can delete own message attachments" on storage.objects for delete to authenticated
using (bucket_id = 'message-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
