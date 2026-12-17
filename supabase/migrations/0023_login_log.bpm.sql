-- Sign-in activity: who signed in or out of BP Master, when, and from what device. Everyone can add a row for themselves; only administrators can read the log.
create table if not exists public.bpm_login_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null default auth.uid(),
  email text,
  full_name text,
  role text,
  event text not null check (event in ('sign_in', 'session_resumed', 'sign_out', 'idle_sign_out')),
  device text,
  user_agent text
);
create index if not exists bpm_login_log_at on public.bpm_login_log (at desc);
create index if not exists bpm_login_log_user on public.bpm_login_log (user_id, at desc);
alter table public.bpm_login_log enable row level security;
drop policy if exists login_log_ins on public.bpm_login_log;
create policy login_log_ins on public.bpm_login_log for insert to authenticated with check (user_id = auth.uid());
drop policy if exists login_log_sel on public.bpm_login_log;
create policy login_log_sel on public.bpm_login_log for select to authenticated using (public.is_admin());
drop policy if exists bpm_login_log_mfa on public.bpm_login_log;
create policy bpm_login_log_mfa on public.bpm_login_log as restrictive to authenticated using ((select public.bpm_mfa_ok()));
