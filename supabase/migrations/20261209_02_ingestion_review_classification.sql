-- =========================================================================
-- منصة نجم — المرحلة (ب): قناة الأرشفة الآلية، وطابور المراجعة، وتصنيف النموذج ٥
-- 2026-12-09
-- =========================================================================

-- 1) مصدر السجل وحالة مراجعته (على مستوى submissions لجميع النماذج)
alter table public.submissions
    add column if not exists ingest_method text not null default 'manual',
    add column if not exists source_path   text,
    add column if not exists source_hash   text,
    add column if not exists review_status text not null default 'pending',
    add column if not exists reviewed_by   uuid references auth.users(id) on delete set null,
    add column if not exists reviewed_at   timestamptz,
    add column if not exists review_note   text;

alter table public.submissions drop constraint if exists submissions_ingest_method_check;
alter table public.submissions add constraint submissions_ingest_method_check
    check (ingest_method in ('manual','auto'));
alter table public.submissions drop constraint if exists submissions_review_status_check;
alter table public.submissions add constraint submissions_review_status_check
    check (review_status in ('pending','approved','rejected','needs_info'));

-- استخراج مسار الملف المصدر من نص "مصدر الأرشفة التلقائية" المضمّن في السجلات القديمة
with src as (
    select id, concat_ws(' ', team_notes, storage_location) txt from public.form1_critical_processes
    union all select id, concat_ws(' ', objective, application_scope, input_requirements, associated_tools, expert_tips) from public.form2_knowledge_documentation
    union all select id, assessor_notes from public.form3_quality_assessment
    union all select id, concat_ws(' ', planned_goals, actual_results, root_cause_difference, lesson_learned, future_recommendation) from public.form4_lessons_learned
    union all select id, concat_ws(' ', expected_outputs, required_resources, expected_risks) from public.form5_strategic_project_plan
), p as (
    select id, btrim(substring(txt from 'مصدر الأرشفة التلقائية: ([^\]]+)')) path from src
)
update public.submissions s
set source_path = p.path
from p
where p.id = s.id and p.path is not null and s.source_path is null;

update public.submissions
set ingest_method = 'auto'
where id like 'ARC-%' or source_path is not null;

update public.submissions
set source_hash = md5(form_type || '|' || source_path)
where source_path is not null and source_hash is null;

-- القديم اليدوي يُعدّ معتمدًا، والقديم الآلي يدخل طابور المراجعة
update public.submissions set review_status = 'approved' where ingest_method = 'manual';
update public.submissions set review_status = 'pending'  where ingest_method = 'auto';

create index if not exists idx_submissions_review on public.submissions(review_status);
create index if not exists idx_submissions_source_hash on public.submissions(source_hash);

-- 2) قناة الإدخال الآلي (لا يستدعيها إلا service_role عبر الدالة الطرفية ingest-knowledge)
create or replace function public.ingest_knowledge(
    p_form_type text, p_detail jsonb, p_steps jsonb default '[]'::jsonb,
    p_source_path text default null, p_source_hash text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    v_id text;
    v_existing text;
    v_detail jsonb;
begin
    if p_form_type not in ('form1','form2','form3','form4','form5') then
        raise exception 'نوع نموذج غير معروف: %', p_form_type;
    end if;

    if p_source_hash is not null then
        select id into v_existing from public.submissions
        where source_hash = p_source_hash and form_type = p_form_type limit 1;
        if v_existing is not null then
            return jsonb_build_object('id', v_existing, 'status', 'duplicate');
        end if;
    end if;

    v_id := private.next_reference_id();
    v_detail := coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('id', v_id);

    insert into public.submissions (id, form_type, status, created_by, ingest_method, source_path, source_hash, review_status)
    values (v_id, p_form_type, 'submitted', null, 'auto', p_source_path,
            coalesce(p_source_hash, case when p_source_path is not null then md5(p_form_type || '|' || p_source_path) end),
            'pending');

    case p_form_type
        when 'form1' then insert into public.form1_critical_processes
            select * from jsonb_populate_record(null::public.form1_critical_processes, v_detail);
        when 'form2' then
            insert into public.form2_knowledge_documentation
            select * from jsonb_populate_record(null::public.form2_knowledge_documentation, v_detail);
            insert into public.form2_steps (form2_id, step_number, step_details)
            select v_id, s.ord::int, s.val
            from jsonb_array_elements_text(coalesce(p_steps, '[]'::jsonb)) with ordinality as s(val, ord)
            where btrim(s.val) <> '';
        when 'form3' then insert into public.form3_quality_assessment
            select * from jsonb_populate_record(null::public.form3_quality_assessment, v_detail);
        when 'form4' then insert into public.form4_lessons_learned
            select * from jsonb_populate_record(null::public.form4_lessons_learned, v_detail);
        when 'form5' then insert into public.form5_strategic_project_plan
            select * from jsonb_populate_record(null::public.form5_strategic_project_plan, v_detail);
    end case;

    return jsonb_build_object('id', v_id, 'status', 'created');
end;
$$;
revoke all on function public.ingest_knowledge(text, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.ingest_knowledge(text, jsonb, jsonb, text, text) to service_role;

-- 3) قرار المراجعة (للمراجعين)
create or replace function public.review_submission(p_id text, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then
        raise exception 'غير مصرح' using errcode = '42501';
    end if;
    if p_status not in ('pending','approved','rejected','needs_info') then
        raise exception 'حالة غير معروفة';
    end if;
    update public.submissions
    set review_status = p_status, review_note = p_note,
        reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
    where id = p_id;
end;
$$;
revoke all on function public.review_submission(text, text, text) from public, anon;
grant execute on function public.review_submission(text, text, text) to authenticated;

-- 4) تصنيف سجلات النموذج ٥
alter table public.form5_strategic_project_plan
    add column if not exists record_category text,
    add column if not exists category_locked boolean not null default false,
    add column if not exists possible_duplicate_of text references public.submissions(id) on delete set null on update cascade;

alter table public.form5_strategic_project_plan drop constraint if exists form5_record_category_check;
alter table public.form5_strategic_project_plan add constraint form5_record_category_check
    check (record_category in ('km_project','internal_initiative','funded_project','grant_proposal','unclassified'));

create or replace function private.classify_form5(p_name text, p_outputs text)
returns text language plpgsql immutable set search_path = '' as $$
declare
    src  text := coalesce(substring(p_outputs from 'مصدر الأرشفة التلقائية: ([^\]]+)'), '');
    nm   text := coalesce(p_name, '');
begin
    -- خطط داخلية صريحة بالاسم
    if nm ~ '^(خطة|تعديلات خطة|مسودة خطة|الخطة)' and nm !~ 'جمعية' then
        if nm ~ 'إدارة المعرفة' then return 'km_project'; end if;
        return 'internal_initiative';
    end if;
    -- مشاريع إدارة المعرفة
    if nm ~ 'إدارة المعرفة' or src ~ 'إدارة المعرفة\\.*\\إدارة المعرفة' then
        return 'km_project';
    end if;
    -- مشاريع ممولة / اتفاقيات معتمدة
    if src ~ '(اتفاقيات|تم الاعتماد|\\المعتمد|الجدول المعتمد|مشاريع الخطة|أندية الخطة|\\الاندية)' then
        return 'funded_project';
    end if;
    -- مقترحات منح واردة
    if src ~ '(مشاريع للعرض|العرض على المستشارين|عرض جديد|العرض الجديد|العرض [0-9]|استبانة المشاريع|مشاريع الوارد|وثائق الوارد|فرز مبدئي|مشاريع واردة)' then
        return 'grant_proposal';
    end if;
    -- مبادرات تطويرية داخلية
    if src ~ '(مدير القسم|المعايير والتطوير|تطوير البوابة|الاستراتيجية|الخطة التنفيذية|المحافظ|الشراكات|اجتماعات الإدارة)'
       or nm ~ '(تطوير البوابة|داشبورد|التحول الرقمي|تطوير المجال)' then
        return 'internal_initiative';
    end if;
    if src = '' and nm ~ '(غيث|منصة|بوابة)' then
        return 'internal_initiative';
    end if;
    return 'unclassified';
end;
$$;

create or replace function private.form5_auto_classify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if not coalesce(new.category_locked, false) then
        new.record_category := private.classify_form5(new.project_name, new.expected_outputs);
    end if;
    return new;
end;
$$;

drop trigger if exists trg_form5_classify on public.form5_strategic_project_plan;
create trigger trg_form5_classify
    before insert or update of project_name, expected_outputs, category_locked
    on public.form5_strategic_project_plan
    for each row execute function private.form5_auto_classify();

update public.form5_strategic_project_plan
set record_category = private.classify_form5(project_name, expected_outputs)
where not category_locked;

-- كشف التكرار المحتمل: نفس الاسم بعد التطبيع
create or replace function private.norm_ar(p text)
returns text language sql immutable set search_path = '' as $$
    select regexp_replace(
             translate(lower(coalesce(p,'')), 'أإآةىـ', 'اااهي'),
             '[^ء-يa-z0-9]+', '', 'g');
$$;

with ranked as (
    select f.id, private.norm_ar(regexp_replace(f.project_name, '^(مشروع|برنامج)\s*', '')) k,
           first_value(f.id) over (partition by private.norm_ar(regexp_replace(f.project_name, '^(مشروع|برنامج)\s*', ''))
                                   order by s.created_at, f.id) first_id
    from public.form5_strategic_project_plan f join public.submissions s on s.id = f.id
)
update public.form5_strategic_project_plan f
set possible_duplicate_of = r.first_id
from ranked r
where r.id = f.id and r.first_id <> f.id and length(r.k) > 4;

create or replace function private.form5_flag_duplicate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if new.possible_duplicate_of is null then
        select f.id into new.possible_duplicate_of
        from public.form5_strategic_project_plan f
        where f.id <> new.id
          and private.norm_ar(regexp_replace(f.project_name, '^(مشروع|برنامج)\s*', ''))
            = private.norm_ar(regexp_replace(new.project_name, '^(مشروع|برنامج)\s*', ''))
          and length(private.norm_ar(new.project_name)) > 4
        order by f.id limit 1;
    end if;
    return new;
end;
$$;
drop trigger if exists trg_form5_dup on public.form5_strategic_project_plan;
create trigger trg_form5_dup before insert on public.form5_strategic_project_plan
    for each row execute function private.form5_flag_duplicate();

create index if not exists idx_form5_category on public.form5_strategic_project_plan(record_category);
