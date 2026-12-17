-- Sign-in log, security additions: failed attempts and the client IP address.
-- The IP is read on the server from the request headers, so a client cannot fake it, and the time is always the server's time.
alter table public.bpm_login_log add column if not exists ip text;
alter table public.bpm_login_log add column if not exists detail text;
alter table public.bpm_login_log alter column user_id drop not null;
alter table public.bpm_login_log alter column user_id drop default;
alter table public.bpm_login_log drop constraint if exists bpm_login_log_event_check;
alter table public.bpm_login_log add constraint bpm_login_log_event_check check (event in ('sign_in', 'session_resumed', 'sign_out', 'idle_sign_out', 'failed_sign_in'));
create index if not exists bpm_login_log_ip on public.bpm_login_log (ip, at desc);

create or replace function public.bpm_client_ip() returns text language sql stable set search_path = '' as $$
  select nullif(trim(split_part(coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1)), '')
$$;

create or replace function public.bpm_login_log_stamp() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.at := now();
  new.ip := public.bpm_client_ip();
  if new.user_id is null and new.event <> 'failed_sign_in' then new.user_id := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists bpm_login_log_stamp on public.bpm_login_log;
create trigger bpm_login_log_stamp before insert on public.bpm_login_log for each row execute function public.bpm_login_log_stamp();

-- A person who fails to sign in is not signed in, so the app records the attempt through this function (callable before sign-in).
-- It stores only the email typed and a short reason, never the password, and stops recording after 30 failures a minute from one address so it cannot be used to flood the log.
create or replace function public.bpm_log_failed_login(p_email text, p_detail text, p_device text, p_ua text) returns void language plpgsql security definer set search_path = '' as $$
declare v_ip text := public.bpm_client_ip();
begin
  if v_ip is not null and (select count(*) from public.bpm_login_log l where l.event = 'failed_sign_in' and l.ip = v_ip and l.at > now() - interval '1 minute') >= 30 then return; end if;
  insert into public.bpm_login_log (user_id, email, event, detail, device, user_agent)
  values (null, left(lower(trim(coalesce(p_email, ''))), 200), 'failed_sign_in', left(coalesce(p_detail, ''), 200), left(coalesce(p_device, ''), 100), left(coalesce(p_ua, ''), 300));
end $$;
revoke all on function public.bpm_log_failed_login(text, text, text, text) from public;
grant execute on function public.bpm_log_failed_login(text, text, text, text) to anon, authenticated;
