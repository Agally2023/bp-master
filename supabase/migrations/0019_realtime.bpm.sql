-- Live dashboards: publish every BP Master table to Supabase Realtime (row-level security still decides who receives a change).
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' and tablename like 'bpm\_%' loop
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
