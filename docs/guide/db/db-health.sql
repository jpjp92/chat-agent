-- ============================================================================
-- DB 점검 — 읽기만 한다(만들기·고치기·지우기 없음). SQL Editor 에 통째로 붙여 넣고 Run → 결과 한 칸(JSON)을 복사.
-- 이메일·대화·파일 이름은 넣지 않는다. 표 이름·크기·권한·개수만.
-- ============================================================================
with rel as (
  select n.nspname s, c.relname t, c.relkind::text k, c.oid, c.relrowsecurity rls, c.reltuples::bigint est
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r', 'p', 'v', 'm', 'f') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'
)
select jsonb_pretty(jsonb_build_object(
  'db', jsonb_build_object('size', pg_size_pretty(pg_database_size(current_database())), 'version', current_setting('server_version'),
        'stats_reset', (select stats_reset from pg_stat_database where datname = current_database())),
  'schemas', (select jsonb_object_agg(s, x) from (select s, jsonb_build_object('relations', count(*), 'size', pg_size_pretty(sum(case when k in ('r', 'p', 'm') then pg_total_relation_size(oid) else 0 end))) x from rel group by s) a),
  -- Supabase 가 관리하는 스키마 — 이름·행·크기만(우리가 만든 표가 섞였는지, 무엇이 자리를 차지하는지)
  'managed', (select jsonb_object_agg(s, x) from (select r.s, jsonb_agg(r.t || ' · ' || r.k || ' · ' || coalesce(st.n_live_tup, r.est) || ' · ' || case when r.k in ('r', 'p', 'm') then pg_size_pretty(pg_total_relation_size(r.oid)) else '-' end order by r.t) x
      from rel r left join pg_stat_all_tables st on st.relid = r.oid
     where r.s in ('auth', 'storage', 'realtime', 'vault', 'extensions', 'graphql', 'graphql_public', 'net', 'cron', 'pgsodium', 'pgbouncer', 'supabase_functions', 'supabase_migrations') group by r.s) m),
  'schema_owners', (select jsonb_object_agg(nspname, nspowner::regrole::text) from pg_namespace where nspname not like 'pg_%' and nspname <> 'information_schema'),
  'relations', (select jsonb_agg(jsonb_build_object('name', r.s || '.' || r.t, 'kind', r.k, 'rows', coalesce(st.n_live_tup, r.est), 'dead', st.n_dead_tup,
        'size', case when r.k in ('r', 'p', 'm') then pg_size_pretty(pg_total_relation_size(r.oid)) end, 'rls', r.rls,
        'policies', (select count(*) from pg_policy p where p.polrelid = r.oid),
        'seq_scan', st.seq_scan, 'idx_scan', st.idx_scan, 'ins', st.n_tup_ins, 'upd', st.n_tup_upd, 'del', st.n_tup_del,
        'vacuum', greatest(st.last_vacuum, st.last_autovacuum)::date,
        'anon', has_table_privilege('anon', r.oid, 'select'), 'authed', has_table_privilege('authenticated', r.oid, 'select')) order by r.s, r.t)
      from rel r left join pg_stat_all_tables st on st.relid = r.oid
     where r.s not in ('auth', 'storage', 'realtime', 'vault', 'extensions', 'graphql', 'graphql_public', 'net', 'cron', 'pgsodium', 'pgbouncer', 'supabase_functions', 'supabase_migrations')),
  'indexes', (select jsonb_agg(jsonb_build_object('t', schemaname || '.' || relname, 'i', indexrelname, 'scans', idx_scan, 'size', pg_size_pretty(pg_relation_size(indexrelid))) order by relname, indexrelname)
      from pg_stat_user_indexes where schemaname in ('public', 'admin')),
  'fk_without_index', (select jsonb_agg(c.conrelid::regclass::text || ' · ' || c.conname) from pg_constraint c
     where c.contype = 'f' and c.connamespace = 'public'::regnamespace
       and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])),
  'policies', (select jsonb_agg(schemaname || '.' || tablename || ' · ' || policyname || ' · ' || cmd || ' · ' || array_to_string(roles, ',') order by schemaname, tablename, policyname) from pg_policies where schemaname in ('public', 'admin', 'storage')),
  'functions', (select jsonb_agg(jsonb_build_object('f', p.oid::regprocedure::text, 'definer', p.prosecdef, 'path', array_to_string(p.proconfig, ','),
        'anon', has_function_privilege('anon', p.oid, 'execute'), 'authed', has_function_privilege('authenticated', p.oid, 'execute')) order by p.proname)
      from pg_proc p where p.pronamespace in (select oid from pg_namespace where nspname in ('public', 'admin'))
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  'triggers', (select jsonb_agg(tgrelid::regclass::text || ' · ' || tgname || ' · ' || tgfoid::regproc::text) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where not tgisinternal and n.nspname in ('public', 'admin', 'auth')),
  'event_triggers', (select jsonb_agg(evtname || ' · ' || evtfoid::regproc::text) from pg_event_trigger),
  'extensions', (select jsonb_object_agg(extname, extversion) from pg_extension),
  'realtime_tables', (select jsonb_agg(schemaname || '.' || tablename) from pg_publication_tables where pubname = 'supabase_realtime'),
  'storage', (select jsonb_object_agg(bucket_id, x) from (select bucket_id, jsonb_build_object('files', count(*), 'size', pg_size_pretty(sum((metadata ->> 'size')::bigint)), 'last', max(created_at)::date) x from storage.objects group by bucket_id) b),
  -- 어느 대화에도 안 나오는 첨부(보내지 않은 파일·삭제 실패). 약 사진 캐시는 뺀다. to_jsonb — attachment_paths 칸이 없는 DB 에서도 돈다
  'orphan_files', (with used as (
        select split_part(m.attachment_url, '/storage/v1/object/public/', 2) p from public.chat_messages m where m.attachment_url like '%/storage/v1/object/public/%'
        union select jsonb_array_elements_text(case when jsonb_typeof(to_jsonb(m) -> 'attachment_paths') = 'array' then to_jsonb(m) -> 'attachment_paths' else '[]' end) from public.chat_messages m where m.attachment_url is not null)
      select jsonb_build_object('files', count(*), 'size', pg_size_pretty(coalesce(sum((o.metadata ->> 'size')::bigint), 0)), 'last', max(o.created_at)::date)
        from storage.objects o where o.bucket_id in ('chat-imgs', 'chat-videos', 'chat-docs') and o.name not like 'drug-cache/%'
         and not exists (select 1 from used where used.p = o.bucket_id || '/' || o.name)),
  'auth', (select jsonb_build_object('users', count(*), 'anonymous', count(*) filter (where is_anonymous),
        'anon_active_7d', count(*) filter (where is_anonymous and last_sign_in_at > now() - interval '7 days'),
        'sessions', (select count(*) from auth.sessions), 'refresh_tokens', (select count(*) from auth.refresh_tokens)) from auth.users)
)) as report;
