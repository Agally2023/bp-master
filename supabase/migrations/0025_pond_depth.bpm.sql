-- New module: Pond depth audit (gauge reading and water level band: Green 1.4 m standard, Blue 1.3 m, Red below 1.3 m)
create table if not exists public.bpm_pond_depth (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.bpm_import_batches(id) on delete restrict,
  row_hash text,
  "audit_date" date,
  "audit_time" text,
  "pond" text,
  "gauge_reading" numeric,
  "water_band" text,
  "top_up" text,
  "gauge_issue" text,
  "standard_depth" numeric,
  "auditor" text,
  "comments" text,
  "iso_year" integer,
  "iso_week" integer,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists pond_depth_row_hash_uq on public.bpm_pond_depth(row_hash);
create index if not exists bpm_pond_depth_wk_idx on public.bpm_pond_depth (iso_year, iso_week);
alter table public.bpm_pond_depth enable row level security;
alter table public.bpm_pond_depth force row level security;
revoke all on public.bpm_pond_depth from anon;
create policy bpm_pond_depth_mfa on public.bpm_pond_depth as restrictive for all to authenticated using ((select public.bpm_mfa_ok())) with check ((select public.bpm_mfa_ok()));
create policy bpm_pond_depth_sel on public.bpm_pond_depth for select to authenticated using ((select public.app_role()) is not null);
create policy bpm_pond_depth_ins on public.bpm_pond_depth for insert to authenticated with check (public.can_write());
create policy bpm_pond_depth_upd on public.bpm_pond_depth for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy bpm_pond_depth_del on public.bpm_pond_depth for delete to authenticated using ((select public.is_admin()));
