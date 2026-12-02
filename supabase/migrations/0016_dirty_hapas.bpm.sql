-- New module: Dirty hapas tracking (hours stayed on the dyke between hapa exchange and collection; target 24 h)
create table if not exists public.bpm_dirty_hapas (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.bpm_import_batches(id) on delete restrict,
  row_hash text,
  "pond" text,
  "hapas" integer,
  "exchange_at" timestamp,
  "collection_at" timestamp,
  "target_hours" numeric,
  "comments" text,
  "hours_on_dyke" numeric,
  "exchange_date" date,
  "collection_date" date,
  "iso_year" integer,
  "iso_week" integer,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists dirty_hapas_row_hash_uq on public.bpm_dirty_hapas(row_hash);
create index if not exists bpm_dirty_hapas_wk_idx on public.bpm_dirty_hapas (iso_year, iso_week);
alter table public.bpm_dirty_hapas enable row level security;
alter table public.bpm_dirty_hapas force row level security;
revoke all on public.bpm_dirty_hapas from anon;
create policy bpm_dirty_hapas_mfa on public.bpm_dirty_hapas as restrictive for all to authenticated using ((select public.bpm_mfa_ok())) with check ((select public.bpm_mfa_ok()));
create policy bpm_dirty_hapas_sel on public.bpm_dirty_hapas for select to authenticated using ((select public.app_role()) is not null);
create policy bpm_dirty_hapas_ins on public.bpm_dirty_hapas for insert to authenticated with check (public.can_write());
create policy bpm_dirty_hapas_upd on public.bpm_dirty_hapas for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy bpm_dirty_hapas_del on public.bpm_dirty_hapas for delete to authenticated using ((select public.is_admin()));
