/**
 * portal.js — بوابة المعرفة (2026-12-10)
 * تصفح المعرفة المعتمدة والبحث فيها بالعربية، وعرض الوثيقة كاملة مع ما يرتبط بها،
 * وتسجيل عمليات البحث التي لم تجد نتيجة لكشف فجوات المعرفة.
 */

const PORTAL_FORM_LABELS = {
    form2: { label: 'إجراء موثّق', icon: '📘', cls: 'pf-form2' },
    form4: { label: 'درس مستفاد', icon: '💡', cls: 'pf-form4' },
    form1: { label: 'عملية حرجة', icon: '⚙️', cls: 'pf-form1' },
    form5: { label: 'مشروع / خطة', icon: '🗂️', cls: 'pf-form5' },
    form3: { label: 'تقييم جودة', icon: '✅', cls: 'pf-form3' }
};

const PORTAL_VALUE_LABELS = {
    implicit: 'معرفة ضمنية (في خبرة الأشخاص)', explicit: 'معرفة صريحة (موثقة)',
    very_high: 'عالية جدًا', medium: 'متوسطة', low: 'منخفضة',
    documented_approved: 'موثقة ومعتمدة', partially_documented: 'موثقة جزئيًا', undocumented: 'غير موثقة',
    saved_repository: 'محفوظ في المستودع', under_followup: 'تحت المتابعة',
    green: 'ضمن المسار', yellow: 'يحتاج انتباهًا', red: 'متعثر',
    km_project: 'مشروع إدارة معرفة', internal_initiative: 'مبادرة داخلية',
    funded_project: 'مشروع ممول / اتفاقية', grant_proposal: 'مقترح منحة وارد', unclassified: 'غير مصنف'
};

const PORTAL_PAGE_SIZE = 24;
let portalState = { query: '', form: null, department: null, offset: 0, total: 0, loading: false, facetsLoaded: false };
let portalSearchTimer = null;
let portalLastLogged = '';

function pv(v) { return PORTAL_VALUE_LABELS[v] || v; }
function cleanArchiveNote(t) {
    return (t || '').replace(/\s*\[مصدر الأرشفة التلقائية:[^\]]*\]\s*/g, ' ').trim();
}
function highlight(text, query) {
    const safe = escapeHTML(text || '');
    const words = (query || '').trim().split(/\s+/).filter(w => w.length >= 2).map(w => w.replace(/^ال(?=.{3,})/, ''));
    if (!words.length) return safe;
    const variants = w => w.replace(/[اأإآ]/g, '[اأإآ]').replace(/[هة]/g, '[هة]').replace(/[يى]/g, '[يى]');
    try {
        const re = new RegExp(`(${words.map(w => variants(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('|')})`, 'g');
        return safe.replace(re, '<mark>$1</mark>');
    } catch (e) { return safe; }
}

// =========================================================================
// التحميل والبحث
// =========================================================================

async function initPortal() {
    if (!isStaffRole()) return;
    if (!portalState.facetsLoaded) await loadPortalFacets();
    await runPortalSearch(true);
    if (isReviewerRole()) renderSearchGaps();
}

async function loadPortalFacets() {
    const { data, error } = await supabaseClient.rpc('knowledge_facets');
    if (error) { console.error(error); return; }
    portalState.facetsLoaded = true;

    const totalEl = document.getElementById('portal_total');
    if (totalEl) totalEl.textContent = data.total;

    const chips = document.getElementById('portal_form_chips');
    if (chips) {
        const forms = data.forms || {};
        chips.innerHTML = `<button type="button" class="pchip active" data-form="">الكل <span>${data.total}</span></button>` +
            Object.entries(PORTAL_FORM_LABELS)
                .filter(([k]) => forms[k])
                .map(([k, v]) => `<button type="button" class="pchip" data-form="${k}">${v.icon} ${v.label} <span>${forms[k]}</span></button>`)
                .join('');
    }
    const sel = document.getElementById('portal_department');
    if (sel) {
        sel.innerHTML = '<option value="">كل الإدارات والأقسام</option>' +
            (data.departments || []).map(d => `<option value="${escapeHTML(d.name)}">${escapeHTML(d.name)} (${d.n})</option>`).join('');
    }
}

async function runPortalSearch(reset = true) {
    if (portalState.loading) return;
    portalState.loading = true;
    if (reset) portalState.offset = 0;

    const list = document.getElementById('portal_results');
    const more = document.getElementById('portal_more');
    if (reset && list) list.innerHTML = '<div class="empty-state">جاري البحث...</div>';

    const { data, error } = await supabaseClient.rpc('search_knowledge', {
        p_query: portalState.query,
        p_form: portalState.form,
        p_department: portalState.department,
        p_limit: PORTAL_PAGE_SIZE,
        p_offset: portalState.offset
    });
    portalState.loading = false;

    if (error) {
        if (list) list.innerHTML = `<div class="empty-state">تعذر البحث: ${escapeHTML(error.message)}</div>`;
        return;
    }

    const rows = data || [];
    portalState.total = rows.length ? Number(rows[0].total) : (reset ? 0 : portalState.total);
    const summary = document.getElementById('portal_result_summary');
    if (summary) {
        summary.textContent = portalState.query
            ? `${portalState.total} نتيجة لـ «${portalState.query}»`
            : `${portalState.total} عنصرًا معرفيًا معتمدًا`;
    }

    const html = rows.map(r => portalCardHTML(r)).join('');
    if (reset) {
        list.innerHTML = html || portalEmptyHTML();
    } else {
        list.insertAdjacentHTML('beforeend', html);
    }
    portalState.offset += rows.length;
    if (more) more.style.display = portalState.offset < portalState.total ? 'block' : 'none';

    // تسجيل البحث مرة واحدة لكل عبارة (لكشف الفجوات)
    const key = `${portalState.query}|${portalState.form}|${portalState.department}`;
    if (reset && portalState.query.trim().length >= 2 && key !== portalLastLogged) {
        portalLastLogged = key;
        supabaseClient.rpc('log_knowledge_search', {
            p_query: portalState.query, p_results: portalState.total, p_form: portalState.form
        }).then(() => {});
    }
}

function portalEmptyHTML() {
    if (!portalState.query) return '<div class="empty-state">لا توجد معرفة معتمدة في هذا التصنيف بعد.</div>';
    return `<div class="empty-state portal-empty">
        <div style="font-size:34px">🔎</div>
        <strong>لم نجد معرفة معتمدة عن «${escapeHTML(portalState.query)}»</strong>
        <p>سُجّل بحثك لدى فريق إدارة المعرفة بوصفه فجوة معرفية. إن كانت لديك خبرة في هذا الموضوع، فوثّقها الآن ليستفيد منها زملاؤك.</p>
        <button type="button" class="btn btn-primary btn-sm" id="btn_portal_contribute">✍️ وثّق هذه المعرفة</button>
    </div>`;
}

function portalCardHTML(r) {
    const f = PORTAL_FORM_LABELS[r.form_type] || { label: r.form_type, icon: '📄', cls: '' };
    const summary = cleanArchiveNote(r.summary);
    const meta = [];
    if (r.department) meta.push(`🏢 ${escapeHTML(r.department)}`);
    if (r.expert) meta.push(`👤 ${escapeHTML(r.expert)}`);
    if (r.form_type === 'form2' && r.extra_date) {
        const overdue = new Date(r.extra_date) < new Date();
        meta.push(`<span class="${overdue ? 'text-warning' : ''}">🗓️ المراجعة: ${escapeHTML(formatDateAr(r.extra_date))}</span>`);
    }
    if (r.form_type === 'form5' && r.category) meta.push(`🏷️ ${escapeHTML(pv(r.category))}`);
    if (r.form_type === 'form1' && r.category) meta.push(`🧠 ${escapeHTML(pv(r.category))}`);
    return `
    <article class="pcard ${f.cls}" data-id="${escapeHTML(r.id)}" data-type="${escapeHTML(r.form_type)}" tabindex="0" role="button" aria-label="${escapeHTML(r.title || '')}">
        <div class="pcard-type">${f.icon} ${f.label}</div>
        <h4 class="pcard-title">${highlight(r.title, portalState.query)}</h4>
        ${summary ? `<p class="pcard-summary">${highlight(summary.slice(0, 220), portalState.query)}${summary.length > 220 ? '…' : ''}</p>` : ''}
        <div class="pcard-meta">${meta.join('')}</div>
    </article>`;
}

// =========================================================================
// صفحة الوثيقة
// =========================================================================

const DETAIL_TABLES = {
    form1: 'form1_critical_processes', form2: 'form2_knowledge_documentation',
    form3: 'form3_quality_assessment', form4: 'form4_lessons_learned', form5: 'form5_strategic_project_plan'
};

function detailSection(title, text, icon = '') {
    const t = cleanArchiveNote(text);
    if (!t) return '';
    return `<section class="kd-section"><h5>${icon} ${title}</h5><p>${escapeHTML(t).replace(/\n/g, '<br>')}</p></section>`;
}
function detailFact(label, value) {
    if (value === null || value === undefined || value === '') return '';
    return `<div class="kd-fact"><span>${label}</span><strong>${escapeHTML(String(value))}</strong></div>`;
}

async function openKnowledgeDetail(id, formType) {
    const drawer = document.getElementById('knowledge_drawer');
    const body = document.getElementById('kd_body');
    if (!drawer || !body) return;
    drawer.classList.add('active');
    document.body.classList.add('drawer-open');
    body.innerHTML = '<div class="empty-state">جاري التحميل...</div>';

    const [{ data: row, error }, { data: sub }, stepsRes, relatedRes] = await Promise.all([
        supabaseClient.from(DETAIL_TABLES[formType]).select('*').eq('id', id).maybeSingle(),
        supabaseClient.from('submissions').select('created_at, updated_at, source_path, ingest_method, reviewed_at').eq('id', id).maybeSingle(),
        formType === 'form2'
            ? supabaseClient.from('form2_steps').select('step_number, step_details').eq('form2_id', id).order('step_number')
            : Promise.resolve({ data: [] }),
        supabaseClient.rpc('related_knowledge', { p_id: id, p_limit: 6 })
    ]);
    if (error || !row) {
        body.innerHTML = `<div class="empty-state">تعذر فتح الوثيقة${error ? ': ' + escapeHTML(error.message) : ''}</div>`;
        return;
    }

    const f = PORTAL_FORM_LABELS[formType];
    let title = '', facts = '', sections = '';
    switch (formType) {
        case 'form1':
            title = row.process_name;
            facts = detailFact('الإدارة', row.department_name) + detailFact('مالك المعرفة', row.knowledge_owner_name) +
                detailFact('وظيفته', row.knowledge_owner_job) + detailFact('نوع المعرفة', pv(row.knowledge_type)) +
                detailFact('مستوى الخطورة', pv(row.risk_level)) + detailFact('حالة التوثيق', pv(row.documentation_status));
            sections = detailSection('مكان حفظ المعرفة', row.storage_location, '📁') + detailSection('ملاحظات الفريق', row.team_notes, '📝');
            break;
        case 'form2':
            title = row.knowledge_title;
            facts = detailFact('الإدارة المالكة', row.owning_department) + detailFact('الخبير المرجعي', row.expert_name) +
                detailFact('الرمز المرجعي', row.reference_code) + detailFact('تاريخ التوثيق', row.expert_date && formatDateAr(row.expert_date)) +
                detailFact('المراجعة القادمة', row.next_review_date && formatDateAr(row.next_review_date));
            sections = detailSection('الهدف', row.objective, '🎯') + detailSection('نطاق التطبيق', row.application_scope, '🧭') +
                detailSection('المدخلات والمتطلبات', row.input_requirements, '📥');
            if ((stepsRes.data || []).length) {
                sections += `<section class="kd-section"><h5>🪜 الخطوات</h5><ol class="kd-steps">${stepsRes.data.map(s => `<li>${escapeHTML(cleanArchiveNote(s.step_details))}</li>`).join('')}</ol></section>`;
            }
            sections += detailSection('الأدوات والنماذج المرتبطة', row.associated_tools, '🧰') +
                (cleanArchiveNote(row.expert_tips) ? `<section class="kd-section kd-tips"><h5>💬 نصائح الخبير</h5><p>${escapeHTML(cleanArchiveNote(row.expert_tips)).replace(/\n/g, '<br>')}</p></section>` : '');
            break;
        case 'form3':
            title = row.asset_name;
            facts = detailFact('المقيّم', row.assessor_name) + detailFact('تاريخ التقييم', row.assessment_date && formatDateAr(row.assessment_date)) +
                detailFact('الدرجة الكلية', row.total_score) + detailFact('القرار', row.accreditation_decision);
            sections = `<section class="kd-section"><h5>📊 معايير التقييم</h5><div class="kd-scores">${[
                ['الدقة', row.accuracy_score], ['الاكتمال', row.completeness_score], ['الوضوح', row.clarity_score],
                ['الحداثة', row.recency_score], ['سهولة الوصول', row.accessibility_score]
            ].map(([l, v]) => `<div><span>${l}</span><strong>${v ?? '—'}</strong></div>`).join('')}</div></section>` +
                detailSection('ملاحظات المقيّم', row.assessor_notes, '📝');
            break;
        case 'form4':
            title = row.project_name;
            facts = detailFact('قائد الفريق', row.team_leader) + detailFact('تاريخ الإغلاق', row.closure_date && formatDateAr(row.closure_date)) +
                detailFact('مسؤول التوصية', row.recommendation_owner) + detailFact('الحالة', pv(row.closure_status));
            sections = (cleanArchiveNote(row.lesson_learned) ? `<section class="kd-section kd-tips"><h5>💡 الدرس المستفاد</h5><p>${escapeHTML(cleanArchiveNote(row.lesson_learned)).replace(/\n/g, '<br>')}</p></section>` : '') +
                detailSection('ما كان مخططًا', row.planned_goals, '🎯') + detailSection('ما تحقق فعلًا', row.actual_results, '📈') +
                detailSection('سبب الفرق', row.root_cause_difference, '🔍') + detailSection('التوصية للمستقبل', row.future_recommendation, '➡️');
            break;
        case 'form5':
            title = row.project_name;
            facts = detailFact('مدير المشروع', row.project_manager) + detailFact('التصنيف', pv(row.record_category)) +
                detailFact('البداية', row.expected_start_date && formatDateAr(row.expected_start_date)) +
                detailFact('النهاية المستهدفة', row.target_end_date && formatDateAr(row.target_end_date)) +
                detailFact('الإنجاز', row.record_category === 'grant_proposal' ? null : (row.current_progress_percentage ?? 0) + '%');
            sections = detailSection('المخرجات المتوقعة', row.expected_outputs, '📦') + detailSection('الموارد المطلوبة', row.required_resources, '🧩') +
                detailSection('المخاطر المتوقعة', row.expected_risks, '⚠️');
            break;
    }

    const related = (relatedRes.data || []).filter(r => r.score > 0.35);
    const srcFile = sub?.source_path ? sub.source_path.split('\\').pop() : null;

    body.innerHTML = `
        <div class="kd-type ${f.cls}">${f.icon} ${f.label} · <span dir="ltr">${escapeHTML(getDisplayReferenceId(id))}</span></div>
        <h3 class="kd-title">${escapeHTML(title || '')}</h3>
        <div class="kd-facts">${facts}</div>
        ${sections || '<p class="muted">لا يحتوي هذا السجل على تفاصيل إضافية.</p>'}
        ${srcFile ? `<section class="kd-section kd-source"><h5>📁 الملف المصدر في المجلد المشترك</h5><p title="${escapeHTML(sub.source_path)}">${escapeHTML(sub.source_path)}</p></section>` : ''}
        ${related.length ? `<section class="kd-section"><h5>🔗 معرفة مرتبطة</h5><div class="kd-related">${related.map(r => {
            const rf = PORTAL_FORM_LABELS[r.form_type] || {};
            return `<button type="button" class="kd-rel" data-id="${escapeHTML(r.id)}" data-type="${escapeHTML(r.form_type)}"><span>${rf.icon || ''} ${rf.label || ''}</span>${escapeHTML(r.title || '')}</button>`;
        }).join('')}</div></section>` : ''}
        <div class="kd-footer muted">أُضيف ${escapeHTML(formatDateAr(sub?.created_at))}${sub?.reviewed_at ? ` · اعتُمد ${escapeHTML(formatDateAr(sub.reviewed_at))}` : ''}</div>
    `;
    body.scrollTop = 0;
}

function closeKnowledgeDetail() {
    document.getElementById('knowledge_drawer')?.classList.remove('active');
    document.body.classList.remove('drawer-open');
}

// =========================================================================
// فجوات البحث (للمراجعين)
// =========================================================================

async function renderSearchGaps() {
    const box = document.getElementById('portal_gaps_body');
    if (!box) return;
    const { data, error } = await supabaseClient.rpc('search_gaps', { p_days: 60 });
    if (error) { box.innerHTML = `<tr><td colspan="4">${escapeHTML(error.message)}</td></tr>`; return; }
    box.innerHTML = (data || []).map(g => `<tr><td><strong>${escapeHTML(g.query)}</strong></td><td>${g.searches}</td><td>${g.users}</td><td>${escapeHTML(formatDateAr(g.last_at))}</td></tr>`).join('')
        || '<tr><td colspan="4" class="empty-state">لا توجد فجوات مسجلة بعد. تظهر هنا عبارات البحث التي لم تجد نتيجة.</td></tr>';
}

// =========================================================================
// الأحداث
// =========================================================================

function setupPortalListeners() {
    const input = document.getElementById('portal_search');
    input?.addEventListener('input', () => {
        clearTimeout(portalSearchTimer);
        portalSearchTimer = setTimeout(() => {
            portalState.query = input.value.trim();
            runPortalSearch(true);
        }, 350);
    });
    input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { clearTimeout(portalSearchTimer); portalState.query = input.value.trim(); runPortalSearch(true); }
    });

    document.getElementById('portal_form_chips')?.addEventListener('click', (e) => {
        const chip = e.target.closest('.pchip');
        if (!chip) return;
        document.querySelectorAll('#portal_form_chips .pchip').forEach(c => c.classList.toggle('active', c === chip));
        portalState.form = chip.dataset.form || null;
        runPortalSearch(true);
    });
    document.getElementById('portal_department')?.addEventListener('change', (e) => {
        portalState.department = e.target.value || null;
        runPortalSearch(true);
    });
    document.getElementById('portal_more')?.addEventListener('click', () => runPortalSearch(false));
    document.getElementById('btn_refresh_index')?.addEventListener('click', async () => {
        const { error } = await supabaseClient.rpc('refresh_portal_index');
        if (error) return showToast('تعذر التحديث: ' + error.message, 'danger');
        portalState.facetsLoaded = false;
        await initPortal();
        showToast('حُدّث فهرس البوابة', 'success');
    });

    const openFromEl = (el) => el && openKnowledgeDetail(el.dataset.id, el.dataset.type);
    document.getElementById('portal_results')?.addEventListener('click', (e) => {
        if (e.target.closest('#btn_portal_contribute')) {
            document.querySelector('[data-target="forms-page"]')?.click();
            document.querySelector('[data-form="form2"]')?.click();
            const t = document.getElementById('f2_title');
            if (t && !t.value) t.value = portalState.query;
            return;
        }
        openFromEl(e.target.closest('.pcard'));
    });
    document.getElementById('portal_results')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') openFromEl(e.target.closest('.pcard'));
    });
    document.getElementById('kd_body')?.addEventListener('click', (e) => openFromEl(e.target.closest('.kd-rel')));
    document.getElementById('kd_close')?.addEventListener('click', closeKnowledgeDetail);
    document.getElementById('kd_backdrop')?.addEventListener('click', closeKnowledgeDetail);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeKnowledgeDetail(); });
}
