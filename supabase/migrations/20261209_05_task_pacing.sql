-- =========================================================================
-- منصة نجم — المرحلة (هـ): توزيع المهام المعرفية بإيقاع قابل للالتزام
-- لكل شخص مهمتان مفتوحتان كحد أقصى؛ الباقي "مجدول" ويُطلق تلقائيًا
-- عند إنجاز مهمة أو إعفائه منها، والأولوية للعمليات عالية الخطورة.
-- 2026-12-09
-- =========================================================================

-- 1) حالة جديدة: queued (مجدولة) + تاريخ الإطلاق
alter table public.knowledge_tasks drop constraint if exists knowledge_tasks_status_check;
alter table public.knowledge_tasks add constraint knowledge_tasks_status_check
    check (status in ('queued','open','done','dismissed'));
alter table public.knowledge_tasks add column if not exists released_at timestamptz;

-- المهام المجدولة لا تظهر للموظف (تظهر للمراجعين فقط)
drop policy if exists knowledge_tasks_select on public.knowledge_tasks;
create policy knowledge_tasks_select on public.knowledge_tasks for select to authenticated
    using (private.is_reviewer() or (assignee_id = auth.uid() and status <> 'queued'));

-- 2) مفتاح "الشخص المسؤول": الحساب إن وُجد، وإلا الاسم المسجّل، وإلا الإدارة
create or replace function private.task_owner_key(p_assignee uuid, p_name text, p_dept text)
returns text language sql immutable set search_path = '' as $$
    select coalesce('u:' || p_assignee::text,
                    'n:' || nullif(private.norm_ar(p_name), ''),
                    'd:' || nullif(private.norm_ar(p_dept), ''),
                    'none');
$$;

-- 3) الإطلاق: يكمّل لكل شخص مهامه المفتوحة إلى الحد الأقصى
create or replace function private.release_queued_tasks(p_max_open int default 2)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
    with active as (
        select private.task_owner_key(assignee_id, assignee_name, department) k, count(*) c
        from public.knowledge_tasks where status = 'open'
        group by 1
    ), ranked as (
        select t.id,
               row_number() over (partition by private.task_owner_key(t.assignee_id, t.assignee_name, t.department)
                                  order by (t.priority = 'high') desc, t.created_at, t.id) rn,
               coalesce(a.c, 0) active_count
        from public.knowledge_tasks t
        left join active a on a.k = private.task_owner_key(t.assignee_id, t.assignee_name, t.department)
        where t.status = 'queued'
    )
    update public.knowledge_tasks t
    set status = 'open',
        released_at = now(),
        due_date = current_date + case when t.priority = 'high' then 14 else 30 end,
        escalation_level = 0,
        updated_at = now()
    from ranked r
    where r.id = t.id and r.rn <= greatest(p_max_open - r.active_count, 0);
    get diagnostics v_n = row_count;
    return v_n;
end;
$$;
revoke all on function private.release_queued_tasks(int) from public, anon, authenticated;

-- 4) المولّد: المهام الجديدة تدخل "مجدولة" ثم يُطلق منها ما يسمح به الإيقاع
create or replace function private.generate_knowledge_tasks()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    v_created int := 0; v_closed int := 0; v_released int := 0; v_n int;
begin
    insert into public.knowledge_tasks (task_type, source_id, title, details, target_form,
                                        assignee_name, department, priority, due_date, status)
    select 'document_tacit', f.id,
           'توثيق المعرفة الضمنية: ' || f.process_name,
           'عملية حرجة معرفتها ضمنية وحالة توثيقها: ' ||
               case f.documentation_status when 'undocumented' then 'غير موثقة' else 'موثقة جزئيًا' end ||
               '. المطلوب توثيقها في نموذج (٢) مع الخطوات ونصائح الخبير.',
           'form2', f.knowledge_owner_name, f.department_name,
           case when f.risk_level = 'very_high' then 'high' else 'normal' end,
           current_date + 30, 'queued'
    from public.form1_critical_processes f
    join public.submissions s on s.id = f.id
    where f.knowledge_type = 'implicit'
      and coalesce(f.documentation_status, 'undocumented') <> 'documented_approved'
      and s.review_status <> 'rejected'
    on conflict do nothing;
    get diagnostics v_n = row_count; v_created := v_created + v_n;

    insert into public.knowledge_tasks (task_type, source_id, title, details, target_form,
                                        assignee_name, department, due_date, status)
    select 'lessons_learned', f.id,
           'تسجيل الدروس المستفادة: ' || f.project_name,
           'انتهى المشروع في ' || to_char(f.target_end_date, 'YYYY-MM-DD') ||
               '. المطلوب جلسة مراجعة ما بعد التنفيذ وتسجيل نتائجها في نموذج (٤).',
           'form4', f.project_manager, null, current_date + 30, 'queued'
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

    insert into public.knowledge_tasks (task_type, source_id, title, details, target_form,
                                        assignee_name, department, due_date, status)
    select 'review_overdue', d.id,
           'مراجعة وتحديث: ' || d.knowledge_title,
           'تجاوزت الوثيقة تاريخ مراجعتها (' || to_char(d.next_review_date, 'YYYY-MM-DD') ||
               '). المطلوب تأكيد صلاحيتها أو تحديثها وتحديد تاريخ المراجعة القادم.',
           'form2', d.expert_name, d.owning_department, current_date + 30, 'queued'
    from public.form2_knowledge_documentation d
    join public.submissions s on s.id = d.id
    where d.next_review_date < current_date
      and s.review_status = 'approved'
    on conflict do nothing;
    get diagnostics v_n = row_count; v_created := v_created + v_n;

    -- الإسناد بالاسم
    update public.knowledge_tasks t
    set assignee_id = private.match_user_by_name(t.assignee_name), updated_at = now()
    where t.status in ('open','queued') and t.assignee_id is null and t.assignee_name is not null
      and private.match_user_by_name(t.assignee_name) is not null;

    -- الإغلاق التلقائي (يشمل المجدولة)
    update public.knowledge_tasks t set status = 'done', completed_at = now(), updated_at = now()
    from public.form1_critical_processes f
    where t.task_type = 'document_tacit' and t.status in ('open','queued') and t.source_id = f.id
      and f.documentation_status = 'documented_approved';
    get diagnostics v_n = row_count; v_closed := v_closed + v_n;

    update public.knowledge_tasks t set status = 'done', completed_at = now(), updated_at = now()
    from public.form2_knowledge_documentation d
    where t.task_type = 'review_overdue' and t.status in ('open','queued') and t.source_id = d.id
      and d.next_review_date >= current_date;
    get diagnostics v_n = row_count; v_closed := v_closed + v_n;

    update public.knowledge_tasks t set status = 'done', completed_at = now(), updated_at = now()
    from public.form5_strategic_project_plan f
    where t.task_type = 'lessons_learned' and t.status in ('open','queued') and t.source_id = f.id
      and exists (select 1 from public.form4_lessons_learned l
                  where private.norm_ar(l.project_name) like '%' || private.norm_ar(regexp_replace(f.project_name, '^(مشروع|برنامج)\s*', '')) || '%');
    get diagnostics v_n = row_count; v_closed := v_closed + v_n;

    update public.knowledge_tasks t set status = 'dismissed', dismissed_reason = 'رُفض السجل المصدر', updated_at = now()
    from public.submissions s
    where t.status in ('open','queued') and t.source_id = s.id and s.review_status = 'rejected';

    -- الإطلاق بحسب الإيقاع
    v_released := private.release_queued_tasks(2);

    -- التصعيد للمفتوحة فقط
    update public.knowledge_tasks
    set escalation_level = case when current_date > due_date + 7 then 2
                                when current_date > due_date then 1 else 0 end,
        updated_at = now()
    where status = 'open'
      and escalation_level <> case when current_date > due_date + 7 then 2
                                   when current_date > due_date then 1 else 0 end;

    return jsonb_build_object('created', v_created, 'closed', v_closed, 'released', v_released, 'run_at', now());
end;
$$;
revoke all on function private.generate_knowledge_tasks() from public, anon, authenticated;

-- 5) عند الإنجاز أو الإعفاء: إطلاق المهمة التالية فورًا
create or replace function private.complete_task_from_submission(p_task bigint, p_submission text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    update public.knowledge_tasks
    set status = 'done', completed_submission = p_submission, completed_at = now(), updated_at = now()
    where id = p_task and status = 'open'
      and (assignee_id = auth.uid() or private.is_reviewer());
    perform private.release_queued_tasks(2);
end;
$$;

create or replace function public.dismiss_knowledge_task(p_task bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    if coalesce(btrim(p_reason), '') = '' then raise exception 'يلزم ذكر سبب الإعفاء'; end if;
    update public.knowledge_tasks set status = 'dismissed', dismissed_reason = p_reason, updated_at = now()
    where id = p_task and status in ('open','queued');
    perform private.release_queued_tasks(2);
end;
$$;

create or replace function public.assign_knowledge_task(p_task bigint, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    update public.knowledge_tasks set assignee_id = p_user, updated_at = now() where id = p_task;
end;
$$;

-- 6) لوحة الالتزام: إضافة عمود المجدولة
drop function if exists public.knowledge_compliance();
create function public.knowledge_compliance()
returns table(department text, open_tasks bigint, overdue bigint, escalated bigint, done_30d bigint, unassigned bigint, queued bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
    if not private.is_reviewer() then raise exception 'غير مصرح' using errcode = '42501'; end if;
    return query
    select coalesce(nullif(btrim(t.department), ''), 'غير محدد'),
           count(*) filter (where t.status = 'open'),
           count(*) filter (where t.status = 'open' and t.escalation_level >= 1),
           count(*) filter (where t.status = 'open' and t.escalation_level >= 2),
           count(*) filter (where t.status = 'done' and t.completed_at > now() - interval '30 days'),
           count(*) filter (where t.status in ('open','queued') and t.assignee_id is null),
           count(*) filter (where t.status = 'queued')
    from public.knowledge_tasks t
    group by 1
    order by 2 desc, 7 desc;
end;
$$;
revoke all on function public.knowledge_compliance() from public, anon;
grant execute on function public.knowledge_compliance() to authenticated;

-- 7) عدد المهام المجدولة للموظف نفسه (دون كشف تفاصيلها)
create or replace function public.my_queued_task_count()
returns int language sql stable security definer set search_path = '' as $$
    select count(*)::int from public.knowledge_tasks where assignee_id = auth.uid() and status = 'queued';
$$;
revoke all on function public.my_queued_task_count() from public, anon;
grant execute on function public.my_queued_task_count() to authenticated;

-- 8) تحويل المهام الحالية إلى الإيقاع الجديد
update public.knowledge_tasks set status = 'queued', escalation_level = 0, updated_at = now()
where status = 'open' and task_type <> 'knowledge_transfer';
select private.release_queued_tasks(2);
