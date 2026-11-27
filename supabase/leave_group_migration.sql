-- Run after groups_meetings_migration.sql.
-- Lets a member leave a rescue group. If its creator leaves, ownership moves
-- to the longest-standing remaining member; an empty group is removed.
begin;

create or replace function public.leave_rescue_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_creator uuid;
  v_next_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'You must sign in to leave a group.';
  end if;

  select g.created_by into v_creator
  from public.rescue_groups g
  where g.id = p_group_id
  for update;

  if not found then
    raise exception 'This group no longer exists.';
  end if;

  if not exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = auth.uid()
  ) then
    raise exception 'You are not a member of this group.';
  end if;

  if v_creator = auth.uid() then
    select m.user_id into v_next_owner
    from public.group_members m
    where m.group_id = p_group_id and m.user_id <> auth.uid()
    order by case when m.role = 'admin' then 0 else 1 end, m.joined_at, m.user_id
    limit 1;

    if v_next_owner is null then
      delete from public.rescue_groups where id = p_group_id;
      return;
    end if;

    update public.rescue_groups set created_by = v_next_owner where id = p_group_id;
    update public.group_members set role = 'admin'
    where group_id = p_group_id and user_id = v_next_owner;
  end if;

  delete from public.group_members
  where group_id = p_group_id and user_id = auth.uid();
end;
$$;

revoke all on function public.leave_rescue_group(uuid) from public, anon;
grant execute on function public.leave_rescue_group(uuid) to authenticated;

commit;
