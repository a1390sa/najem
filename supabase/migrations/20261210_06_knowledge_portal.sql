-- =========================================================================
-- منصة نجم — المرحلة (و): بوابة المعرفة للموظفين
-- قراءة المعرفة المعتمدة لكل موظف، وبحث عربي مطبَّع، وسجل لفجوات البحث.
-- 2026-12-10
-- =========================================================================

create extension if not exists pg_trgm with schema extensions;

-- 1) قراءة المعرفة المعتمدة لكل موظف معتمد
create policy submissions_staff_read_approved on public.submissions
    for select to authenticated
    using (private.is_staff() and review_status = 'approved');

do $$
declare t text;
begin
    foreach t in array array['form1_critical_processes','form2_knowledge_documentation',
                             'form3_quality_assessment','form4_lessons_learned','form5_strategic_project_plan']
    loop
        execute format($f$
            create policy %1$s_staff_read_approved on public.%1$I for select to authenticated
                using (private.is_staff() and exists (
                    select 1 from public.submissions s where s.id = %1$I.id and s.review_status = 'approved'));
        $f$, t);
    end loop;
end $$;

create policy form2_steps_staff_read_approved on public.form2_steps for select to authenticated
    using (private.is_staff() and exists (
        select 1 from public.submissions s where s.id = form2_steps.form2_id and s.review_status = 'approved'));

-- 2) التطبيع العربي للبحث (يبقي المسافات)
create or replace function private.norm_search(p text)
returns text language sql immutable set search_path = '' as $$
    select btrim(regexp_replace(
             regexp_replace(
               translate(lower(coalesce(p, '')), 'أإآٱةىـ', 'ااااهي'),
               '[ً-ْٰ]', '', 'g'),
             '[^ء-يa-z0-9]+', ' ', 'g'));
$$;
grant execute on function private.norm_search(text) to authenticated;

create or replace function private.strip_archive_note(p text)
returns text language sql immutable set search_path = '' as $$
    select nullif(btrim(regexp_replace(coalesce(p, ''), '\s*\[مصدر الأرشفة التلقائية:[^\]]*\]\s*', ' ', 'g')), '');
$$;
grant execute on function private.strip_archive_note(text) to authenticated;

-- 3) عرض موحّد للمعرفة (يخضع لصلاحيات المستخدم: security_invoker)
create or replace view public.knowledge_items with (security_invoker = true) as
select s.id, s.form_type, s.created_at, s.updated_at, s.review_status, s.ingest_method, s.source_path,
       x.title, x.department, x.expert, x.summary, x.category, x.extra_date,
       private.norm_search(x.title) as title_norm,
       private.norm_search(concat_ws(' ', x.title, x.department, x.expert, x.summary, x.body)) as search_norm
from public.submissions s
join lateral (
    select f.process_name as title, f.department_name as department, f.knowledge_owner_name as expert,
           private.strip_archive_note(f.team_notes) as summary,
           concat_ws(' ', f.knowledge_owner_job, f.storage_location) as body,
           f.knowledge_type as category, null::date as extra_date
    from public.form1_critical_processes f where f.id = s.id and s.form_type = 'form1'
    union all
    select f.knowledge_title, f.owning_department, f.expert_name,
           private.strip_archive_note(f.objective),
           concat_ws(' ', f.reference_code, private.strip_archive_note(f.application_scope),
                     private.strip_archive_note(f.input_requirements), private.strip_archive_note(f.associated_tools),
                     private.strip_archive_note(f.expert_tips),
                     (select string_agg(st.step_details, ' ') from public.form2_steps st where st.form2_id = f.id)),
           null, f.next_review_date
    from public.form2_knowledge_documentation f where f.id = s.id and s.form_type = 'form2'
    union all
    select f.asset_name, null, f.assessor_name,
           private.strip_archive_note(f.assessor_notes), f.accreditation_decision,
           f.accreditation_decision, f.assessment_date
    from public.form3_quality_assessment f where f.id = s.id and s.form_type = 'form3'
    union all
    select f.project_name, null, f.team_leader,
           private.strip_archive_note(f.lesson_learned),
           concat_ws(' ', private.strip_archive_note(f.planned_goals), private.strip_archive_note(f.actual_results),
                     private.strip_archive_note(f.root_cause_difference), private.strip_archive_note(f.future_recommendation)),
           f.closure_status, f.closure_date
    from public.form4_lessons_learned f where f.id = s.id and s.form_type = 'form4'
    union all
    select f.project_name, null, f.project_manager,
           private.strip_archive_note(f.expected_outputs),
           concat_ws(' ', private.strip_archive_note(f.required_resources), private.strip_archive_note(f.expected_risks)),
           f.record_category, f.target_end_date
    from public.form5_strategic_project_plan f where f.id = s.id and s.form_type = 'form5'
) x on true;

grant select on public.knowledge_items to authenticated;
revoke all on public.knowledge_items from anon;

-- 4) سجل البحث (لكشف فجوات المعرفة)
create table if not exists public.knowledge_search_log (
    id          bigserial primary key,
    query       text not null,
    query_norm  text not null,
    results     int not null,
    form_filter text,
    user_id     uuid default auth.uid() references auth.users(id) on delete set null,
    created_at  timestamptz not null default now()
);
create index if not exists idx_search_log_created on public.knowledge_search_log(created_at desc);
alter table public.knowledge_search_log enable row level security;
revoke all on public.knowledge_search_log from anon;
grant select, insert on public.knowledge_search_log to authenticated;
grant usage on sequence public.knowledge_search_log_id_seq to authenticated;
create policy search_log_insert on public.knowledge_search_log for insert to authenticated
    with check (private.is_staff() and user_id = auth.uid());
create policy search_log_reviewer_read on public.knowledge_search_log for select to authenticated
    using (private.is_reviewer());

-- 5) البحث
create or replace function public.search_knowledge(
    p_query text default '', p_form text default null, p_department text default null,
    p_limit int default 24, p_offset int default 0, p_log boolean default true)
returns table(id text, form_type text, title text, department text, expert text, summary text,
              category text, extra_date date, created_at timestamp, score real, total bigint)
language plpgsql stable security invoker set search_path = '' as $$
#variable_conflict use_column
declare
    q text := private.norm_search(p_query);
    toks text[];
begin
    if not private.is_staff() then
        raise exception 'غير مصرح' using errcode = '42501';
    end if;
    -- تفكيك الاستعلام إلى مقاطع، مع حذف "ال" التعريف من الكلمات الطويلة لتوسيع المطابقة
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
        from public.knowledge_items k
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
revoke all on function public.search_knowledge(text, text, text, int, int, boolean) from public, anon;
grant execute on function public.search_knowledge(text, text, text, int, int, boolean) to authenticated;

-- تسجيل عملية البحث (تُستدعى من الواجهة بعد ظهور النتائج)
create or replace function public.log_knowledge_search(p_query text, p_results int, p_form text default null)
returns void language plpgsql security invoker set search_path = '' as $$
begin
    if private.is_staff() and length(btrim(coalesce(p_query, ''))) >= 2 then
        insert into public.knowledge_search_log(query, query_norm, results, form_filter, user_id)
        values (left(btrim(p_query), 200), private.norm_search(p_query), p_results, p_form, auth.uid());
    end if;
end;
$$;
revoke all on function public.log_knowledge_search(text, int, text) from public, anon;
grant execute on function public.log_knowledge_search(text, int, text) to authenticated;

-- 6) العناصر المرتبطة بوثيقة
create or replace function public.related_knowledge(p_id text, p_limit int default 6)
returns table(id text, form_type text, title text, department text, score real)
language sql stable security invoker set search_path = '' as $$
    with me as (select title_norm, search_norm, department from public.knowledge_items where id = p_id)
    select k.id::text, k.form_type::text, k.title::text, k.department::text,
           (extensions.similarity(k.title_norm, me.title_norm) * 2
            + extensions.word_similarity(me.title_norm, k.search_norm)
            + case when k.department is not null and k.department = me.department then 0.3 else 0 end)::real as score
    from public.knowledge_items k, me
    where k.id <> p_id and k.review_status = 'approved'
    order by score desc
    limit least(greatest(p_limit, 1), 12);
$$;
revoke all on function public.related_knowledge(text, int) from public, anon;
grant execute on function public.related_knowledge(text, int) to authenticated;

-- 7) قائمة الإدارات المتاحة للتصفية، وإحصاءات البوابة
create or replace function public.knowledge_facets()
returns jsonb language sql stable security invoker set search_path = '' as $$
    select jsonb_build_object(
        'forms', (select coalesce(jsonb_object_agg(form_type, n), '{}') from
                   (select form_type, count(*) n from public.knowledge_items where review_status = 'approved' group by 1) f),
        'departments', (select coalesce(jsonb_agg(jsonb_build_object('name', department, 'n', n) order by n desc), '[]') from
                   (select department, count(*) n from public.knowledge_items
                    where review_status = 'approved' and department is not null and btrim(department) <> ''
                    group by 1 having count(*) >= 2) d),
        'total', (select count(*) from public.knowledge_items where review_status = 'approved')
    );
$$;
revoke all on function public.knowledge_facets() from public, anon;
grant execute on function public.knowledge_facets() to authenticated;

-- 8) فجوات البحث (للمراجعين): أكثر ما بُحث عنه دون نتائج خلال 60 يومًا
create or replace function public.search_gaps(p_days int default 60)
returns table(query text, searches bigint, users bigint, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    return query
    select min(l.query), count(*), count(distinct l.user_id), max(l.created_at)
    from public.knowledge_search_log l
    where l.results = 0 and l.created_at > now() - make_interval(days => p_days)
    group by l.query_norm
    order by count(*) desc, max(l.created_at) desc
    limit 20;
end;
$$;
revoke all on function public.search_gaps(int) from public, anon;
grant execute on function public.search_gaps(int) to authenticated;
