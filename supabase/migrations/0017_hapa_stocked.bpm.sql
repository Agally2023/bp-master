-- New module: hapas installed (Hapa Stocked tab of the hapa exchange file)
create table if not exists public.bpm_hapa_stocked (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.bpm_import_batches(id) on delete restrict,
  row_hash text,
  "stocking_date" date,
  "pond" text,
  "to_install" integer,
  "hapa_size" text,
  "actual_date" date,
  "stocked_incubation" integer,
  "stocked_pond_fry" integer,
  "number_installed" integer,
  "days_delayed" numeric,
  "difference" numeric,
  "comments" text,
  "rejected" integer,
  "iso_year" integer,
  "iso_week" integer,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists hapa_stocked_row_hash_uq on public.bpm_hapa_stocked(row_hash);
create index if not exists bpm_hapa_stocked_wk_idx on public.bpm_hapa_stocked (iso_year, iso_week);
alter table public.bpm_hapa_stocked enable row level security;
alter table public.bpm_hapa_stocked force row level security;
revoke all on public.bpm_hapa_stocked from anon;
create policy bpm_hapa_stocked_mfa on public.bpm_hapa_stocked as restrictive for all to authenticated using ((select public.bpm_mfa_ok())) with check ((select public.bpm_mfa_ok()));
create policy bpm_hapa_stocked_sel on public.bpm_hapa_stocked for select to authenticated using ((select public.app_role()) is not null);
create policy bpm_hapa_stocked_ins on public.bpm_hapa_stocked for insert to authenticated with check (public.can_write());
create policy bpm_hapa_stocked_upd on public.bpm_hapa_stocked for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy bpm_hapa_stocked_del on public.bpm_hapa_stocked for delete to authenticated using ((select public.is_admin()));
