-- =========================================================================
-- منصة نجم — المرحلة (ز): فهرس بحث مُجهّز مسبقًا لتسريع البوابة
-- بدل حساب التطبيع لكل سجل عند كل بحث، يُبنى فهرس يُحدَّث كل 5 دقائق.
-- دوال البوابة تقرأ منه وتقتصر صراحةً على المعرفة المعتمدة وعلى الموظفين المعتمدين.
-- 2026-12-10
-- =========================================================================

create materialized view if not exists private.knowledge_index as
select id, form_type, created_at, review_status, title, department, expert,
       left(summary, 600) as summary, category, extra_date, title_norm, search_norm
from public.knowledge_items
where review_status = 'approved';

create unique index if not exists uq_knowledge_index_id on private.knowledge_index(id);
create index if not exists idx_knowledge_index_trgm on private.knowledge_index using gin (search_norm extensions.gin_trgm_ops);
create index if not exists idx_knowledge_index_title_trgm on private.knowledge_index using gin (title_norm extensions.gin_trgm_ops);
create index if not exists idx_knowledge_index_form on private.knowledge_index(form_type);
revoke all on private.knowledge_index from public, anon, authenticated;

create or replace function private.refresh_knowledge_index()
returns void language plpgsql security definer set search_path = '' as $$
begin
    refresh materialized view concurrently private.knowledge_index;
end;
$$;
revoke all on function private.refresh_knowledge_index() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'najem-knowledge-index';
select cron.schedule('najem-knowledge-index', '*/5 * * * *', $$select private.refresh_knowledge_index();$$);

-- تحديث فوري يدوي للمراجعين (مثلًا بعد اعتماد دفعة كبيرة)
create or replace function public.refresh_portal_index()
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    perform private.refresh_knowledge_index();
end;
$$;
revoke all on function public.refresh_portal_index() from public, anon;
grant execute on function public.refresh_portal_index() to authenticated;

-- البحث من الفهرس
create or replace function public.search_knowledge(
    p_query text default '', p_form text default null, p_department text default null,
    p_limit int default 24, p_offset int default 0, p_log boolean default true)
returns table(id text, form_type text, title text, department text, expert text, summary text,
              category text, extra_date date, created_at timestamp, score real, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
    q text := private.norm_search(p_query);
    toks text[];
begin
    if not private.is_staff() then
        raise exception 'غير مصرح' using errcode = '42501';
    end if;
    select coalesce(array_agg(case when length(w) > 4 and w like 'ال%' then substr(w, 3) else w end), '{}')
      into toks
      from unnest(string_to_array(q, ' ')) w where length(w) >= 2;

    return query
    with base as (
        select k.*,
               case when q = '' then 0::real
                    else (case when k.title_norm like '%' || q || '%' then 3 else 0 end
                          + (select count(*) from unnest(toks) t where k.title_norm like '%' || t || '%') * 1.0
                          + extensions.word_similarity(q, k.search_norm) * 2
                          + extensions.similarity(q, k.title_norm) * 2)::real
               end as score
        from private.knowledge_index k
        where k.review_status = 'approved'
          and (p_form is null or k.form_type = p_form)
          and (p_department is null or k.department = p_department)
          and (q = ''
               or (cardinality(toks) > 0 and not exists (
                      select 1 from unnest(toks) t where k.search_norm not like '%' || t || '%'))
               or extensions.word_similarity(q, k.search_norm) > 0.45)
    )
    select b.id::text, b.form_type::text, b.title::text, b.department::text, b.expert::text,
           left(b.summary, 400), b.category::text, b.extra_date, b.created_at, b.score,
           count(*) over ()
    from base b
    order by b.score desc, b.created_at desc
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.related_knowledge(p_id text, p_limit int default 6)
returns table(id text, form_type text, title text, department text, score real)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
    if not private.is_staff() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    return query
    with me as (select title_norm, department from private.knowledge_index where id = p_id)
    select k.id::text, k.form_type::text, k.title::text, k.department::text,
           (extensions.similarity(k.title_norm, me.title_norm) * 2
            + extensions.word_similarity(me.title_norm, k.search_norm)
            + case when k.department is not null and k.department = me.department then 0.3 else 0 end)::real as score
    from private.knowledge_index k, me
    where k.id <> p_id
    order by score desc
    limit least(greatest(p_limit, 1), 12);
end;
$$;

create or replace function public.knowledge_facets()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
    if not private.is_staff() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    return jsonb_build_object(
        'forms', (select coalesce(jsonb_object_agg(form_type, n), '{}') from
                   (select form_type, count(*) n from private.knowledge_index group by 1) f),
        'departments', (select coalesce(jsonb_agg(jsonb_build_object('name', department, 'n', n) order by n desc), '[]') from
                   (select department, count(*) n from private.knowledge_index
                    where department is not null and btrim(department) <> ''
                    group by 1 having count(*) >= 2) d),
        'total', (select count(*) from private.knowledge_index)
    );
end;
$$;

revoke all on function public.search_knowledge(text, text, text, int, int, boolean), public.related_knowledge(text, int),
                       public.knowledge_facets() from public, anon;
grant execute on function public.search_knowledge(text, text, text, int, int, boolean), public.related_knowledge(text, int),
                          public.knowledge_facets() to authenticated;
