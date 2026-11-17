-- Run in the Supabase SQL Editor for an existing EcoGuardian project.
-- Adds shared rescue status tracking with owner/responder-only updates.
begin;

alter table public.rescue_reports
  add column if not exists status_updated_at timestamptz not null default now(),
  add column if not exists status_updated_by uuid references auth.users(id) on delete set null;

update public.rescue_reports set status = case
  when status in ('New report', 'New', 'Care needed', 'Needs help') then 'New report'
  when status in ('Help on the way', 'Being cared for', 'Rescuer responding') then 'Help on the way'
  when status in ('Animal safe', 'Safe') then 'Animal safe'
  when status in ('Resolved', 'Closed') then 'Resolved'
  else 'New report'
end;

alter table public.rescue_reports drop constraint if exists rescue_reports_status_check;
alter table public.rescue_reports add constraint rescue_reports_status_check
  check (status in ('New report', 'Help on the way', 'Animal safe', 'Resolved'));

drop policy if exists "Report owners and responders can update rescue status" on public.rescue_reports;
create policy "Report owners and responders can update rescue status"
  on public.rescue_reports for update to authenticated
  using (
    created_by = auth.uid()
    or exists (
      select 1 from public.report_helpers h
      where h.report_id = rescue_reports.id and h.user_id = auth.uid()
    )
  )
  with check (
    status_updated_by = auth.uid()
    and (
      created_by = auth.uid()
      or exists (
        select 1 from public.report_helpers h
        where h.report_id = rescue_reports.id and h.user_id = auth.uid()
      )
    )
  );

grant update (status, status_updated_at, status_updated_by)
  on public.rescue_reports to authenticated;
alter table public.rescue_reports replica identity full;
alter table public.report_helpers replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.report_helpers;
exception
  when duplicate_object then null;
  when undefined_object then raise notice 'Enable Realtime for report_helpers in the Supabase dashboard.';
end $$;

commit;
