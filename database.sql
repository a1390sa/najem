-- ⚠️ ملف تاريخي — لا تشغّله. يعيد صلاحيات مفتوحة أو أرقامًا قديمة أُلغيت في تحديث 2026-12-09.
-- المخطط الحالي في مجلد supabase/migrations.

-- مخطط قاعدة البيانات لمنصة إدارة المعرفة التفاعلية
-- قواعد البيانات المستهدفة: PostgreSQL / MySQL / SQLite
-- الترميز: UTF-8

CREATE TABLE submissions (
    id VARCHAR(50) PRIMARY KEY,
    form_type VARCHAR(20) NOT NULL, -- 'form1', 'form2', 'form3', 'form4', 'form5'
    status VARCHAR(20) DEFAULT 'draft', -- 'draft', 'submitted'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- النموذج 1: نموذج حصر المعرفة والعمليات الحرجة
CREATE TABLE form1_critical_processes (
    id VARCHAR(50) PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    department_name VARCHAR(150) NOT NULL, -- اسم الإدارة / القسم
    process_name VARCHAR(200) NOT NULL, -- اسم العملية الحرجة
    knowledge_type VARCHAR(50) CHECK (knowledge_type IN ('implicit', 'explicit')), -- نوع المعرفة (ضمنية/صريحة)
    knowledge_owner_name VARCHAR(150), -- اسم مالك المعرفة / الخبير
    knowledge_owner_job VARCHAR(150), -- وظيفة مالك المعرفة
    storage_location VARCHAR(250), -- مكان التخزين الحالي
    risk_level VARCHAR(30) CHECK (risk_level IN ('very_high', 'medium', 'low')), -- مستوى الأهمية / المخاطرة
    documentation_status VARCHAR(50) CHECK (documentation_status IN ('undocumented', 'partially_documented', 'documented_approved')), -- حالة التوثيق الحالية
    team_notes TEXT -- ملاحظات فريق الحصر
);

-- النموذج 2: قالب توثيق المعرفة / الإجراءات التشغيلية
CREATE TABLE form2_knowledge_documentation (
    id VARCHAR(50) PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    knowledge_title VARCHAR(250) NOT NULL, -- عنوان المعرفة / الإجراء
    reference_code VARCHAR(100), -- الرقم المرجعي / الكود
    owning_department VARCHAR(150) NOT NULL, -- الإدارة المالكة
    expert_name VARCHAR(150) NOT NULL, -- الخبير المعتمد للمحتوى
    expert_signature VARCHAR(250), -- التوقيع المعتمد (نصي أو رابط الصورة)
    expert_date DATE, -- تاريخ التوقيع
    objective TEXT, -- الهدف
    application_scope TEXT, -- نطاق التطبيق
    input_requirements TEXT, -- المتطلبات المدخلة
    associated_tools TEXT, -- الأدوات والنماذج المرتبطة
    expert_tips TEXT, -- نصائح الخبراء والأخطاء الشائعة
    next_review_date DATE -- تاريخ المراجعة القادم
);

-- خطوات النموذج 2 (علاقة رأس بأطراف للخطوات الإجرائية)
CREATE TABLE form2_steps (
    id SERIAL PRIMARY KEY,
    form2_id VARCHAR(50) REFERENCES form2_knowledge_documentation(id) ON DELETE CASCADE ON UPDATE CASCADE,
    step_number INT NOT NULL,
    step_details TEXT NOT NULL
);

-- النموذج 3: بطاقة تقييم جودة المعرفة
CREATE TABLE form3_quality_assessment (
    id VARCHAR(50) PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    asset_name VARCHAR(250) NOT NULL, -- اسم الأصل المعرفي
    assessor_name VARCHAR(150) NOT NULL, -- اسم المقيم
    assessment_date DATE NOT NULL, -- تاريخ التقييم
    accuracy_score INT CHECK (accuracy_score BETWEEN 1 AND 5), -- الدقة
    completeness_score INT CHECK (completeness_score BETWEEN 1 AND 5), -- الاكتمال
    clarity_score INT CHECK (clarity_score BETWEEN 1 AND 5), -- الوضوح
    recency_score INT CHECK (recency_score BETWEEN 1 AND 5), -- الحداثة
    accessibility_score INT CHECK (accessibility_score BETWEEN 1 AND 5), -- سهولة الوصول والتصنيف
    total_score INT CHECK (total_score BETWEEN 5 AND 25), -- مجموع الدرجات
    accreditation_decision VARCHAR(50) CHECK (accreditation_decision IN ('approved_publish', 'approved_conditions', 'rejected')), -- قرار الاعتماد
    assessor_notes TEXT -- ملاحظات المقيم
);

-- النموذج 4: نموذج حصر الدروس المستفادة والتوصيات
CREATE TABLE form4_lessons_learned (
    id VARCHAR(50) PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    project_name VARCHAR(250) NOT NULL, -- اسم المشروع / العملية
    closure_date DATE, -- تاريخ الإغلاق
    team_leader VARCHAR(150), -- قائد الفريق / مدير المشروع
    planned_goals TEXT, -- ما كان مخططاً له؟ (الأهداف الأصلية)
    actual_results TEXT, -- ما الذي حدث فعلياً؟ (النتائج الفعلية)
    root_cause_difference TEXT, -- لماذا حدث هذا الفرق؟ (جذور السبب)
    lesson_learned TEXT, -- الدرس المستفاد
    future_recommendation TEXT, -- التوصية الإجرائية للمستقبل
    recommendation_owner VARCHAR(150), -- من سيتبنى تطبيق هذه التوصية؟
    closure_status VARCHAR(50) CHECK (closure_status IN ('saved_repository', 'under_followup')) -- حالة الإغلاق
);

-- النموذج 5: خطة مشروع توثيق المعرفة الاستراتيجية
CREATE TABLE form5_strategic_project_plan (
    id VARCHAR(50) PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE ON UPDATE CASCADE,
    project_name VARCHAR(250) NOT NULL, -- اسم المشروع المعرفي
    project_manager VARCHAR(150) NOT NULL, -- مدير المشروع
    expected_start_date DATE, -- تاريخ البدء المتوقع
    target_end_date DATE, -- تاريخ الانتهاء المستهدف
    expected_outputs TEXT, -- الأهداف والمخرجات المتوقعة
    requirements_analysis_date DATE, -- تاريخ تحليل المتطلبات
    development_automation_date DATE, -- تاريخ التطوير / الأتمتة
    beta_testing_date DATE, -- تاريخ الاختبار التجريبي
    launch_training_date DATE, -- تاريخ الإطلاق والتدريب
    required_resources TEXT, -- الموارد المطلوبة
    expected_risks TEXT, -- المخاطر والمعوقات المتوقعة
    current_progress_percentage INT CHECK (current_progress_percentage BETWEEN 0 AND 100), -- نسبة الإنجاز الحالية
    project_status VARCHAR(30) CHECK (project_status IN ('green', 'yellow', 'red')) -- حالة المشروع (أخضر/أصفر/أحمر)
);

-- فهارس لتحسين سرعة البحث والاستعلام في لوحة الإدارة
CREATE INDEX idx_submissions_type ON submissions(form_type);
CREATE INDEX idx_submissions_status ON submissions(status);
CREATE INDEX idx_submissions_created ON submissions(created_at);

-- =========================================================================
-- جدول وحسابات المراجعين (Profiles Table & Helper Functions) [NJ-01]
-- =========================================================================

CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255),
    is_reviewer BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- دالة أمنية للتحقق من صلاحيات المراجع is_reviewer
CREATE OR REPLACE FUNCTION is_reviewer()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND is_reviewer = true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow reviewer read of own profile" ON profiles FOR SELECT TO authenticated USING (auth.uid() = id);

-- =========================================================================
-- تفعيل سياسات الأمان على مستوى الصفوف (Row Level Security - RLS) [NJ-01]
-- =========================================================================

-- 1. تفعيل RLS على كافة الجداول
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE form1_critical_processes ENABLE ROW LEVEL SECURITY;
ALTER TABLE form2_knowledge_documentation ENABLE ROW LEVEL SECURITY;
ALTER TABLE form2_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE form3_quality_assessment ENABLE ROW LEVEL SECURITY;
ALTER TABLE form4_lessons_learned ENABLE ROW LEVEL SECURITY;
ALTER TABLE form5_strategic_project_plan ENABLE ROW LEVEL SECURITY;

-- 2. إنشـاء سياسـات الأمان المحددة والصريحة (Explicit Policies)
-- السماح بالإدراج للجميع (anon + authenticated) وتخصيص القراءة والتعديل والحذف للمراجعين المصادقين فقط (is_reviewer = true)

-- جدول submissions
CREATE POLICY "Allow public insert to submissions" ON submissions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of submissions" ON submissions FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of submissions" ON submissions FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of submissions" ON submissions FOR DELETE TO authenticated USING (is_reviewer());

-- جدول form1_critical_processes
CREATE POLICY "Allow public insert to form1" ON form1_critical_processes FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of form1" ON form1_critical_processes FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of form1" ON form1_critical_processes FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of form1" ON form1_critical_processes FOR DELETE TO authenticated USING (is_reviewer());

-- جدول form2_knowledge_documentation
CREATE POLICY "Allow public insert to form2" ON form2_knowledge_documentation FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of form2" ON form2_knowledge_documentation FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of form2" ON form2_knowledge_documentation FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of form2" ON form2_knowledge_documentation FOR DELETE TO authenticated USING (is_reviewer());

-- جدول form2_steps
CREATE POLICY "Allow public insert to form2_steps" ON form2_steps FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of form2_steps" ON form2_steps FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of form2_steps" ON form2_steps FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of form2_steps" ON form2_steps FOR DELETE TO authenticated USING (is_reviewer());

-- جدول form3_quality_assessment
CREATE POLICY "Allow public insert to form3" ON form3_quality_assessment FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of form3" ON form3_quality_assessment FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of form3" ON form3_quality_assessment FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of form3" ON form3_quality_assessment FOR DELETE TO authenticated USING (is_reviewer());

-- جدول form4_lessons_learned
CREATE POLICY "Allow public insert to form4" ON form4_lessons_learned FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of form4" ON form4_lessons_learned FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of form4" ON form4_lessons_learned FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of form4" ON form4_lessons_learned FOR DELETE TO authenticated USING (is_reviewer());

-- جدول form5_strategic_project_plan
CREATE POLICY "Allow public insert to form5" ON form5_strategic_project_plan FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Allow reviewer read of form5" ON form5_strategic_project_plan FOR SELECT TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer update of form5" ON form5_strategic_project_plan FOR UPDATE TO authenticated USING (is_reviewer());
CREATE POLICY "Allow reviewer delete of form5" ON form5_strategic_project_plan FOR DELETE TO authenticated USING (is_reviewer());


