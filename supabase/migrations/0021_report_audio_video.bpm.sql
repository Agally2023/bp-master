-- Voice comments on report slides and the MP4 videos made from approved reports (private buckets, same rules as the report images).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('bpm-report-audio','bpm-report-audio', false, 10485760, array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-m4a','video/webm']),
  ('bpm-report-videos','bpm-report-videos', false, 52428800, array['video/mp4'])
on conflict (id) do nothing;

create policy bpm_raud_read  on storage.objects for select to authenticated
  using (bucket_id in ('bpm-report-audio','bpm-report-videos') and public.app_role() is not null and (auth.jwt()->>'aal')='aal2');
create policy bpm_raud_write on storage.objects for insert to authenticated
  with check (bucket_id in ('bpm-report-audio','bpm-report-videos') and public.can_write() and (auth.jwt()->>'aal')='aal2');
create policy bpm_raud_upd   on storage.objects for update to authenticated
  using (bucket_id in ('bpm-report-audio','bpm-report-videos') and public.can_write() and (auth.jwt()->>'aal')='aal2');
create policy bpm_raud_del   on storage.objects for delete to authenticated
  using (bucket_id in ('bpm-report-audio','bpm-report-videos') and public.is_admin() and (auth.jwt()->>'aal')='aal2');

-- later: NotebookLM overviews uploaded back to a report can be long, so audio may be up to 50 MB
update storage.buckets set file_size_limit = 52428800,
  allowed_mime_types = array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/x-m4a','audio/aac','video/webm']
where id = 'bpm-report-audio';

-- later: the rules above used a raw aal2 check, which rejected users without a second factor (HTTP 400 on save).
-- They were recreated with the same sign-in rule as the report images:  (select bpm_mfa_ok())  in place of  (auth.jwt()->>'aal')='aal2'.
