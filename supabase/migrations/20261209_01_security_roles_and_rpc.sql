-- =========================================================================
-- منصة نجم لإدارة المعرفة — المرحلة (أ): الأدوار والصلاحيات والترقيم الذري
-- 2026-12-09
-- لا تحذف هذه المرحلة سياسات الوصول المجهول (anon)؛ تُحذف في المرحلة (ب)
-- بعد نشر الواجهة الجديدة، حتى لا يتعطل الإدخال أثناء الانتقال.
-- =========================================================================

-- 1) مخطط خاص للدوال المساعدة (غير مكشوف عبر REST API)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- 2) النطاقات المسموح لها بالتسجيل التلقائي كموظف
create table if not exists private.allowed_email_domains (
    domain text primary key
);
insert into private.allowed_email_domains(domain) values ('hcharity.org')
on conflict do nothing;

-- 3) الأدوار في جدول profiles
alter table public.profiles
    add column if not exists role text,
    add column if not exists full_name text,
    add column if not exists department text;

update public.profiles
set role = case
    when lower(email) = 'a1390sa@gmail.com' then 'admin'
    when is_reviewer then 'reviewer'
    else 'employee'
end
where role is null;

alter table public.profiles
    alter column role set default 'pending',
    alter column role set not null;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
    add constraint profiles_role_check check (role in ('pending','employee','reviewer','admin'));

-- 4) دوال الصلاحيات (SECURITY DEFINER داخل المخطط الخاص)
create or replace function private.user_role()
returns text language sql stable security definer set search_path = '' as $$
    select coalesce((select role from public.profiles where id = auth.uid()), 'none');
$$;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
    select private.user_role() in ('employee','reviewer','admin');
$$;

create or replace function private.is_reviewer()
returns boolean language sql stable security definer set search_path = '' as $$
    select private.user_role() in ('reviewer','admin');
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
    select private.user_role() = 'admin';
$$;

revoke all on function private.user_role(), private.is_staff(), private.is_reviewer(), private.is_admin() from public, anon;
grant execute on function private.user_role(), private.is_staff(), private.is_reviewer(), private.is_admin() to authenticated;

-- 5) إصلاح مشغّل الحسابات الجديدة: لا يُمنح أي حساب صلاحية مراجع تلقائيًا
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    insert into public.profiles (id, email, role, full_name)
    values (
        new.id,
        new.email,
        case when exists (
            select 1 from private.allowed_email_domains d
            where d.domain = lower(split_part(new.email, '@', 2))
        ) then 'employee' else 'pending' end,
        nullif(new.raw_user_meta_data ->> 'full_name', '')
    )
    on conflict (id) do nothing;
    return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 6) ملكية السجلات
alter table public.submissions
    add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid();
create index if not exists idx_submissions_created_by on public.submissions(created_by);

-- 7) الترقيم الذري للأرقام المرجعية KM-xxx
create sequence if not exists private.km_ref_seq;
select setval('private.km_ref_seq', greatest(
    coalesce((select max((regexp_match(id, '^KM-(\d+)$'))[1]::int)
              from public.submissions
              where id ~ '^KM-\d+$' and (regexp_match(id, '^KM-(\d+)$'))[1]::int < 10000), 0),
    1000));

create or replace function private.next_reference_id()
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
    loop
        v := 'KM-' || lpad(nextval('private.km_ref_seq')::text, 3, '0');
        exit when not exists (select 1 from public.submissions where id = v);
    end loop;
    return v;
end;
$$;
revoke all on function private.next_reference_id() from public, anon;
grant execute on function private.next_reference_id() to authenticated;

-- 8) إرسال النموذج في معاملة واحدة (لا سجلات يتيمة بعد اليوم)
create or replace function public.submit_knowledge(p_form_type text, p_detail jsonb, p_steps jsonb default '[]'::jsonb)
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
        when 'form1' then
            insert into public.form1_critical_processes
            select * from jsonb_populate_record(null::public.form1_critical_processes, v_detail);
        when 'form2' then
            insert into public.form2_knowledge_documentation
            select * from jsonb_populate_record(null::public.form2_knowledge_documentation, v_detail);
            insert into public.form2_steps (form2_id, step_number, step_details)
            select v_id, s.ord::int, s.val
            from jsonb_array_elements_text(coalesce(p_steps, '[]'::jsonb)) with ordinality as s(val, ord)
            where btrim(s.val) <> '';
        when 'form3' then
            insert into public.form3_quality_assessment
            select * from jsonb_populate_record(null::public.form3_quality_assessment, v_detail);
        when 'form4' then
            insert into public.form4_lessons_learned
            select * from jsonb_populate_record(null::public.form4_lessons_learned, v_detail);
        when 'form5' then
            insert into public.form5_strategic_project_plan
            select * from jsonb_populate_record(null::public.form5_strategic_project_plan, v_detail);
    end case;

    return v_id;
end;
$$;
revoke all on function public.submit_knowledge(text, jsonb, jsonb) from public, anon;
grant execute on function public.submit_knowledge(text, jsonb, jsonb) to authenticated;

-- 9) إدارة الأدوار (للمدير فقط)
create or replace function public.admin_list_users()
returns table(id uuid, email text, full_name text, role text, created_at timestamp, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
    if not private.is_admin() then
        raise exception 'غير مصرح' using errcode = '42501';
    end if;
    return query
        select p.id, p.email::text, p.full_name, p.role, p.created_at, u.last_sign_in_at
        from public.profiles p left join auth.users u on u.id = p.id
        order by p.created_at desc;
end;
$$;

create or replace function public.admin_set_user_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not private.is_admin() then
        raise exception 'غير مصرح' using errcode = '42501';
    end if;
    if p_role not in ('pending','employee','reviewer','admin') then
        raise exception 'دور غير معروف';
    end if;
    if p_user = auth.uid() and p_role <> 'admin' then
        raise exception 'لا يمكنك إزالة صلاحية المدير عن حسابك';
    end if;
    update public.profiles set role = p_role where id = p_user;
end;
$$;
revoke all on function public.admin_list_users(), public.admin_set_user_role(uuid, text) from public, anon;
grant execute on function public.admin_list_users(), public.admin_set_user_role(uuid, text) to authenticated;

-- 10) سياسات profiles
drop policy if exists "profiles_read" on public.profiles;
drop policy if exists "Allow reviewer read of own profile" on public.profiles;
create policy profiles_select_own_or_reviewer on public.profiles
    for select to authenticated
    using (id = auth.uid() or private.is_reviewer());

-- 11) سياسات الجداول المعرفية (للمستخدمين المصادقين)
-- حذف السياسات القديمة للمصادقين (سياسات anon تبقى حتى المرحلة ب)
drop policy if exists submissions_read on public.submissions;
drop policy if exists form1_read on public.form1_critical_processes;
drop policy if exists form2_read on public.form2_knowledge_documentation;
drop policy if exists form2_steps_read on public.form2_steps;
drop policy if exists form3_read on public.form3_quality_assessment;
drop policy if exists form4_read on public.form4_lessons_learned;
drop policy if exists form5_read on public.form5_strategic_project_plan;

-- submissions
create policy submissions_staff_insert on public.submissions
    for insert to authenticated with check (private.is_staff() and created_by = auth.uid());
create policy submissions_select on public.submissions
    for select to authenticated using (private.is_reviewer() or created_by = auth.uid());
create policy submissions_reviewer_update on public.submissions
    for update to authenticated using (private.is_reviewer()) with check (private.is_reviewer());
create policy submissions_reviewer_delete on public.submissions
    for delete to authenticated using (private.is_reviewer());

-- الجداول التفصيلية المرتبطة بـ submissions عبر id
do $$
declare t text;
begin
    foreach t in array array['form1_critical_processes','form2_knowledge_documentation',
                             'form3_quality_assessment','form4_lessons_learned','form5_strategic_project_plan']
    loop
        execute format($f$
            create policy %1$s_staff_insert on public.%1$I for insert to authenticated
                with check (private.is_staff() and exists (
                    select 1 from public.submissions s where s.id = %1$I.id and s.created_by = auth.uid()));
            create policy %1$s_select on public.%1$I for select to authenticated
                using (private.is_reviewer() or exists (
                    select 1 from public.submissions s where s.id = %1$I.id and s.created_by = auth.uid()));
            create policy %1$s_reviewer_update on public.%1$I for update to authenticated
                using (private.is_reviewer()) with check (private.is_reviewer());
            create policy %1$s_reviewer_delete on public.%1$I for delete to authenticated
                using (private.is_reviewer());
        $f$, t);
    end loop;
end $$;

-- form2_steps (مرتبطة عبر form2_id)
create policy form2_steps_staff_insert on public.form2_steps for insert to authenticated
    with check (private.is_staff() and exists (
        select 1 from public.submissions s where s.id = form2_steps.form2_id and s.created_by = auth.uid()));
create policy form2_steps_select on public.form2_steps for select to authenticated
    using (private.is_reviewer() or exists (
        select 1 from public.submissions s where s.id = form2_steps.form2_id and s.created_by = auth.uid()));
create policy form2_steps_reviewer_update on public.form2_steps for update to authenticated
    using (private.is_reviewer()) with check (private.is_reviewer());
create policy form2_steps_reviewer_delete on public.form2_steps for delete to authenticated
    using (private.is_reviewer());

-- 12) إزالة الدالة القديمة المكشوفة واستبدال عمود is_reviewer بعمود محسوب من الدور
drop function if exists public.is_reviewer();
alter table public.profiles drop column if exists is_reviewer;
alter table public.profiles
    add column is_reviewer boolean generated always as (role in ('reviewer','admin')) stored;
