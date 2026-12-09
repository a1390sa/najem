-- =========================================================================
-- منصة نجم — المرحلة (ج): محرّك الالتزامات المعرفية (رعاية المعرفة الضمنية)
-- يولّد مهام إلزامية تلقائيًا، ويسندها، ويصعّدها، ويغلقها عند تحقق شرطها.
-- 2026-12-09
-- =========================================================================

create extension if not exists pg_cron;

-- تحسين تصنيف النموذج ٥: مجلدات "مشاريع" و"خطة" تخص مشاريع ممولة ضمن خطة غيث
create or replace function private.classify_form5(p_name text, p_outputs text)
returns text language plpgsql immutable set search_path = '' as $$
declare
    src  text := coalesce(substring(p_outputs from 'مصدر الأرشفة التلقائية: ([^\]]+)'), '');
    nm   text := coalesce(p_name, '');
begin
    if nm ~ '^(خطة|تعديلات خطة|مسودة خطة|الخطة)' and nm !~ 'جمعية' then
        if nm ~ 'إدارة المعرفة' then return 'km_project'; end if;
        return 'internal_initiative';
    end if;
    if nm ~ 'إدارة المعرفة' or src ~ 'إدارة المعرفة\\.*\\إدارة المعرفة' then
        return 'km_project';
    end if;
    if src ~ '(اتفاقيات|تم الاعتماد|\\المعتمد|الجدول المعتمد|مشاريع الخطة|أندية الخطة|\\الاندية)' then
        return 'funded_project';
    end if;
    if src ~ '(مشاريع للعرض|العرض على المستشارين|عرض جديد|العرض الجديد|العرض [0-9]|استبانة المشاريع|مشاريع الوارد|وثائق الوارد|فرز مبدئي|مشاريع واردة)' then
        return 'grant_proposal';
    end if;
    if src ~ '(مدير القسم|المعايير والتطوير|تطوير البوابة|الاستراتيجية|الخطة التنفيذية|المحافظ|الشراكات|اجتماعات الإدارة|الارشيف)'
       or nm ~ '(تطوير البوابة|داشبورد|التحول الرقمي|تطوير المجال)' then
        return 'internal_initiative';
    end if;
    if src ~ '\\(مشاريع|خطة)\\' then
        return 'funded_project';
    end if;
    if src = '' and nm ~ '(غيث|منصة|بوابة)' then
        return 'internal_initiative';
    end if;
    return 'unclassified';
end;
$$;
update public.form5_strategic_project_plan
set record_category = private.classify_form5(project_name, expected_outputs)
where not category_locked;

-- 1) جدول المهام المعرفية
create table if not exists public.knowledge_tasks (
    id              bigserial primary key,
    task_type       text not null check (task_type in
                    ('document_tacit','lessons_learned','review_overdue','knowledge_transfer')),
    source_id       text references public.submissions(id) on delete cascade on update cascade,
    title           text not null,
    details         text,
    target_form     text check (target_form in ('form1','form2','form3','form4','form5')),
    assignee_name   text,
    assignee_id     uuid references auth.users(id) on delete set null,
    department      text,
    priority        text not null default 'normal' check (priority in ('normal','high')),
    due_date        date not null,
    status          text not null default 'open' check (status in ('open','done','dismissed')),
    escalation_level int not null default 0,
    completed_submission text references public.submissions(id) on delete set null on update cascade,
    completed_at    timestamptz,
    dismissed_reason text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create unique index if not exists uq_knowledge_tasks_source
    on public.knowledge_tasks(task_type, source_id) where source_id is not null;
create index if not exists idx_knowledge_tasks_assignee on public.knowledge_tasks(assignee_id, status);
create index if not exists idx_knowledge_tasks_status on public.knowledge_tasks(status, due_date);

alter table public.knowledge_tasks enable row level security;
revoke all on public.knowledge_tasks from anon;

create policy knowledge_tasks_select on public.knowledge_tasks for select to authenticated
    using (private.is_reviewer() or assignee_id = auth.uid());
create policy knowledge_tasks_reviewer_write on public.knowledge_tasks for all to authenticated
    using (private.is_reviewer()) with check (private.is_reviewer());

-- 2) مطابقة اسم المسؤول المسجّل في السجل بحساب موظف
create or replace function private.match_user_by_name(p_name text)
returns uuid language sql stable security definer set search_path = '' as $$
    select p.id from public.profiles p
    where p.full_name is not null
      and length(private.norm_ar(p.full_name)) > 5
      and p.role in ('employee','reviewer','admin')
      and (private.norm_ar(p_name) like '%' || private.norm_ar(p.full_name) || '%'
           or private.norm_ar(p.full_name) like '%' || private.norm_ar(p_name) || '%')
    order by length(p.full_name) desc
    limit 1;
$$;

-- 3) المولّد اليومي
create or replace function private.generate_knowledge_tasks()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    v_created int := 0; v_closed int := 0; v_n int;
begin
    -- (أ) توثيق المعرفة الضمنية للعمليات الحرجة
    insert into public.knowledge_tasks (task_type, source_id, title, details, target_form,
                                        assignee_name, department, priority, due_date)
    select 'document_tacit', f.id,
           'توثيق المعرفة الضمنية: ' || f.process_name,
           'عملية حرجة معرفتها ضمنية وحالة توثيقها: ' ||
               case f.documentation_status when 'undocumented' then 'غير موثقة' else 'موثقة جزئيًا' end ||
               '. المطلوب توثيقها في نموذج (٢) مع الخطوات ونصائح الخبير.',
           'form2', f.knowledge_owner_name, f.department_name,
           case when f.risk_level = 'very_high' then 'high' else 'normal' end,
           current_date + case when f.risk_level = 'very_high' then 14 else 30 end
    from public.form1_critical_processes f
    join public.submissions s on s.id = f.id
    where f.knowledge_type = 'implicit'
      and coalesce(f.documentation_status, 'undocumented') <> 'documented_approved'
      and s.review_status <> 'rejected'
    on conflict do nothing;
    get diagnostics v_n = row_count; v_created := v_created + v_n;

    -- (ب) الدروس المستفادة للمشاريع المنتهية
    insert into public.knowledge_tasks (task_type, source_id, title, details, target_form,
                                        assignee_name, department, due_date)
    select 'lessons_learned', f.id,
           'تسجيل الدروس المستفادة: ' || f.project_name,
           'انتهى المشروع في ' || to_char(f.target_end_date, 'YYYY-MM-DD') ||
               '. المطلوب جلسة مراجعة ما بعد التنفيذ وتسجيل نتائجها في نموذج (٤).',
           'form4', f.project_manager, null,
           greatest(f.target_end_date + 14, current_date + 14)
    from public.form5_strategic_project_plan f
    join public.submissions s on s.id = f.id
    where f.target_end_date < current_date
      and f.record_category in ('km_project','internal_initiative','funded_project')
      and f.possible_duplicate_of is null
      and s.review_status <> 'rejected'
      and not exists (
          select 1 from public.form4_lessons_learned l
          where private.norm_ar(l.project_name) like '%' || private.norm_ar(regexp_replace(f.project_name, '^(مشروع|برنامج)\s*', '')) || '%')
    on conflict do nothing;
    get diagnostics v_n = row_count; v_created := v_created + v_n;

    -- (ج) مراجعة الوثائق المتجاوزة لتاريخ مراجعتها
    insert into public.knowledge_tasks (task_type, source_id, title, details, target_form,
                                        assignee_name, department, due_date)
    select 'review_overdue', d.id,
           'مراجعة وتحديث: ' || d.knowledge_title,
           'تجاوزت الوثيقة تاريخ مراجعتها (' || to_char(d.next_review_date, 'YYYY-MM-DD') ||
               '). المطلوب تأكيد صلاحيتها أو تحديثها وتحديد تاريخ المراجعة القادم.',
           'form2', d.expert_name, d.owning_department, current_date + 14
    from public.form2_knowledge_documentation d
    join public.submissions s on s.id = d.id
    where d.next_review_date < current_date
      and s.review_status = 'approved'
    on conflict do nothing;
    get diagnostics v_n = row_count; v_created := v_created + v_n;

    -- إسناد المهام غير المسندة إلى الحساب المطابق للاسم
    update public.knowledge_tasks t
    set assignee_id = private.match_user_by_name(t.assignee_name), updated_at = now()
    where t.status = 'open' and t.assignee_id is null and t.assignee_name is not null
      and private.match_user_by_name(t.assignee_name) is not null;

    -- الإغلاق التلقائي عند تحقق الشرط
    update public.knowledge_tasks t set status = 'done', completed_at = now(), updated_at = now()
    from public.form1_critical_processes f
    where t.task_type = 'document_tacit' and t.status = 'open' and t.source_id = f.id
      and f.documentation_status = 'documented_approved';
    get diagnostics v_n = row_count; v_closed := v_closed + v_n;

    update public.knowledge_tasks t set status = 'done', completed_at = now(), updated_at = now()
    from public.form2_knowledge_documentation d
    where t.task_type = 'review_overdue' and t.status = 'open' and t.source_id = d.id
      and d.next_review_date >= current_date;
    get diagnostics v_n = row_count; v_closed := v_closed + v_n;

    update public.knowledge_tasks t set status = 'done', completed_at = now(), updated_at = now()
    from public.form5_strategic_project_plan f
    where t.task_type = 'lessons_learned' and t.status = 'open' and t.source_id = f.id
      and exists (select 1 from public.form4_lessons_learned l
                  where private.norm_ar(l.project_name) like '%' || private.norm_ar(regexp_replace(f.project_name, '^(مشروع|برنامج)\s*', '')) || '%');
    get diagnostics v_n = row_count; v_closed := v_closed + v_n;

    update public.knowledge_tasks t set status = 'dismissed', dismissed_reason = 'رُفض السجل المصدر', updated_at = now()
    from public.submissions s
    where t.status = 'open' and t.source_id = s.id and s.review_status = 'rejected';

    -- التصعيد: ١ عند تجاوز الموعد، ٢ بعد ٧ أيام من التجاوز (يظهر لمدير المعرفة)
    update public.knowledge_tasks
    set escalation_level = case when current_date > due_date + 7 then 2
                                when current_date > due_date then 1 else 0 end,
        updated_at = now()
    where status = 'open'
      and escalation_level <> case when current_date > due_date + 7 then 2
                                   when current_date > due_date then 1 else 0 end;

    return jsonb_build_object('created', v_created, 'closed', v_closed, 'run_at', now());
end;
$$;
revoke all on function private.generate_knowledge_tasks() from public, anon, authenticated;

-- تشغيل يدوي للمراجعين من لوحة الإدارة
create or replace function public.run_knowledge_task_generator()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    return private.generate_knowledge_tasks();
end;
$$;
revoke all on function public.run_knowledge_task_generator() from public, anon;
grant execute on function public.run_knowledge_task_generator() to authenticated;

-- 4) إجراءات المهام
create or replace function public.assign_knowledge_task(p_task bigint, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    update public.knowledge_tasks set assignee_id = p_user, updated_at = now() where id = p_task;
end;
$$;

create or replace function public.dismiss_knowledge_task(p_task bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    if coalesce(btrim(p_reason), '') = '' then raise exception 'يلزم ذكر سبب الإعفاء'; end if;
    update public.knowledge_tasks set status = 'dismissed', dismissed_reason = p_reason, updated_at = now()
    where id = p_task;
end;
$$;

-- حزمة نقل المعرفة عند المغادرة أو الانتقال (يفتحها المدير)
create or replace function public.open_knowledge_transfer(p_employee_name text, p_department text, p_last_day date, p_user uuid default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    insert into public.knowledge_tasks (task_type, title, details, target_form, assignee_name, assignee_id,
                                        department, priority, due_date)
    values ('knowledge_transfer',
            'حزمة نقل المعرفة: ' || p_employee_name,
            'قبل آخر يوم عمل (' || to_char(p_last_day, 'YYYY-MM-DD') || '): حصر العمليات التي يملك معرفتها (نموذج ١)، '
            || 'وتوثيق أهمها (نموذج ٢)، وتسجيل الدروس المستفادة من مشاريعه (نموذج ٤)، وتسمية خلف لكل عملية.',
            'form1', p_employee_name, coalesce(p_user, private.match_user_by_name(p_employee_name)),
            p_department, 'high', greatest(p_last_day - 3, current_date))
    returning id into v_id;
    return v_id;
end;
$$;
revoke all on function public.assign_knowledge_task(bigint, uuid), public.dismiss_knowledge_task(bigint, text),
                       public.open_knowledge_transfer(text, text, date, uuid) from public, anon;
grant execute on function public.assign_knowledge_task(bigint, uuid), public.dismiss_knowledge_task(bigint, text),
                          public.open_knowledge_transfer(text, text, date, uuid) to authenticated;

-- 5) ربط الإرسال اليدوي بإغلاق المهمة
drop function if exists public.submit_knowledge(text, jsonb, jsonb);
create or replace function public.submit_knowledge(p_form_type text, p_detail jsonb, p_steps jsonb default '[]'::jsonb, p_task_id bigint default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
    v_id text;
    v_detail jsonb;
begin
    if not private.is_staff() then
        raise exception 'غير مصرح: يلزم حساب موظف معتمد' using errcode = '42501';
    end if;
    if p_form_type not in ('form1','form2','form3','form4','form5') then
        raise exception 'نوع نموذج غير معروف: %', p_form_type;
    end if;
    v_id := private.next_reference_id();
    v_detail := coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('id', v_id);
    insert into public.submissions (id, form_type, status, created_by)
    values (v_id, p_form_type, 'submitted', auth.uid());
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

    if p_task_id is not null then
        perform private.complete_task_from_submission(p_task_id, v_id);
    end if;
    return v_id;
end;
$$;

create or replace function private.complete_task_from_submission(p_task bigint, p_submission text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    update public.knowledge_tasks
    set status = 'done', completed_submission = p_submission, completed_at = now(), updated_at = now()
    where id = p_task and status = 'open'
      and (assignee_id = auth.uid() or private.is_reviewer());
end;
$$;
revoke all on function private.complete_task_from_submission(bigint, text) from public, anon;
grant execute on function private.complete_task_from_submission(bigint, text) to authenticated;
revoke all on function public.submit_knowledge(text, jsonb, jsonb, bigint) from public, anon;
grant execute on function public.submit_knowledge(text, jsonb, jsonb, bigint) to authenticated;

-- 6) لوحة الالتزام حسب الإدارة (للمراجعين)
create or replace function public.knowledge_compliance()
returns table(department text, open_tasks bigint, overdue bigint, escalated bigint, done_30d bigint, unassigned bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    return query
    select coalesce(nullif(btrim(t.department), ''), 'غير محدد'),
           count(*) filter (where t.status = 'open'),
           count(*) filter (where t.status = 'open' and t.escalation_level >= 1),
           count(*) filter (where t.status = 'open' and t.escalation_level >= 2),
           count(*) filter (where t.status = 'done' and t.completed_at > now() - interval '30 days'),
           count(*) filter (where t.status = 'open' and t.assignee_id is null)
    from public.knowledge_tasks t
    group by 1
    order by 2 desc;
end;
$$;
revoke all on function public.knowledge_compliance() from public, anon;
grant execute on function public.knowledge_compliance() to authenticated;

-- 7) الجدولة اليومية: 05:10 بتوقيت الرياض (02:10 UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'najem-knowledge-tasks';
select cron.schedule('najem-knowledge-tasks', '10 2 * * *', $$select private.generate_knowledge_tasks();$$);

-- تشغيل أولي
select private.generate_knowledge_tasks();
