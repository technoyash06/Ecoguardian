-- Run in the Supabase SQL Editor after schema.sql and the existing EcoGuardian
-- migrations. Protects precise rescue pins and adds account block/report controls.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.account_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  blocked_handle text not null default '',
  blocked_display_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_user_id),
  constraint account_blocks_not_self check (blocker_id <> blocked_user_id)
);
alter table public.account_blocks add column if not exists blocked_handle text not null default '';
alter table public.account_blocks add column if not exists blocked_display_name text not null default '';
create index if not exists account_blocks_target_idx on public.account_blocks(blocked_user_id, blocker_id);
alter table public.account_blocks enable row level security;
drop policy if exists "Members can read their own blocks" on public.account_blocks;
create policy "Members can read their own blocks" on public.account_blocks
  for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "Members can block accounts" on public.account_blocks;
create policy "Members can block accounts" on public.account_blocks
  for insert to authenticated with check (blocker_id = auth.uid() and blocked_user_id <> auth.uid());
drop policy if exists "Members can unblock accounts" on public.account_blocks;
create policy "Members can unblock accounts" on public.account_blocks
  for delete to authenticated using (blocker_id = auth.uid());
grant select, insert, delete on public.account_blocks to authenticated;

create or replace function private.accounts_are_blocked(first_user_id uuid, second_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null or auth.uid() not in (first_user_id, second_user_id) then false
    else exists (
      select 1 from public.account_blocks b
      where (b.blocker_id = first_user_id and b.blocked_user_id = second_user_id)
         or (b.blocker_id = second_user_id and b.blocked_user_id = first_user_id)
    )
  end;
$$;
revoke all on function private.accounts_are_blocked(uuid, uuid) from public, anon;
grant execute on function private.accounts_are_blocked(uuid, uuid) to authenticated;

create table if not exists public.account_safety_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'impersonation', 'unsafe_content', 'other')),
  details text not null default '' check (length(details) <= 2000),
  created_at timestamptz not null default now(),
  constraint account_safety_reports_not_self check (reporter_id <> reported_user_id)
);
create index if not exists account_safety_reports_created_idx on public.account_safety_reports(created_at desc);
alter table public.account_safety_reports enable row level security;
drop policy if exists "Members can submit account safety reports" on public.account_safety_reports;
create policy "Members can submit account safety reports" on public.account_safety_reports
  for insert to authenticated with check (reporter_id = auth.uid() and reported_user_id <> auth.uid());
drop policy if exists "Members can read their own account safety reports" on public.account_safety_reports;
create policy "Members can read their own account safety reports" on public.account_safety_reports
  for select to authenticated using (reporter_id = auth.uid());
grant select, insert on public.account_safety_reports to authenticated;

-- A block works both ways for messaging and friend requests. The helper lives
-- in the non-API private schema and only answers questions involving auth.uid().
drop policy if exists "Profiles are readable by members" on public.profiles;
create policy "Profiles are readable by members" on public.profiles
  for select to authenticated using (not private.accounts_are_blocked(auth.uid(), id));

drop policy if exists "Members can read own friend requests" on public.friend_requests;
create policy "Members can read own friend requests" on public.friend_requests
  for select to authenticated using (
    (requester_id = auth.uid() or recipient_id = auth.uid())
    and not private.accounts_are_blocked(auth.uid(), case when requester_id = auth.uid() then recipient_id else requester_id end)
  );
drop policy if exists "Members can request friends" on public.friend_requests;
create policy "Members can request friends" on public.friend_requests
  for insert to authenticated with check (
    requester_id = auth.uid() and requester_id <> recipient_id
    and not private.accounts_are_blocked(requester_id, recipient_id)
    and status = 'pending'
  );
drop policy if exists "Recipients can respond to requests" on public.friend_requests;
create policy "Recipients can respond to requests" on public.friend_requests
  for update to authenticated using (
    recipient_id = auth.uid()
    and not private.accounts_are_blocked(requester_id, recipient_id)
  ) with check (
    recipient_id = auth.uid()
    and not private.accounts_are_blocked(requester_id, recipient_id)
    and status in ('accepted', 'declined')
  );

drop policy if exists "Members can read their direct messages" on public.direct_messages;
create policy "Members can read their direct messages" on public.direct_messages
  for select to authenticated using (
    (sender_id = auth.uid() or recipient_id = auth.uid())
    and not private.accounts_are_blocked(sender_id, recipient_id)
  );
drop policy if exists "Members can message any account" on public.direct_messages;
create policy "Members can message any account" on public.direct_messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and sender_id <> recipient_id
    and not private.accounts_are_blocked(sender_id, recipient_id)
    and ((length(body) between 1 and 2000) or (length(body) = 0 and attachment_path is not null))
    and (attachment_path is null or (storage.foldername(attachment_path))[1] = auth.uid()::text)
    and exists (select 1 from public.profiles recipient_profile where recipient_profile.id = recipient_id)
  );
drop policy if exists "Recipients can mark direct messages read" on public.direct_messages;
create policy "Recipients can mark direct messages read" on public.direct_messages
  for update to authenticated using (
    recipient_id = auth.uid()
    and not private.accounts_are_blocked(sender_id, recipient_id)
  ) with check (
    recipient_id = auth.uid()
    and not private.accounts_are_blocked(sender_id, recipient_id)
  );

drop policy if exists "Members can read community posts" on public.community_posts;
drop policy if exists "Prototype community posts are readable" on public.community_posts;
create policy "Members can read community posts" on public.community_posts
  for select to authenticated using (
    author_id is null or author_id = auth.uid()
    or not private.accounts_are_blocked(auth.uid(), author_id)
  );

-- The legacy coordinates are kept for compatibility with older app builds,
-- but they are rounded before they are stored or returned. Precise pins live in
-- this RLS-protected table and are visible only to a report owner or active helper.
alter table public.rescue_reports
  add column if not exists approximate_latitude double precision,
  add column if not exists approximate_longitude double precision,
  add column if not exists approximate_location_area text;

create table if not exists public.rescue_report_private_locations (
  report_id text primary key,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location_area text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.rescue_report_private_locations add column if not exists location_area text not null default '';
alter table public.rescue_report_private_locations enable row level security;
drop policy if exists "Reporters and active helpers can read exact pins" on public.rescue_report_private_locations;
create policy "Reporters and active helpers can read exact pins" on public.rescue_report_private_locations
  for select to authenticated using (
    exists (
      select 1 from public.rescue_reports r
      where r.id = rescue_report_private_locations.report_id
        and (
          r.created_by = auth.uid()
          or exists (
            select 1 from public.report_helpers h
            where h.report_id = r.id and h.user_id = auth.uid() and h.status in ('responding', 'arrived')
          )
        )
    )
  );
revoke all on public.rescue_report_private_locations from public, anon, authenticated;
grant select on public.rescue_report_private_locations to authenticated;

-- Preserve existing exact pins before rounding the public fields. On re-runs,
-- already-protected coordinates are never replaced with the rounded values.
insert into public.rescue_report_private_locations (report_id, latitude, longitude, location_area)
select r.id, r.latitude, r.longitude, coalesce(r.location_area, '')
from public.rescue_reports r
where r.latitude is not null and r.longitude is not null
  and not exists (
    select 1 from public.rescue_report_private_locations p where p.report_id = r.id
  )
on conflict (report_id) do nothing;

update public.rescue_reports
set approximate_location_area = coalesce(nullif(trim(approximate_location_area), ''), 'Approximate area'),
    approximate_latitude = coalesce(approximate_latitude, round(latitude::numeric, 2)::double precision),
    approximate_longitude = coalesce(approximate_longitude, round(longitude::numeric, 2)::double precision),
    location_area = coalesce(nullif(trim(approximate_location_area), ''), 'Approximate area'),
    latitude = round(latitude::numeric, 2)::double precision,
    longitude = round(longitude::numeric, 2)::double precision
where latitude is not null and longitude is not null;

-- Old reports without coordinates still must not expose a user-entered
-- address in the public text field.
update public.rescue_reports
set approximate_location_area = coalesce(nullif(trim(approximate_location_area), ''), 'Approximate area'),
    location_area = coalesce(nullif(trim(approximate_location_area), ''), 'Approximate area')
where latitude is null or longitude is null;

update public.rescue_reports
set latitude = null, longitude = null,
    approximate_latitude = null, approximate_longitude = null
where (latitude is null) <> (longitude is null);

create or replace function public.store_private_rescue_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.latitude is null or new.longitude is null then
    delete from public.rescue_report_private_locations where report_id = new.id;
    new.approximate_location_area := coalesce(nullif(trim(new.approximate_location_area), ''), 'Approximate area');
    new.location_area := new.approximate_location_area;
    new.approximate_latitude := null;
    new.approximate_longitude := null;
    new.latitude := null;
    new.longitude := null;
    return new;
  end if;

  insert into public.rescue_report_private_locations (report_id, latitude, longitude, location_area, updated_at)
  values (new.id, new.latitude, new.longitude, coalesce(nullif(trim(new.location_area), ''), 'Approximate area'), now())
  on conflict (report_id) do update set
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    location_area = excluded.location_area,
    updated_at = excluded.updated_at;

  new.approximate_location_area := coalesce(nullif(trim(new.approximate_location_area), ''), 'Approximate area');
  new.location_area := new.approximate_location_area;
  new.approximate_latitude := round(new.latitude::numeric, 2)::double precision;
  new.approximate_longitude := round(new.longitude::numeric, 2)::double precision;
  new.latitude := new.approximate_latitude;
  new.longitude := new.approximate_longitude;
  return new;
end;
$$;
revoke all on function public.store_private_rescue_location() from public, anon, authenticated;

create or replace function public.delete_private_rescue_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rescue_report_private_locations where report_id = old.id;
  return old;
end;
$$;
revoke all on function public.delete_private_rescue_location() from public, anon, authenticated;

drop trigger if exists store_private_rescue_location on public.rescue_reports;
drop trigger if exists store_private_rescue_location_update on public.rescue_reports;
create trigger store_private_rescue_location
  before insert on public.rescue_reports
  for each row execute function public.store_private_rescue_location();
create trigger store_private_rescue_location_update
  before update of latitude, longitude on public.rescue_reports
  for each row execute function public.store_private_rescue_location();
drop trigger if exists delete_private_rescue_location on public.rescue_reports;
create trigger delete_private_rescue_location
  after delete on public.rescue_reports
  for each row execute function public.delete_private_rescue_location();

commit;
