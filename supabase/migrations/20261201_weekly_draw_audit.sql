-- Audit trail for weekly draw actions taken by admins (who added/removed a
-- winner, whether the congratulations email was sent, and when).

create table if not exists public.weekly_draw_audit (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  winner_name text,
  week_start_date date,
  user_id text,
  notify_sent boolean,
  actor text,
  details jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists weekly_draw_audit_created_idx
  on public.weekly_draw_audit (created_at desc);

alter table public.weekly_draw_audit enable row level security;

drop policy if exists "Service role manages weekly draw audit" on public.weekly_draw_audit;
create policy "Service role manages weekly draw audit"
  on public.weekly_draw_audit for all
  to service_role
  using (true)
  with check (true);

grant all on public.weekly_draw_audit to service_role;
