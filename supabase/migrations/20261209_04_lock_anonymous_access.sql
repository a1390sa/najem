-- =========================================================================
-- منصة نجم — المرحلة (د): إغلاق الوصول المجهول نهائيًا
-- يُطبَّق بعد نشر الواجهة الجديدة (الدخول الإلزامي + الإرسال عبر submit_knowledge).
-- 2026-12-09
-- =========================================================================

-- 1) حذف كل السياسات القديمة المفتوحة (anon) والسياسات القديمة ذات الشرط (true)
do $$
declare r record;
begin
    for r in
        select schemaname, tablename, policyname
        from pg_policies
        where schemaname = 'public'
          and (policyname like 'Allow public %'
               or policyname in ('submissions_insert','form1_insert','form2_insert','form2_steps_insert',
                                 'form3_insert','form4_insert','form5_insert'))
    loop
        execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    end loop;
end $$;

-- 2) سحب كل صلاحيات الدور المجهول على الجداول والتسلسلات والدوال
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

-- 3) سجل التنظيف المنفّذ في البيانات (للتوثيق؛ نُفّذ بتاريخ 2026-12-09):
--    - فصل 12 سجلًا من نموذج ١ كانت تشارك معرّفات سجلات نماذج أخرى، ومنحها أرقامًا مستقلة.
--    - حذف سجل الاختبار الأمني SECVERIFY-DELETEME-001.
--    - حذف 6 سجلات رئيسية يتيمة بلا تفاصيل (ARC-20261208-*).

-- 4) تصحيح بداية تسلسل الأرقام المرجعية بعد الإغلاق (نُفّذ 2026-12-09):
--    select setval('private.km_ref_seq', 1000);  -- الرقم التالي KM-1001
--    السجلات الـ12 المفصولة أخذت الأرقام الشاغرة KM-136 إلى KM-147.
