-- Post-quantum audit ledger: append-only, hash-chained, each entry signed with ML-DSA-65 by the report service.
create table if not exists public.bpm_pqc_ledger (
  seq bigint primary key,
  kind text not null check (kind in ('import','approval','export')),
  ref text not null,
  subject jsonb not null,
  subject_sha256 text not null,
  prev_hash text not null,
  alg text not null,
  key_id text not null,
  at text not null,
  entry_hash text not null unique,
  signature text not null,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.bpm_pqc_ledger enable row level security;
alter table public.bpm_pqc_ledger force row level security;
revoke all on public.bpm_pqc_ledger from anon;
revoke update, delete, truncate on public.bpm_pqc_ledger from authenticated;
create policy bpm_pqc_ledger_mfa on public.bpm_pqc_ledger as restrictive for all to authenticated using ((select public.bpm_mfa_ok())) with check ((select public.bpm_mfa_ok()));
create policy bpm_pqc_ledger_sel on public.bpm_pqc_ledger for select to authenticated using ((select public.is_admin()));
create policy bpm_pqc_ledger_ins on public.bpm_pqc_ledger for insert to authenticated with check ((select public.is_admin()));
-- belt and braces: even a privileged session cannot rewrite history
create or replace function public.bpm_pqc_ledger_immutable() returns trigger language plpgsql as $$ begin raise exception 'the audit ledger is append-only'; end $$;
create trigger bpm_pqc_ledger_no_change before update or delete on public.bpm_pqc_ledger for each row execute function public.bpm_pqc_ledger_immutable();
