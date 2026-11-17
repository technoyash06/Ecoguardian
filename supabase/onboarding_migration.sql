-- Run in Supabase SQL Editor for an existing EcoGuardian project. Safe to run
-- again. Keeps onboarding choices private and permits direct messages between
-- any two signed-in EcoGuardian accounts.
begin;

alter table public.profiles
  add column if not exists avatar_config jsonb not null default '{}'::jsonb;

create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  age integer check (age is null or age between 1 and 120),
  age_range text not null check (age_range in ('13_17', '18_24', '25_34', '35_44', '45_plus', 'prefer_not_to_say')),
  daily_goal_minutes integer not null default 10 check (daily_goal_minutes in (5, 10, 15, 20)),
  onboarding_completed boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.user_preferences
  add column if not exists age integer check (age is null or age between 1 and 120);

alter table public.user_preferences enable row level security;
drop policy if exists "Members can read own preferences" on public.user_preferences;
create policy "Members can read own preferences" on public.user_preferences
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Members can create own preferences" on public.user_preferences;
create policy "Members can create own preferences" on public.user_preferences
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Members can update own preferences" on public.user_preferences;
create policy "Members can update own preferences" on public.user_preferences
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.user_preferences to authenticated;

-- Profile photos are private to signed-in EcoGuardian members. Owners can
-- upload and manage only files stored beneath their own user-id folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Remove any older anonymous profile-avatar read policy so the bucket remains private.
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

-- Message attachments are private and can be opened only by the two accounts
-- in the message. The client limits uploads to 10 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-attachments', 'message-attachments', false, 10485760, null)
on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = null;

drop policy if exists "Members can upload own message attachments" on storage.objects;
create policy "Members can upload own message attachments" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Members can delete own message attachments" on storage.objects;
create policy "Members can delete own message attachments" on storage.objects for delete to authenticated
  using (bucket_id = 'message-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

alter table public.direct_messages
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_type text,
  add column if not exists attachment_size integer,
  add column if not exists delivered_at timestamptz not null default now(),
  add column if not exists read_at timestamptz;
alter table public.direct_messages alter column body set default '';
alter table public.direct_messages drop constraint if exists direct_messages_body_check;
alter table public.direct_messages drop constraint if exists direct_message_content;
alter table public.direct_messages drop constraint if exists direct_message_attachment_metadata;
alter table public.direct_messages
  add constraint direct_message_content check ((length(body) between 1 and 2000) or (length(body) = 0 and attachment_path is not null)),
  add constraint direct_message_attachment_metadata check (
    (attachment_path is null and attachment_name is null and attachment_type is null and attachment_size is null)
    or (attachment_path is not null and attachment_name is not null and attachment_type is not null and attachment_size between 0 and 10485760)
  );
drop policy if exists "Message participants can read attachments" on storage.objects;
create policy "Message participants can read attachments" on storage.objects for select to authenticated
  using (bucket_id = 'message-attachments' and exists (
    select 1 from public.direct_messages message
    where message.attachment_path = storage.objects.name
      and (message.sender_id = auth.uid() or message.recipient_id = auth.uid())
  ));

-- The old policy required an accepted friend request. Replace it so a member
-- can message any other account found by its EcoGuardian handle.
drop policy if exists "Friends can send direct messages" on public.direct_messages;
drop policy if exists "Members can message any account" on public.direct_messages;
create policy "Members can message any account" on public.direct_messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and sender_id <> recipient_id
    and ((length(body) between 1 and 2000) or (length(body) = 0 and attachment_path is not null))
    and (attachment_path is null or (storage.foldername(attachment_path))[1] = auth.uid()::text)
    and exists (select 1 from public.profiles recipient_profile where recipient_profile.id = recipient_id)
  );
drop policy if exists "Recipients can mark direct messages read" on public.direct_messages;
create policy "Recipients can mark direct messages read" on public.direct_messages
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
grant select, insert on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;
alter table public.direct_messages replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages'
    ) then
    execute 'alter publication supabase_realtime add table public.direct_messages';
  end if;
end $$;

commit;
