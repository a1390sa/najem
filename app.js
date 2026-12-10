
// 0. دالة الحماية والهروب من نصوص HTML لمنع ثغرات XSS
function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
/**
 * منصة إدارة المعرفة التفاعلية - ملف المنطق البرمجي الرئيسي (app.js)
 * إدارة الحالات، الحفظ التلقائي، التحقق الذكي، التصدير، ولوحة التحكم
 * دعم الاتصال بـ Supabase والتشغيل الهجين (سحابي / محلي)
 */

// تهيئة التخزين المحلي في حال عدم وجوده
if (!localStorage.getItem('km_submissions')) {
    localStorage.setItem('km_submissions', JSON.stringify([]));
}
if (!localStorage.getItem('km_drafts')) {
    localStorage.setItem('km_drafts', JSON.stringify({}));
}

// الكائنات وقواميس البيانات الوصفية
const FORM_NAMES = {
    'form1': 'نموذج حصر المعرفة والعمليات الحرجة',
    'form2': 'قالب توثيق المعرفة / الإجراءات التشغيلية',
    'form3': 'بطاقة تقييم جودة المعرفة',
    'form4': 'نموذج حصر الدروس المستفادة والتوصيات',
    'form5': 'خطة مشروع توثيق المعرفة الاستراتيجية'
};

const RISK_LEVELS = {
    'very_high': 'عالي جداً',
    'medium': 'متوسط',
    'low': 'منخفض'
};

const DOC_STATUSES = {
    'undocumented': 'غير موثقة',
    'partially_documented': 'موثقة جزئياً',
    'documented_approved': 'موثقة ومعتمدة'
};

const KNOWLEDGE_TYPES = {
    'implicit': 'ضمنية (في أذهان الموظفين)',
    'explicit': 'صريحة (موثقة في ملفات)'
};

const DECISIONS = {
    'approved_publish': 'معتمد للنشر',
    'approved_conditions': 'مقبول بشروط',
    'rejected': 'مرفوض'
};

const CLOSURE_STATUSES = {
    'saved_repository': 'تم حفظ الدرس في المستودع المعرفي',
    'under_followup': 'قيد المتابعة'
};

const PROJECT_STATUSES = {
    'green': 'أخضر (على المسار)',
    'yellow': 'أصفر (يوجد تأخير طفيف)',
    'red': 'أحمر (متوقف / يحتاج تدخل)'
};

// تعريف الحقول لكل نموذج لأغراض شريط التقدم والتحقق الذكي
const FORM_FIELDS_CONFIG = {
    'form1': [
        { id: 'f1_dept', required: true, type: 'text' },
        { id: 'f1_process', required: true, type: 'text' },
        { id: 'f1_know_type', required: true, type: 'radio' },
        { id: 'f1_expert_name', required: true, type: 'text' },
        { id: 'f1_expert_job', required: true, type: 'text' },
        { id: 'f1_storage', required: true, type: 'text' },
        { id: 'f1_risk', required: true, type: 'radio' },
        { id: 'f1_doc_status', required: true, type: 'radio' }
    ],
    'form2': [
        { id: 'f2_title', required: true, type: 'text' },
        { id: 'f2_code', required: true, type: 'text' },
        { id: 'f2_dept', required: true, type: 'text' },
        { id: 'f2_expert_name', required: true, type: 'text' },
        { id: 'f2_expert_sig', required: true, type: 'text' },
        { id: 'f2_expert_date', required: true, type: 'date' },
        { id: 'f2_goal', required: true, type: 'textarea' },
        { id: 'f2_scope', required: true, type: 'textarea' },
        { id: 'f2_inputs', required: true, type: 'textarea' },
        { id: 'f2_tools', required: true, type: 'textarea' },
        { id: 'f2_tips', required: true, type: 'textarea' },
        { id: 'f2_review_date', required: true, type: 'date' }
    ],
    'form3': [
        { id: 'f3_asset', required: true, type: 'text' },
        { id: 'f3_assessor', required: true, type: 'text' },
        { id: 'f3_date', required: true, type: 'date' },
        { id: 'f3_acc', required: true, type: 'rating' },
        { id: 'f3_comp', required: true, type: 'rating' },
        { id: 'f3_clarity', required: true, type: 'rating' },
        { id: 'f3_recency', required: true, type: 'rating' },
        { id: 'f3_access', required: true, type: 'rating' }
    ],
    'form4': [
        { id: 'f4_name', required: true, type: 'text' },
        { id: 'f4_close_date', required: true, type: 'date' },
        { id: 'f4_leader', required: true, type: 'text' },
        { id: 'f4_planned', required: true, type: 'textarea' },
        { id: 'f4_actual', required: true, type: 'textarea' },
        { id: 'f4_reason', required: true, type: 'textarea' },
        { id: 'f4_lesson', required: true, type: 'textarea' },
        { id: 'f4_rec', required: true, type: 'textarea' },
        { id: 'f4_owner', required: true, type: 'text' },
        { id: 'f4_status', required: true, type: 'radio' }
    ],
    'form5': [
        { id: 'f5_name', required: true, type: 'text' },
        { id: 'f5_manager', required: true, type: 'text' },
        { id: 'f5_start', required: true, type: 'date' },
        { id: 'f5_end', required: true, type: 'date' },
        { id: 'f5_goals', required: true, type: 'textarea' },
        { id: 'f5_date_analysis', required: true, type: 'date' },
        { id: 'f5_date_dev', required: true, type: 'date' },
        { id: 'f5_date_test', required: true, type: 'date' },
        { id: 'f5_date_launch', required: true, type: 'date' },
        { id: 'f5_resources', required: true, type: 'textarea' },
        { id: 'f5_risks', required: true, type: 'textarea' },
        { id: 'f5_progress', required: true, type: 'number' },
        { id: 'f5_status', required: true, type: 'radio' }
    ]
};

// المتغيرات العامة لحالة التطبيق الحالي
let currentActiveForm = 'form1';
let ratingValues = { f3_acc: 0, f3_comp: 0, f3_clarity: 0, f3_recency: 0, f3_access: 0 };
let form2StepsList = [""]; // مصفوفة الخطوات الاجرائية للنموذج 2
let supabaseClient = null;

document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

async function initApp() {
    setupNavigation();
    setupFormSelector();
    setupFormListeners();
    setupRatingListeners();
    setupStepsManager();
    setupDOMEventListeners();
    loadActiveFormDraft();
    updateProgress(currentActiveForm);
    
    // محاولة ربط قاعدة بيانات Supabase
    tryConnectSupabase();
    setupPlatformListeners();
    if (typeof setupPortalListeners === 'function') setupPortalListeners();

    // بوابة الدخول الإلزامية: لا يُعرض شيء من المنصة قبل التحقق من حساب الموظف ودوره
    const authorized = await initAuthGate();
    if (!authorized) return;

    setupAdminControls();
    if (isReviewerRole()) await checkAdminSession();
    await renderTasksPage();

    // إذا كانت لدى الموظف مهام معرفية مفتوحة، تُعرض له أولًا
    const openTasks = Number(document.getElementById('nav_tasks_badge')?.textContent || 0);
    if (openTasks > 0) {
        document.querySelector('[data-target="tasks-page"]')?.click();
        showToast(`لديك ${openTasks} مهمة معرفية مفتوحة`, 'warning');
    } else {
        // الصفحة الافتراضية للموظف: بوابة المعرفة
        document.querySelector('[data-target="portal-page"]')?.click();
    }
}

// 1. نظام الاتصال السحابي بـ Supabase مع الفولباك المحلي
function tryConnectSupabase() {
    // المفاتيح تُقرأ من config.js فقط (لا يُسمح بتغيير قاعدة البيانات من المتصفح)
    localStorage.removeItem('sb_url');
    localStorage.removeItem('sb_key');
    const url = window.SUPABASE_CONFIG?.url;
    const key = window.SUPABASE_CONFIG?.anonKey;
    
    // تعبئة حقول الإعدادات في لوحة الإدارة إذا كانت موجودة
    const urlInput = document.getElementById('settings_sb_url');
    const keyInput = document.getElementById('settings_sb_key');
    if (urlInput && url) urlInput.value = url;
    if (keyInput && key) keyInput.value = key;
    
    if (url && key && window.supabase) {
        try {
            supabaseClient = window.supabase.createClient(url, key);

            // الاستماع لأحداث استعادة كلمة المرور
            supabaseClient.auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_OUT') {
                    window.location.reload();
                    return;
                }
                if (event === 'PASSWORD_RECOVERY') {
                    const updateModal = document.getElementById('update-password-modal');
                    if (updateModal) {
                        updateModal.classList.add('active');
                        document.getElementById('auth-gate')?.classList.remove('active');
                    }
                }
            });

            updateSupabaseBadge(true);
            return true;
        } catch (e) {
            console.error("Supabase connection failed:", e);
            updateSupabaseBadge(false, "خطأ في المفاتيح");
            supabaseClient = null;
            return false;
        }
    } else {
        updateSupabaseBadge(false, "تشغيل محلي (LocalStorage)");
        supabaseClient = null;
        return false;
    }
}

async function testAndSaveSupabaseConnection() {
    const url = document.getElementById('settings_sb_url').value.trim();
    const key = document.getElementById('settings_sb_key').value.trim();
    
    if (!url || !key) {
        showToast("يرجى إدخال الرابط والمفتاح العام", "danger");
        return;
    }
    
    if (!window.supabase) {
        showToast("لم يتم تحميل مكتبة Supabase بنجاح، يرجى فحص الاتصال بالإنترنت", "danger");
        return;
    }
    
    showToast("جاري فحص الاتصال بـ Supabase...", "info");
    
    try {
        const client = window.supabase.createClient(url, key);
        // اختبار الاتصال بعملية جلب تجريبية
        const { error } = await client.from('submissions').select('id').limit(1);
        if (error) throw error;
        
        // حفظ المفاتيح
        localStorage.setItem('sb_url', url);
        localStorage.setItem('sb_key', key);
        supabaseClient = client;
        
        updateSupabaseBadge(true);
        showToast("تم التوصيل بقاعدة بيانات Supabase بنجاح وحفظ الإعدادات سحابياً!", "success");
        await renderAdminSubmissions();
    } catch (err) {
        console.error("Supabase test failed:", err);
        showToast("فشل الاتصال: تأكد من صحة الرابط والمفتاح وتأسيس الجداول باستخدام ملف database.sql", "danger");
    }
}

function disconnectSupabase() {
    localStorage.removeItem('sb_url');
    localStorage.removeItem('sb_key');
    
    const urlInput = document.getElementById('settings_sb_url');
    const keyInput = document.getElementById('settings_sb_key');
    if (urlInput) urlInput.value = '';
    if (keyInput) keyInput.value = '';
    
    supabaseClient = null;
    updateSupabaseBadge(false, "تشغيل محلي (LocalStorage)");
    showToast("تم قطع الاتصال والعودة للتشغيل المحلي", "info");
    renderAdminSubmissions();
}

function updateSupabaseBadge(connected, statusText = "") {
    const badge = document.getElementById('supabase-status-badge');
    if (!badge) return;
    if (connected) {
        badge.style.backgroundColor = '#d1fae5';
        badge.style.color = 'var(--success)';
        badge.style.border = '1px solid #a7f3d0';
        badge.textContent = "متصل سحابياً (Supabase) 🟢";
    } else {
        badge.style.backgroundColor = '#fee2e2';
        badge.style.color = 'var(--danger)';
        badge.style.border = '1px solid #fca5a5';
        badge.textContent = `${statusText} 🟡`;
    }
}

// 2. نظام التنقل والتبويبات الرئيسية
function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-menu .nav-item a');
    const pages = document.querySelectorAll('.app-page');
    
    navLinks.forEach(link => {
        link.addEventListener('click', async (e) => {
            e.preventDefault();
            const targetPage = link.getAttribute('data-target');
            
            navLinks.forEach(l => l.parentElement.classList.remove('active'));
            link.parentElement.classList.add('active');
            
            pages.forEach(p => {
                p.classList.remove('active');
                if (p.id === targetPage) {
                    p.classList.add('active');
                }
            });

            // تحديث محتوى الصفحة عند الدخول إليها
            if (targetPage === 'admin-page' && isReviewerRole()) {
                await renderAdminSubmissions();
            }
            if (targetPage === 'users-page' && isAdminRole()) {
                await renderUsersTable();
            }
            if (targetPage === 'tasks-page') {
                await renderTasksPage();
            }
            if (targetPage === 'portal-page' && typeof initPortal === 'function') {
                await initPortal();
            }
        });
    });
}

// 3. التنقل بين النماذج المختلفة في صفحة التعبئة
function setupFormSelector() {
    const selectorBtns = document.querySelectorAll('.form-selector-bar .selector-btn');
    const formWorkspaces = document.querySelectorAll('.form-workspace');
    
    selectorBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetForm = btn.getAttribute('data-form');
            currentActiveForm = targetForm;
            
            selectorBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            formWorkspaces.forEach(w => {
                w.classList.remove('active');
                if (w.id === `${targetForm}-workspace`) {
                    w.classList.add('active');
                }
            });

            loadActiveFormDraft();
            updateProgress(currentActiveForm);
        });
    });
}

// 4. إدارة التبويبات الداخلية المخصصة للأقسام في كل نموذج
function switchInnerTab(formId, tabIndex) {
    const tabs = document.querySelectorAll(`#${formId}-workspace .form-tab-btn`);
    const sections = document.querySelectorAll(`#${formId}-workspace .form-section-content`);
    
    tabs.forEach((tab, index) => {
        tab.classList.remove('active');
        if (index === tabIndex) tab.classList.add('active');
    });
    
    sections.forEach((sec, index) => {
        sec.classList.remove('active');
        if (index === tabIndex) sec.classList.add('active');
    });
}

// 5. إعداد مستمعي التغييرات لحفظ المسودات وحساب التقدم تلقائياً
function setupFormListeners() {
    const inputs = document.querySelectorAll('input, select, textarea');
    inputs.forEach(input => {
        input.addEventListener('input', () => {
            saveCurrentDraft();
            updateProgress(currentActiveForm);
            validateField(input);
        });
        
        input.addEventListener('change', () => {
            saveCurrentDraft();
            updateProgress(currentActiveForm);
            validateField(input);
        });
    });

    // مستمع إضافي لتواريخ نموذج 5 للتحقق المنطقي
    const f5Start = document.getElementById('f5_start');
    const f5End = document.getElementById('f5_end');
    if (f5Start && f5End) {
        [f5Start, f5End].forEach(el => {
            el.addEventListener('change', () => {
                if (f5Start.value && f5End.value) {
                    const startDate = new Date(f5Start.value);
                    const endDate = new Date(f5End.value);
                    const group = f5End.closest('.form-group');
                    if (endDate < startDate) {
                        group.classList.add('has-error');
                        group.querySelector('.error-msg').textContent = 'تاريخ الانتهاء يجب أن يكون بعد تاريخ البدء المتوقع';
                    } else {
                        group.classList.remove('has-error');
                    }
                }
            });
        });
    }

    // مستمع لتاريخ مراجعة نموذج 2 ليكون مستقبلاً
    const f2Review = document.getElementById('f2_review_date');
    if (f2Review) {
        f2Review.addEventListener('change', () => {
            if (f2Review.value) {
                const selectedDate = new Date(f2Review.value);
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const group = f2Review.closest('.form-group');
                if (selectedDate <= today) {
                    group.classList.add('has-error');
                    group.querySelector('.error-msg').textContent = 'تاريخ المراجعة يجب أن يكون في المستقبل';
                } else {
                    group.classList.remove('has-error');
                }
            }
        });
    }
}

// 6. التقييم بالنجوم الذكي للنموذج 3 وحساب النتائج تلقائياً
function setupRatingListeners() {
    const ratingGroups = document.querySelectorAll('.rating-options');
    ratingGroups.forEach(group => {
        const btns = group.querySelectorAll('.rating-btn');
        const fieldName = group.getAttribute('data-field');
        
        btns.forEach(btn => {
            btn.addEventListener('click', () => {
                const val = parseInt(btn.getAttribute('data-value'), 10);
                ratingValues[fieldName] = val;
                
                btns.forEach(b => b.classList.remove('selected'));
                for (let i = 0; i < val; i++) {
                    btns[i].classList.add('selected');
                }
                
                calculateForm3Result();
                saveCurrentDraft();
                updateProgress('form3');
            });
        });
    });
}

function calculateForm3Result() {
    let sum = 0;
    let answered = 0;
    
    for (const key in ratingValues) {
        sum += ratingValues[key];
        if (ratingValues[key] > 0) answered++;
    }
    
    const totalScoreEl = document.getElementById('f3_total_score_display');
    const decisionEl = document.getElementById('f3_decision_display');
    
    if (totalScoreEl) totalScoreEl.value = answered === 5 ? sum : '';
    
    if (decisionEl && answered === 5) {
        let dec = '';
        if (sum >= 19) dec = 'approved_publish';
        else if (sum >= 13) dec = 'approved_conditions';
        else dec = 'rejected';
        
        decisionEl.value = dec;
        
        decisionEl.className = 'badge-status';
        if (dec === 'approved_publish') {
            decisionEl.style.backgroundColor = '#d1fae5';
            decisionEl.style.color = 'var(--success)';
            decisionEl.textContent = DECISIONS.approved_publish;
        } else if (dec === 'approved_conditions') {
            decisionEl.style.backgroundColor = '#fef3c7';
            decisionEl.style.color = 'var(--warning)';
            decisionEl.textContent = DECISIONS.approved_conditions;
        } else {
            decisionEl.style.backgroundColor = '#fee2e2';
            decisionEl.style.color = 'var(--danger)';
            decisionEl.textContent = DECISIONS.rejected;
        }
    } else if (decisionEl) {
        decisionEl.value = '';
        decisionEl.textContent = 'بانتظار اكتمال التقييم';
        decisionEl.style.backgroundColor = '#e2e8f0';
        decisionEl.style.color = 'var(--text-muted)';
    }
}

// 7. إدارة قائمة الخطوات الإجرائية الديناميكية للنموذج 2
function setupStepsManager() {
    const container = document.getElementById('f2_steps_container');
    const addBtn = document.getElementById('f2_add_step_btn');
    
    if (!container || !addBtn) return;
    
    addBtn.addEventListener('click', () => {
        form2StepsList.push("");
        renderForm2Steps();
        saveCurrentDraft();
        updateProgress('form2');
    });
}

function renderForm2Steps() {
    const container = document.getElementById('f2_steps_container');
    if (!container) return;
    
    container.innerHTML = "";
    form2StepsList.forEach((stepText, index) => {
        const item = document.createElement('div');
        item.className = 'dynamic-list-item';
        item.innerHTML = `
            <span class="step-num-badge">${index + 1}</span>
            <div class="form-group" style="flex-grow: 1;">
                <textarea class="step-textarea" data-index="${index}" rows="2" placeholder="أدخل تفاصيل الخطوة الإجرائية...">${stepText}</textarea>
            </div>
            ${index > 0 ? `<button type="button" class="btn btn-danger btn-remove-step" data-index="${index}" style="margin-top: 8px;">حذف</button>` : ''}
        `;
        container.appendChild(item);
    });
    
    container.querySelectorAll('.step-textarea').forEach(tx => {
        tx.addEventListener('input', (e) => {
            const idx = parseInt(e.target.getAttribute('data-index'), 10);
            form2StepsList[idx] = e.target.value;
            saveCurrentDraft();
        });
    });
    
    container.querySelectorAll('.btn-remove-step').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = parseInt(btn.getAttribute('data-index'), 10);
            form2StepsList.splice(idx, 1);
            renderForm2Steps();
            saveCurrentDraft();
            updateProgress('form2');
        });
    });
}

// 8. التحقق الذكي من صحة البيانات للحقل المحدد
function validateField(input) {
    const name = input.name || input.id;
    const type = input.type;
    const value = input.value.trim();
    const group = input.closest('.form-group');
    
    if (!group) return true;
    
    const isRequired = input.hasAttribute('required');
    if (isRequired && !value) {
        group.classList.add('has-error');
        const errSpan = group.querySelector('.error-msg');
        if (errSpan) errSpan.textContent = 'هذا الحقل مطلوب ولا يمكن تركه فارغاً';
        return false;
    }
    
    if (type === 'number') {
        const val = parseFloat(value);
        const min = input.hasAttribute('min') ? parseFloat(input.getAttribute('min')) : -Infinity;
        const max = input.hasAttribute('max') ? parseFloat(input.getAttribute('max')) : Infinity;
        if (isNaN(val) || val < min || val > max) {
            group.classList.add('has-error');
            const errSpan = group.querySelector('.error-msg');
            if (errSpan) errSpan.textContent = `القيمة يجب أن تكون رقماً بين ${min} و ${max}`;
            return false;
        }
    }
    
    if (type === 'date' && isRequired) {
        if (!value || isNaN(Date.parse(value))) {
            group.classList.add('has-error');
            return false;
        }
    }

    group.classList.remove('has-error');
    return true;
}

// 9. حساب نسبة التقدم في ملء الحقول وتحديث شريط الإنجاز
function updateProgress(formId) {
    const config = FORM_FIELDS_CONFIG[formId];
    if (!config) return;
    
    let totalFields = config.length;
    let filledFields = 0;
    
    config.forEach(field => {
        if (field.type === 'radio') {
            const selected = document.querySelector(`input[name="${field.id}"]:checked`);
            if (selected) filledFields++;
        } else if (field.type === 'rating') {
            if (ratingValues[field.id] > 0) filledFields++;
        } else {
            const input = document.getElementById(field.id);
            if (input && input.value.trim() !== '') {
                filledFields++;
            }
        }
    });

    if (formId === 'form2') {
        totalFields += 1;
        const hasStepText = form2StepsList.some(s => s.trim() !== '');
        if (hasStepText) filledFields++;
    }
    
    const percentage = Math.round((filledFields / totalFields) * 100);
    
    const bar = document.getElementById(`${formId}-progress-bar`);
    const label = document.getElementById(`${formId}-progress-percent`);
    
    if (bar) bar.style.width = `${percentage}%`;
    if (label) label.textContent = `${percentage}%`;
}

// 10. الحفظ المؤقت (Drafts) واستعادتها من localStorage
function saveCurrentDraft() {
    const drafts = JSON.parse(localStorage.getItem('km_drafts'));
    const formData = {};
    
    const config = FORM_FIELDS_CONFIG[currentActiveForm];
    if (!config) return;
    
    config.forEach(field => {
        if (field.type === 'radio') {
            const selected = document.querySelector(`input[name="${field.id}"]:checked`);
            formData[field.id] = selected ? selected.value : '';
        } else if (field.type === 'rating') {
            formData[field.id] = ratingValues[field.id] || 0;
        } else {
            const input = document.getElementById(field.id);
            if (input) formData[field.id] = input.value;
        }
    });

    if (currentActiveForm === 'form2') {
        formData['f2_steps'] = form2StepsList;
    }
    
    if (currentActiveForm === 'form1') {
        formData['f1_notes'] = document.getElementById('f1_notes')?.value || '';
    }
    
    if (currentActiveForm === 'form3') {
        formData['f3_notes'] = document.getElementById('f3_notes')?.value || '';
    }
    
    drafts[currentActiveForm] = formData;
    localStorage.setItem('km_drafts', JSON.stringify(drafts));
}

function loadActiveFormDraft() {
    const drafts = JSON.parse(localStorage.getItem('km_drafts'));
    const draft = drafts[currentActiveForm];
    
    resetFormInputs(currentActiveForm);
    
    if (!draft) {
        if (currentActiveForm === 'form2') {
            form2StepsList = [""];
            renderForm2Steps();
        }
        return;
    }
    
    const config = FORM_FIELDS_CONFIG[currentActiveForm];
    config.forEach(field => {
        const val = draft[field.id];
        if (val === undefined || val === null) return;
        
        if (field.type === 'radio') {
            const radio = document.querySelector(`input[name="${field.id}"][value="${val}"]`);
            if (radio) radio.checked = true;
        } else if (field.type === 'rating') {
            ratingValues[field.id] = val;
            const btns = document.querySelectorAll(`.rating-options[data-field="${field.id}"] .rating-btn`);
            btns.forEach(b => b.classList.remove('selected'));
            for (let i = 0; i < val; i++) {
                if (btns[i]) btns[i].classList.add('selected');
            }
        } else {
            const input = document.getElementById(field.id);
            if (input) input.value = val;
        }
    });

    if (currentActiveForm === 'form2') {
        form2StepsList = draft['f2_steps'] || [""];
        renderForm2Steps();
    }
    
    if (currentActiveForm === 'form1') {
        const notes = document.getElementById('f1_notes');
        if (notes) notes.value = draft['f1_notes'] || '';
    }
    
    if (currentActiveForm === 'form3') {
        const notes = document.getElementById('f3_notes');
        if (notes) notes.value = draft['f3_notes'] || '';
        calculateForm3Result();
    }
    
    showToast('تمت استعادة المسودة المحفوظة مؤقتاً', 'info');
}

function resetFormInputs(formId) {
    const config = FORM_FIELDS_CONFIG[formId];
    if (!config) return;
    
    config.forEach(field => {
        if (field.type === 'radio') {
            const radios = document.querySelectorAll(`input[name="${field.id}"]`);
            radios.forEach(r => r.checked = false);
        } else if (field.type === 'rating') {
            ratingValues[field.id] = 0;
            const btns = document.querySelectorAll(`.rating-options[data-field="${field.id}"] .rating-btn`);
            btns.forEach(b => b.classList.remove('selected'));
        } else {
            const input = document.getElementById(field.id);
            if (input) input.value = '';
        }
    });

    if (formId === 'form2') {
        form2StepsList = [""];
        renderForm2Steps();
    }
    
    if (formId === 'form1') {
        const notes = document.getElementById('f1_notes');
        if (notes) notes.value = '';
    }
    
    if (formId === 'form3') {
        const notes = document.getElementById('f3_notes');
        if (notes) notes.value = '';
        calculateForm3Result();
    }

    const groups = document.querySelectorAll(`#${formId}-workspace .form-group`);
    groups.forEach(g => g.classList.remove('has-error'));
}

function resetActiveForm() {
    if (confirm('هل أنت متأكد من رغبتك في حذف المسودة والبدء من جديد؟')) {
        const drafts = JSON.parse(localStorage.getItem('km_drafts'));
        delete drafts[currentActiveForm];
        localStorage.setItem('km_drafts', JSON.stringify(drafts));
        
        resetFormInputs(currentActiveForm);
        updateProgress(currentActiveForm);
        showToast('تم إفراغ النموذج والمسودة بنجاح', 'success');
    }
}

// 11. لوحة المراجعة النهائية قبل الإرسال (Final Review)
function openReviewPanel() {
    const config = FORM_FIELDS_CONFIG[currentActiveForm];
    let isAllValid = true;
    
    config.forEach(field => {
        if (field.type === 'radio') {
            const checked = document.querySelector(`input[name="${field.id}"]:checked`);
            const group = document.querySelector(`input[name="${field.id}"]`).closest('.form-group');
            if (field.required && !checked) {
                isAllValid = false;
                if (group) group.classList.add('has-error');
            } else if (group) {
                group.classList.remove('has-error');
            }
        } else if (field.type === 'rating') {
            const group = document.querySelector(`.rating-options[data-field="${field.id}"]`).closest('.form-group');
            if (ratingValues[field.id] === 0) {
                isAllValid = false;
                if (group) group.classList.add('has-error');
            } else if (group) {
                group.classList.remove('has-error');
            }
        } else {
            const input = document.getElementById(field.id);
            if (input) {
                const isValid = validateField(input);
                if (!isValid) isAllValid = false;
            }
        }
    });

    if (currentActiveForm === 'form5') {
        const f5Start = document.getElementById('f5_start');
        const f5End = document.getElementById('f5_end');
        if (f5Start && f5End && f5Start.value && f5End.value) {
            if (new Date(f5End.value) < new Date(f5Start.value)) {
                isAllValid = false;
            }
        }
    }

    if (currentActiveForm === 'form2') {
        const f2Review = document.getElementById('f2_review_date');
        if (f2Review && f2Review.value && new Date(f2Review.value) <= new Date()) {
            isAllValid = false;
        }
    }

    if (!isAllValid) {
        showToast('يرجى تصحيح الأخطاء وتعبئة جميع الحقول المطلوبة باللون الأحمر أولاً', 'danger');
        return;
    }
    
    const container = document.getElementById('review_modal_body');
    if (!container) return;
    
    container.innerHTML = "";
    const reviewGrid = document.createElement('div');
    reviewGrid.className = 'review-grid';
    
    config.forEach(field => {
        const labelText = document.querySelector(`label[for="${field.id}"]`)?.textContent.replace('*', '').trim() || 
                          document.querySelector(`.form-group:has([name="${field.id}"]) label`)?.textContent.replace('*', '').trim() ||
                          document.querySelector(`.form-group:has(.rating-options[data-field="${field.id}"]) label`)?.textContent.replace('*', '').trim() ||
                          field.id;
                          
        let valueText = "";
        
        if (field.type === 'radio') {
            const radioVal = document.querySelector(`input[name="${field.id}"]:checked`)?.value;
            if (field.id === 'f1_know_type') valueText = KNOWLEDGE_TYPES[radioVal] || '';
            else if (field.id === 'f1_risk') valueText = RISK_LEVELS[radioVal] || '';
            else if (field.id === 'f1_doc_status') valueText = DOC_STATUSES[radioVal] || '';
            else if (field.id === 'f4_status') valueText = CLOSURE_STATUSES[radioVal] || '';
            else if (field.id === 'f5_status') valueText = PROJECT_STATUSES[radioVal] || '';
            else valueText = radioVal || '';
        } else if (field.type === 'rating') {
            valueText = `${ratingValues[field.id]} نجوم`;
        } else {
            valueText = document.getElementById(field.id)?.value || '';
        }
        
        const item = document.createElement('div');
        item.className = 'review-field';
        item.innerHTML = `
            <div class="review-label">${labelText}</div>
            <div class="review-value">${valueText ? escapeHTML(valueText) : '<span class="empty">لا يوجد</span>'}</div>
        `;
        reviewGrid.appendChild(item);
    });

    if (currentActiveForm === 'form2') {
        const stepsItem = document.createElement('div');
        stepsItem.className = 'review-field';
        stepsItem.style.gridColumn = 'span 2';
        
        let stepsHtml = "<ol style='padding-right: 20px; margin-top: 8px;'>";
        form2StepsList.forEach(st => {
            if (st.trim() !== '') stepsHtml += `<li>${escapeHTML(st)}</li>`;
        });
        stepsHtml += "</ol>";
        
        stepsItem.innerHTML = `
            <div class="review-label">الخطوات الإجرائية</div>
            <div class="review-value">${stepsHtml}</div>
        `;
        reviewGrid.appendChild(stepsItem);
    }
    
    if (currentActiveForm === 'form3') {
        const total = document.getElementById('f3_total_score_display').value;
        const decVal = document.getElementById('f3_decision_display').value;
        const notes = document.getElementById('f3_notes').value;
        
        const decisionText = DECISIONS[decVal] || 'بانتظار الاكتمال';
        
        const extraGrid = document.createElement('div');
        extraGrid.className = 'review-grid';
        extraGrid.style.gridColumn = 'span 2';
        extraGrid.innerHTML = `
            <div class="review-field">
                <div class="review-label">مجموع الدرجات (من 25)</div>
                <div class="review-value">${escapeHTML(total)}</div>
            </div>
            <div class="review-field">
                <div class="review-label">قرار الاعتماد</div>
                <div class="review-value">${escapeHTML(decisionText)}</div>
            </div>
            <div class="review-field" style="grid-column: span 2;">
                <div class="review-label">ملاحظات المقيم</div>
                <div class="review-value">${notes ? escapeHTML(notes) : '<span class="empty">لا توجد ملاحظات</span>'}</div>
            </div>
        `;
        reviewGrid.appendChild(extraGrid);
    }

    if (currentActiveForm === 'form1') {
        const notes = document.getElementById('f1_notes').value;
        const notesItem = document.createElement('div');
        notesItem.className = 'review-field';
        notesItem.style.gridColumn = 'span 2';
        notesItem.innerHTML = `
            <div class="review-label">ملاحظات فريق الحصر</div>
            <div class="review-value">${notes ? escapeHTML(notes) : '<span class="empty">لا توجد ملاحظات</span>'}</div>
        `;
        reviewGrid.appendChild(notesItem);
    }

    container.appendChild(reviewGrid);
    document.getElementById('review-modal').classList.add('active');
}

function closeReviewModal() {
    document.getElementById('review-modal').classList.remove('active');
}

// =========================================================================
// خريطة الترقيم المرجعي التسلسلي واستخراج البيانات الوصفية (KM-001 -> KM-500)
// =========================================================================

const LEGACY_ID_MAP = {
    "KM-911001": "KM-001",
    "KM-913002": "KM-002",
    "KM-913003": "KM-003",
    "KM-915004": "KM-004",
    "KM-916005": "KM-005",
    "KM-650806": "KM-006",
    "KM-833543": "KM-007",
    "KM-304769": "KM-008",
    "KM-851246": "KM-009",
    "KM-642727": "KM-010",
    "KM-955880": "KM-011",
    "KM-949397": "KM-012",
    "KM-672846": "KM-013",
    "KM-862573": "KM-014",
    "KM-143233": "KM-015",
    "KM-457087": "KM-016",
    "KM-297383": "KM-017",
    "KM-389269": "KM-018",
    "KM-220879": "KM-019",
    "KM-150172": "KM-020",
    "KM-731970": "KM-021",
    "KM-302178": "KM-022",
    "KM-334233": "KM-023",
    "KM-731091": "KM-024",
    "KM-721241": "KM-025",
    "KM-460921": "KM-026",
    "KM-882719": "KM-027",
    "KM-400808": "KM-028",
    "KM-467071": "KM-029",
    "KM-485152": "KM-030",
    "KM-619495": "KM-031",
    "KM-172598": "KM-032",
    "KM-626905": "KM-033",
    "KM-805185": "KM-034",
    "KM-309223": "KM-035",
    "KM-358296": "KM-036",
    "KM-732309": "KM-037",
    "KM-524145": "KM-038",
    "KM-748988": "KM-039",
    "KM-716963": "KM-040",
    "KM-418588": "KM-041",
    "KM-913006": "KM-042",
    "KM-950001": "KM-043",
    "KM-940001": "KM-044",
    "KM-930001": "KM-045",
    "KM-913007": "KM-046",
    "KM-913008": "KM-047",
    "KM-950002": "KM-048",
    "KM-586360": "KM-049",
    "KM-627415": "KM-050",
    "KM-521350": "KM-051",
    "KM-749673": "KM-052",
    "KM-297575": "KM-053",
    "KM-142067": "KM-054",
    "KM-825244": "KM-055",
    "KM-573094": "KM-056",
    "KM-788983": "KM-057",
    "KM-748164": "KM-058",
    "KM-663893": "KM-059",
    "KM-746366": "KM-060",
    "KM-648598": "KM-061",
    "KM-953025": "KM-062",
    "KM-205174": "KM-063",
    "KM-476361": "KM-064",
    "KM-431736": "KM-065",
    "KM-391959": "KM-066",
    "KM-585235": "KM-067",
    "KM-772602": "KM-068",
    "KM-941520": "KM-069"
};

function getDisplayReferenceId(rawId) {
    if (!rawId) return "KM-000";
    if (LEGACY_ID_MAP[rawId]) return LEGACY_ID_MAP[rawId];
    return rawId;
}

function extractSubmissionMeta(sub) {
    let dept = 'غير محدد';
    let title = 'بدون عنوان';
    
    // استخراج من استجابة Supabase العلائقية
    if (sub.form1_critical_processes) {
        dept = sub.form1_critical_processes.department_name || dept;
        title = sub.form1_critical_processes.process_name || title;
    } else if (sub.form2_knowledge_documentation) {
        dept = sub.form2_knowledge_documentation.owning_department || dept;
        title = sub.form2_knowledge_documentation.knowledge_title || title;
    } else if (sub.form3_quality_assessment) {
        dept = sub.form3_quality_assessment.assessor_name ? `المقيم: ${sub.form3_quality_assessment.assessor_name}` : 'فريق الجودة والتقييم';
        title = sub.form3_quality_assessment.asset_name || title;
    } else if (sub.form4_lessons_learned) {
        dept = sub.form4_lessons_learned.team_leader ? `قائد الفريق: ${sub.form4_lessons_learned.team_leader}` : 'إدارة المشاريع';
        title = sub.form4_lessons_learned.project_name || title;
    } else if (sub.form5_strategic_project_plan) {
        dept = sub.form5_strategic_project_plan.project_manager ? `مدير المشروع: ${sub.form5_strategic_project_plan.project_manager}` : 'مكتب إدارة المشاريع';
        title = sub.form5_strategic_project_plan.project_name || title;
    }
    
    // استخراج من كائن التخزين المحلي (LocalStorage)
    if (sub.data) {
        if (sub.form_type === 'form1') {
            dept = sub.data.f1_dept || dept;
            title = sub.data.f1_process || title;
        } else if (sub.form_type === 'form2') {
            dept = sub.data.f2_dept || dept;
            title = sub.data.f2_title || title;
        } else if (sub.form_type === 'form3') {
            dept = sub.data.f3_assessor ? `المقيم: ${sub.data.f3_assessor}` : 'فريق الجودة والتقييم';
            title = sub.data.f3_asset || title;
        } else if (sub.form_type === 'form4') {
            dept = sub.data.f4_leader ? `قائد الفريق: ${sub.data.f4_leader}` : 'إدارة المشاريع';
            title = sub.data.f4_name || title;
        } else if (sub.form_type === 'form5') {
            dept = sub.data.f5_manager ? `مدير المشروع: ${sub.data.f5_manager}` : 'مكتب إدارة المشاريع';
            title = sub.data.f5_name || title;
        }
    }
    
    return { dept, title };
}

async function generateNextReferenceId() {
    try {
        if (supabaseClient) {
            const { data, error } = await supabaseClient
                .from('submissions')
                .select('id');
            if (!error && data) {
                let maxNum = 0;
                data.forEach(item => {
                    const disp = getDisplayReferenceId(item.id);
                    const match = disp.match(/^KM-(\d+)$/i);
                    if (match) {
                        const n = parseInt(match[1], 10);
                        if (n > maxNum && n < 10000) {
                            maxNum = n;
                        }
                    }
                });
                const totalOperational = data.filter(r => r.id !== 'SECVERIFY-DELETEME-001').length;
                const nextSeq = Math.max(maxNum + 1, totalOperational + 1, 70);
                return `KM-${String(nextSeq).padStart(3, '0')}`;
            }
        }
    } catch (e) {
        console.warn("Could not calculate remote next sequential ID:", e);
    }
    
    const local = getLocalSubmissions();
    let maxNum = 0;
    local.forEach(item => {
        const disp = getDisplayReferenceId(item.id);
        const match = (disp || '').match(/^KM-(\d+)$/i);
        if (match) {
            const n = parseInt(match[1], 10);
            if (n > maxNum && n < 10000) maxNum = n;
        }
    });
    const nextSeq = Math.max(maxNum + 1, (local.length || 0) + 1, 70);
    return `KM-${String(nextSeq).padStart(3, '0')}`;
}

// 12. إرسال البيانات الفعلي وتخزينها في قاعدة البيانات (سحابياً بـ Supabase أو محلياً)
// بناء كائن تفاصيل النموذج الحالي من حقول الواجهة
function buildActiveFormDetail() {
    const val = (id) => document.getElementById(id)?.value ?? '';
    const radio = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value ?? null;
    switch (currentActiveForm) {
        case 'form1': return {
            department_name: val('f1_dept'), process_name: val('f1_process'),
            knowledge_type: radio('f1_know_type'), knowledge_owner_name: val('f1_expert_name'),
            knowledge_owner_job: val('f1_expert_job'), storage_location: val('f1_storage'),
            risk_level: radio('f1_risk'), documentation_status: radio('f1_doc_status'), team_notes: val('f1_notes')
        };
        case 'form2': return {
            knowledge_title: val('f2_title'), reference_code: val('f2_code'), owning_department: val('f2_dept'),
            expert_name: val('f2_expert_name'), expert_signature: val('f2_expert_sig'), expert_date: val('f2_expert_date'),
            objective: val('f2_goal'), application_scope: val('f2_scope'), input_requirements: val('f2_inputs'),
            associated_tools: val('f2_tools'), expert_tips: val('f2_tips'), next_review_date: val('f2_review_date')
        };
        case 'form3': return {
            asset_name: val('f3_asset'), assessor_name: val('f3_assessor'), assessment_date: val('f3_date'),
            accuracy_score: ratingValues.f3_acc, completeness_score: ratingValues.f3_comp,
            clarity_score: ratingValues.f3_clarity, recency_score: ratingValues.f3_recency,
            accessibility_score: ratingValues.f3_access,
            total_score: parseInt(val('f3_total_score_display'), 10) || null,
            accreditation_decision: val('f3_decision_display'), assessor_notes: val('f3_notes')
        };
        case 'form4': return {
            project_name: val('f4_name'), closure_date: val('f4_close_date'), team_leader: val('f4_leader'),
            planned_goals: val('f4_planned'), actual_results: val('f4_actual'), root_cause_difference: val('f4_reason'),
            lesson_learned: val('f4_lesson'), future_recommendation: val('f4_rec'),
            recommendation_owner: val('f4_owner'), closure_status: radio('f4_status')
        };
        case 'form5': return {
            project_name: val('f5_name'), project_manager: val('f5_manager'),
            expected_start_date: val('f5_start'), target_end_date: val('f5_end'), expected_outputs: val('f5_goals'),
            requirements_analysis_date: val('f5_date_analysis'), development_automation_date: val('f5_date_dev'),
            beta_testing_date: val('f5_date_test'), launch_training_date: val('f5_date_launch'),
            required_resources: val('f5_resources'), expected_risks: val('f5_risks'),
            current_progress_percentage: parseInt(val('f5_progress'), 10) || 0, project_status: radio('f5_status')
        };
    }
    return {};
}

async function submitActiveForm() {
    let id = null;

    // الإرسال السحابي: معاملة واحدة في قاعدة البيانات (رقم مرجعي ذري + السجل + التفاصيل)
    if (supabaseClient) {
        showToast("جاري حفظ الطلب...", "info");
        try {
            const raw = buildActiveFormDetail();
            const detail = {};
            Object.entries(raw).forEach(([k, v]) => { detail[k] = (typeof v === 'string' && v.trim() === '') ? null : v; });
            const steps = currentActiveForm === 'form2' ? form2StepsList.filter(s => s.trim() !== '') : [];

            const { data, error } = await supabaseClient.rpc('submit_knowledge', {
                p_form_type: currentActiveForm,
                p_detail: detail,
                p_steps: steps,
                p_task_id: activeTaskContext ? Number(activeTaskContext.id) : null
            });
            if (error) throw error;
            id = data;
            showToast(activeTaskContext
                ? `تم الحفظ برقم ${id} وأُغلقت المهمة المعرفية ✔️`
                : `تم إرسال وحفظ الطلب برقم مرجعي: ${id}`, 'success');
            clearTaskContext();
        } catch (err) {
            console.error("Supabase Save Error:", err);
            showToast("فشل الحفظ: " + (err.message || 'تحقق من الاتصال وصلاحية حسابك'), "danger");
            return; // إيقاف العملية
        }
    } else {
        id = await generateNextReferenceId();
        // الفولباك المحلي لحفظ البيانات في LocalStorage
        const submissions = JSON.parse(localStorage.getItem('km_submissions'));
        const submissionData = {
            id: id,
            form_type: currentActiveForm,
            status: 'submitted',
            submitted_at: new Date().toISOString(),
            data: {}
        };
        
        const config = FORM_FIELDS_CONFIG[currentActiveForm];
        config.forEach(field => {
            if (field.type === 'radio') {
                submissionData.data[field.id] = document.querySelector(`input[name="${field.id}"]:checked`)?.value;
            } else if (field.type === 'rating') {
                submissionData.data[field.id] = ratingValues[field.id];
            } else {
                submissionData.data[field.id] = document.getElementById(field.id)?.value;
            }
        });

        if (currentActiveForm === 'form2') {
            submissionData.data['f2_steps'] = [...form2StepsList];
        }
        if (currentActiveForm === 'form1') {
            submissionData.data['f1_notes'] = document.getElementById('f1_notes').value;
        }
        if (currentActiveForm === 'form3') {
            submissionData.data['f3_notes'] = document.getElementById('f3_notes').value;
            submissionData.data['f3_total'] = document.getElementById('f3_total_score_display').value;
            submissionData.data['f3_decision'] = document.getElementById('f3_decision_display').value;
        }
        
        submissions.push(submissionData);
        localStorage.setItem('km_submissions', JSON.stringify(submissions));
        showToast(`تم حفظ الطلب محلياً بنجاح بالرقم المرجعي: ${id}`, 'success');
    }
    
    // إزالة المسودة بعد الإرسال الناجح
    const drafts = JSON.parse(localStorage.getItem('km_drafts'));
    delete drafts[currentActiveForm];
    localStorage.setItem('km_drafts', JSON.stringify(drafts));
    
    closeReviewModal();
    resetFormInputs(currentActiveForm);
    updateProgress(currentActiveForm);
    if (typeof isReviewerRole === 'function' && isReviewerRole()) await renderAdminSubmissions();
    if (typeof renderTasksPage === 'function') await renderTasksPage();
}

// 13. لوحة الإدارة: عرض الطلبات سحابياً أو محلياً مع الإحصائيات الشاملة والبحث والتصفية
// جلب كل السجلات على دفعات (Supabase يعيد 1000 صف كحد أقصى في الطلب الواحد)
const SUBMISSIONS_SELECT = `
    id, form_type, status, created_at, ingest_method, source_path, review_status, review_note,
    form1_critical_processes(department_name, process_name),
    form2_knowledge_documentation(owning_department, knowledge_title),
    form3_quality_assessment(asset_name, assessor_name),
    form4_lessons_learned(project_name, team_leader),
    form5_strategic_project_plan!form5_strategic_project_plan_id_fkey(project_name, project_manager, record_category, possible_duplicate_of)
`;

async function fetchAllSubmissions() {
    const pageSize = 1000;
    let from = 0, all = [];
    while (true) {
        const { data, error } = await supabaseClient
            .from('submissions')
            .select(SUBMISSIONS_SELECT)
            .order('created_at', { ascending: false })
            .range(from, from + pageSize - 1);
        if (error) throw error;
        all = all.concat(data || []);
        if (!data || data.length < pageSize) break;
        from += pageSize;
    }
    return all;
}

async function renderAdminSubmissions() {
    const searchQuery = document.getElementById('admin_search')?.value.trim().toLowerCase() || "";
    const filterFormType = document.getElementById('admin_filter_form')?.value || "all";
    const filterReview = document.getElementById('admin_filter_review')?.value || "all";
    const filterSource = document.getElementById('admin_filter_source')?.value || "all";
    const filterCategory = document.getElementById('admin_filter_category')?.value || "all";
    const tbody = document.getElementById('admin_table_body');
    if (!tbody) return;
    if (typeof isReviewerRole === 'function' && !isReviewerRole()) return;

    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted);">جاري تحميل ومعالجة البيانات المعرفية...</td></tr>`;

    let submissions = [];
    if (supabaseClient) {
        try {
            submissions = await fetchAllSubmissions();
        } catch (err) {
            console.error("Supabase relational load error:", err);
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--danger)">تعذر جلب البيانات: ${escapeHTML(err.message || '')}</td></tr>`;
            return;
        }
    } else {
        submissions = getLocalSubmissions();
    }

    updateAdminStatistics(submissions);

    if (submissions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted);">لا توجد طلبات مدخلة حالياً في النظام</td></tr>`;
        return;
    }

    const filtered = submissions.filter(sub => {
        if (filterFormType !== 'all' && sub.form_type !== filterFormType) return false;
        if (filterReview !== 'all' && (sub.review_status || 'approved') !== filterReview) return false;
        if (filterSource !== 'all' && (sub.ingest_method || 'manual') !== filterSource) return false;
        if (filterCategory !== 'all') {
            const f5 = sub.form5_strategic_project_plan;
            if (!f5) return false;
            if (filterCategory === 'duplicates') { if (!f5.possible_duplicate_of) return false; }
            else if ((f5.record_category || 'unclassified') !== filterCategory) return false;
        }
        if (searchQuery) {
            const meta = extractSubmissionMeta(sub);
            const hay = [sub.id, getDisplayReferenceId(sub.id), FORM_NAMES[sub.form_type], meta.dept, meta.title, sub.source_path]
                .map(x => (x || '').toLowerCase()).join(' | ');
            return hay.includes(searchQuery);
        }
        return true;
    });

    const countEl = document.getElementById('admin_filtered_count');
    if (countEl) countEl.textContent = `${filtered.length} من ${submissions.length}`;

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted);">لا توجد طلبات مطابقة للبحث والتصفية المختارة</td></tr>`;
        return;
    }

    // عرض أول 300 نتيجة للحفاظ على سرعة الصفحة؛ التصفية والبحث يضيّقان النتائج
    const MAX_ROWS = 300;
    const rows = filtered.slice(0, MAX_ROWS);
    const reviewLabels = { pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', needs_info: 'يحتاج استكمال' };
    const catLabels = (typeof CATEGORY_LABELS !== 'undefined') ? CATEGORY_LABELS : {};

    tbody.innerHTML = "";
    rows.forEach(sub => {
        const tr = document.createElement('tr');
        const formattedDate = new Date(sub.created_at || sub.submitted_at).toLocaleDateString('ar-SA-u-ca-gregory', {
            year: 'numeric', month: 'short', day: 'numeric'
        });
        const meta = extractSubmissionMeta(sub);
        const displayId = getDisplayReferenceId(sub.id);
        const rs = sub.review_status || 'approved';
        const f5 = sub.form5_strategic_project_plan;
        const catChip = f5 && f5.record_category
            ? `<br><span class="cat-chip cat-${escapeHTML(f5.record_category)}">${escapeHTML(catLabels[f5.record_category] || f5.record_category)}</span>` : '';
        const dupChip = f5 && f5.possible_duplicate_of
            ? `<span class="dup-chip" title="مكرر محتمل للسجل ${escapeHTML(f5.possible_duplicate_of)}">مكرر محتمل ← ${escapeHTML(f5.possible_duplicate_of)}</span>` : '';
        const srcLine = sub.source_path
            ? `<br><small class="src-path" title="${escapeHTML(sub.source_path)}">📁 ${escapeHTML(sub.source_path.split('\\').slice(-2).join(' › '))}</small>` : '';

        tr.innerHTML = `
            <td><input type="checkbox" class="row-select" data-id="${escapeHTML(sub.id)}" ${rs === 'pending' ? '' : 'disabled'}></td>
            <td>
                <strong style="color: var(--primary-color); font-size: 13px;">${escapeHTML(displayId)}</strong>
                ${displayId !== sub.id ? `<br><small style="color: var(--text-muted); font-size: 10px;">(${escapeHTML(sub.id)})</small>` : ''}
                <br><small class="method-chip">${sub.ingest_method === 'auto' ? '🤖 أرشفة آلية' : '✍️ إدخال يدوي'}</small>
            </td>
            <td><span class="form-badge">${escapeHTML(FORM_NAMES[sub.form_type] || sub.form_type)}</span>${catChip}</td>
            <td><span class="dept-badge">${escapeHTML(meta.dept)}</span></td>
            <td><strong>${escapeHTML(meta.title)}</strong> ${dupChip}${srcLine}</td>
            <td style="font-size: 12px; color: var(--text-muted);">${escapeHTML(formattedDate)}</td>
            <td><span class="review-chip review-${escapeHTML(rs)}" title="${escapeHTML(sub.review_note || '')}">${escapeHTML(reviewLabels[rs] || rs)}</span></td>
            <td>
                <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                    <button class="btn btn-secondary btn-sm btn-view-sub" data-id="${escapeHTML(sub.id)}" data-type="${escapeHTML(sub.form_type)}">عرض</button>
                    ${rs !== 'approved' ? `<button class="btn btn-success btn-sm btn-review" data-id="${escapeHTML(sub.id)}" data-status="approved">اعتماد</button>` : ''}
                    ${rs === 'pending' ? `<button class="btn btn-secondary btn-sm btn-review" data-id="${escapeHTML(sub.id)}" data-status="needs_info">استكمال</button>` : ''}
                    ${rs !== 'rejected' ? `<button class="btn btn-secondary btn-sm btn-review" data-id="${escapeHTML(sub.id)}" data-status="rejected">رفض</button>` : ''}
                    <button class="btn btn-primary btn-sm btn-print-sub" data-id="${escapeHTML(sub.id)}" data-type="${escapeHTML(sub.form_type)}">PDF</button>
                    <button class="btn btn-danger btn-sm btn-delete-sub" data-id="${escapeHTML(sub.id)}">حذف</button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    if (filtered.length > MAX_ROWS) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="8" style="text-align:center;color:var(--text-muted)">تُعرض أول ${MAX_ROWS} نتيجة من ${filtered.length}. استخدم البحث أو التصفية لتضييق النتائج.</td>`;
        tbody.appendChild(tr);
    }
}

// دالة حساب وتحديث بطاقات الإحصائيات التنفيذية
function updateAdminStatistics(submissions) {
    // المستهدف يُحسب على المعرفة المعتمدة فقط (لا يُحتسب ما ينتظر المراجعة)
    const totalCount = submissions.filter(sub => (sub.review_status || 'approved') === 'approved').length;
    const targetGoal = 500;
    const percent = Math.min(100, (totalCount / targetGoal) * 100);
    const remaining = Math.max(0, targetGoal - totalCount);

    const counts = { form1: 0, form2: 0, form3: 0, form4: 0, form5: 0 };
    const distinctDepts = new Set();

    submissions.forEach(sub => {
        if (counts[sub.form_type] !== undefined) {
            counts[sub.form_type]++;
        }
        // الإدارات تُحسب من حقول الإدارة الفعلية في النموذجين 1 و2 فقط
        const dept = sub.form1_critical_processes?.department_name || sub.form2_knowledge_documentation?.owning_department;
        if (dept && dept !== 'غير محدد') distinctDepts.add(dept.trim());
    });

    const pendingCount = submissions.filter(sub => sub.review_status === 'pending').length;
    const approvedCount = submissions.filter(sub => (sub.review_status || 'approved') === 'approved').length;
    const elPending = document.getElementById('stats_pending_review');
    if (elPending) elPending.textContent = pendingCount;
    const elApproved = document.getElementById('stats_approved_count');
    if (elApproved) elApproved.textContent = approvedCount;

    const elTotal = document.getElementById('stats_total_count');
    if (elTotal) elTotal.textContent = totalCount;

    const elBar = document.getElementById('stats_target_progressbar');
    if (elBar) elBar.style.width = percent.toFixed(1) + '%';

    const elPercent = document.getElementById('stats_target_percent');
    if (elPercent) elPercent.textContent = percent.toFixed(1) + '%';

    const elRemaining = document.getElementById('stats_remaining_target');
    if (elRemaining) elRemaining.textContent = remaining;

    const elDepts = document.getElementById('stats_active_depts_count');
    if (elDepts) elDepts.textContent = distinctDepts.size;

    const elF1 = document.getElementById('stats_count_form1');
    if (elF1) elF1.textContent = counts.form1;

    const elF2 = document.getElementById('stats_count_form2');
    if (elF2) elF2.textContent = counts.form2;

    const elF3 = document.getElementById('stats_count_form3');
    if (elF3) elF3.textContent = counts.form3;

    const elF4 = document.getElementById('stats_count_form4');
    if (elF4) elF4.textContent = counts.form4;

    const elF5 = document.getElementById('stats_count_form5');
    if (elF5) elF5.textContent = counts.form5;
}

function getLocalSubmissions() {
    const raw = JSON.parse(localStorage.getItem('km_submissions')) || [];
    // تحويل الترتيب للأحدث
    return [...raw].sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at));
}

function setupAdminControls() {
    const search = document.getElementById('admin_search');
    const filter = document.getElementById('admin_filter_form');
    
    search?.addEventListener('input', async () => await renderAdminSubmissions());
    filter?.addEventListener('change', async () => await renderAdminSubmissions());
}

// دالة لجلب تفاصيل طلب محدد إما محلياً أو سحابياً
async function getSubmissionDetailData(id, formType) {
    if (supabaseClient) {
        let tableName = "";
        if (formType === 'form1') tableName = 'form1_critical_processes';
        else if (formType === 'form2') tableName = 'form2_knowledge_documentation';
        else if (formType === 'form3') tableName = 'form3_quality_assessment';
        else if (formType === 'form4') tableName = 'form4_lessons_learned';
        else if (formType === 'form5') tableName = 'form5_strategic_project_plan';
        
        try {
            const { data, error } = await supabaseClient.from(tableName).select('*').eq('id', id).single();
            if (error) throw error;
            
            // جلب الخطوات الإجرائية إذا كان النموذج 2
            if (formType === 'form2') {
                const { data: steps, error: stepsErr } = await supabaseClient
                    .from('form2_steps')
                    .select('*')
                    .eq('form2_id', id)
                    .order('step_number', { ascending: true });
                if (!stepsErr && steps) {
                    data.f2_steps = steps.map(s => s.step_details);
                }
            }
            return data;
        } catch (err) {
            console.error("Error loading detail:", err);
            return null;
        }
    } else {
        const local = getLocalSubmissions();
        const found = local.find(s => s.id === id);
        return found ? found.data : null;
    }
}

// عرض تفاصيل طلب معين داخل نافذة Modal
async function viewSubmissionDetails(submissionId, formType) {
    showToast("جاري جلب تفاصيل الطلب...", "info");
    const detailData = await getSubmissionDetailData(submissionId, formType);
    if (!detailData) {
        showToast("فشل جلب تفاصيل هذا الطلب", "danger");
        return;
    }
    
    const config = FORM_FIELDS_CONFIG[formType];
    const container = document.getElementById('details_modal_body');
    if (!container) return;
    
    container.innerHTML = "";
    const displayRef = getDisplayReferenceId(submissionId);
    document.getElementById('details_modal_title').textContent = `تفاصيل الطلب: ${displayRef} ${displayRef !== submissionId ? '(' + submissionId + ')' : ''} - ${FORM_NAMES[formType]}`;
    
    const reviewGrid = document.createElement('div');
    reviewGrid.className = 'review-grid';
    
    config.forEach(field => {
        const labelText = document.querySelector(`label[for="${field.id}"]`)?.textContent.replace('*', '').trim() || 
                          document.querySelector(`.form-group:has([name="${field.id}"]) label`)?.textContent.replace('*', '').trim() ||
                          document.querySelector(`.form-group:has(.rating-options[data-field="${field.id}"]) label`)?.textContent.replace('*', '').trim() ||
                          field.id;
                          
        let valueText = "";
        
        // رسم الخرائط وتوافق أسماء الحقول العلائقية في Supabase ومفاتيح LocalStorage
        let dataKey = field.id;
        if (supabaseClient) {
            if (field.id === 'f1_dept') dataKey = 'department_name';
            else if (field.id === 'f1_process') dataKey = 'process_name';
            else if (field.id === 'f1_know_type') dataKey = 'knowledge_type';
            else if (field.id === 'f1_expert_name') dataKey = 'knowledge_owner_name';
            else if (field.id === 'f1_expert_job') dataKey = 'knowledge_owner_job';
            else if (field.id === 'f1_storage') dataKey = 'storage_location';
            else if (field.id === 'f1_risk') dataKey = 'risk_level';
            else if (field.id === 'f1_doc_status') dataKey = 'documentation_status';
            
            else if (field.id === 'f2_title') dataKey = 'knowledge_title';
            else if (field.id === 'f2_code') dataKey = 'reference_code';
            else if (field.id === 'f2_dept') dataKey = 'owning_department';
            else if (field.id === 'f2_expert_name') dataKey = 'expert_name';
            else if (field.id === 'f2_expert_sig') dataKey = 'expert_signature';
            else if (field.id === 'f2_expert_date') dataKey = 'expert_date';
            else if (field.id === 'f2_goal') dataKey = 'objective';
            else if (field.id === 'f2_scope') dataKey = 'application_scope';
            else if (field.id === 'f2_inputs') dataKey = 'input_requirements';
            else if (field.id === 'f2_tools') dataKey = 'associated_tools';
            else if (field.id === 'f2_tips') dataKey = 'expert_tips';
            else if (field.id === 'f2_review_date') dataKey = 'next_review_date';
            
            else if (field.id === 'f3_asset') dataKey = 'asset_name';
            else if (field.id === 'f3_assessor') dataKey = 'assessor_name';
            else if (field.id === 'f3_date') dataKey = 'assessment_date';
            else if (field.id === 'f3_acc') dataKey = 'accuracy_score';
            else if (field.id === 'f3_comp') dataKey = 'completeness_score';
            else if (field.id === 'f3_clarity') dataKey = 'clarity_score';
            else if (field.id === 'f3_recency') dataKey = 'recency_score';
            else if (field.id === 'f3_access') dataKey = 'accessibility_score';
            
            else if (field.id === 'f4_name') dataKey = 'project_name';
            else if (field.id === 'f4_close_date') dataKey = 'closure_date';
            else if (field.id === 'f4_leader') dataKey = 'team_leader';
            else if (field.id === 'f4_planned') dataKey = 'planned_goals';
            else if (field.id === 'f4_actual') dataKey = 'actual_results';
            else if (field.id === 'f4_reason') dataKey = 'root_cause_difference';
            else if (field.id === 'f4_lesson') dataKey = 'lesson_learned';
            else if (field.id === 'f4_rec') dataKey = 'future_recommendation';
            else if (field.id === 'f4_owner') dataKey = 'recommendation_owner';
            else if (field.id === 'f4_status') dataKey = 'closure_status';
            
            else if (field.id === 'f5_name') dataKey = 'project_name';
            else if (field.id === 'f5_manager') dataKey = 'project_manager';
            else if (field.id === 'f5_start') dataKey = 'expected_start_date';
            else if (field.id === 'f5_end') dataKey = 'target_end_date';
            else if (field.id === 'f5_goals') dataKey = 'expected_outputs';
            else if (field.id === 'f5_date_analysis') dataKey = 'requirements_analysis_date';
            else if (field.id === 'f5_date_dev') dataKey = 'development_automation_date';
            else if (field.id === 'f5_date_test') dataKey = 'beta_testing_date';
            else if (field.id === 'f5_date_launch') dataKey = 'launch_training_date';
            else if (field.id === 'f5_resources') dataKey = 'required_resources';
            else if (field.id === 'f5_risks') dataKey = 'expected_risks';
            else if (field.id === 'f5_progress') dataKey = 'current_progress_percentage';
            else if (field.id === 'f5_status') dataKey = 'project_status';
        }
        
        const dataVal = detailData[dataKey];
        
        if (field.type === 'radio') {
            if (field.id === 'f1_know_type') valueText = KNOWLEDGE_TYPES[dataVal] || '';
            else if (field.id === 'f1_risk') valueText = RISK_LEVELS[dataVal] || '';
            else if (field.id === 'f1_doc_status') valueText = DOC_STATUSES[dataVal] || '';
            else if (field.id === 'f4_status') valueText = CLOSURE_STATUSES[dataVal] || '';
            else if (field.id === 'f5_status') valueText = PROJECT_STATUSES[dataVal] || '';
            else valueText = dataVal || '';
        } else if (field.type === 'rating') {
            valueText = `${dataVal || 0} نجوم`;
        } else {
            valueText = dataVal || '';
        }
        
        const item = document.createElement('div');
        item.className = 'review-field';
        item.innerHTML = `
            <div class="review-label">${labelText}</div>
            <div class="review-value">${valueText ? escapeHTML(valueText) : '<span class="empty">لا يوجد</span>'}</div>
        `;
        reviewGrid.appendChild(item);
    });

    if (formType === 'form2') {
        const stepsItem = document.createElement('div');
        stepsItem.className = 'review-field';
        stepsItem.style.gridColumn = 'span 2';
        
        let stepsHtml = "<ol style='padding-right: 20px; margin-top: 8px;'>";
        const stepsArr = detailData.f2_steps || [];
        stepsArr.forEach(st => {
            if (st.trim() !== '') stepsHtml += `<li>${escapeHTML(st)}</li>`;
        });
        stepsHtml += "</ol>";
        
        stepsItem.innerHTML = `
            <div class="review-label">الخطوات الإجرائية</div>
            <div class="review-value">${stepsHtml}</div>
        `;
        reviewGrid.appendChild(stepsItem);
    }
    
    if (formType === 'form3') {
        const decisionText = DECISIONS[detailData.accreditation_decision || detailData.f3_decision] || 'مرفوض';
        const totalScore = detailData.total_score || detailData.f3_total || '';
        const notesText = detailData.assessor_notes || detailData.f3_notes || '';
        
        const extraGrid = document.createElement('div');
        extraGrid.className = 'review-grid';
        extraGrid.style.gridColumn = 'span 2';
        extraGrid.innerHTML = `
            <div class="review-field">
                <div class="review-label">مجموع الدرجات (من 25)</div>
                <div class="review-value">${escapeHTML(totalScore)}</div>
            </div>
            <div class="review-field">
                <div class="review-label">قرار الاعتماد</div>
                <div class="review-value">${decisionText}</div>
            </div>
            <div class="review-field" style="grid-column: span 2;">
                <div class="review-label">ملاحظات المقيم</div>
                <div class="review-value">${notesText ? escapeHTML(notesText) : '<span class="empty">لا توجد ملاحظات</span>'}</div>
            </div>
        `;
        reviewGrid.appendChild(extraGrid);
    }

    if (formType === 'form1') {
        const notesText = detailData.team_notes || detailData.f1_notes || '';
        const notesItem = document.createElement('div');
        notesItem.className = 'review-field';
        notesItem.style.gridColumn = 'span 2';
        notesItem.innerHTML = `
            <div class="review-label">ملاحظات فريق الحصر</div>
            <div class="review-value">${notesText ? escapeHTML(notesText) : '<span class="empty">لا توجد ملاحظات</span>'}</div>
        `;
        reviewGrid.appendChild(notesItem);
    }
    
    container.appendChild(reviewGrid);
    
    const modalFooter = document.getElementById('details_modal_footer');
    if (modalFooter) {
        modalFooter.innerHTML = `
            <button class="btn btn-primary" id="btn_print_detail_modal">طباعة وتصدير PDF</button>
            <button class="btn btn-secondary btn-close-details-modal">إغلاق</button>
        `;
        document.getElementById("btn_print_detail_modal")?.addEventListener("click", () => printSubmissionDirectly(submissionId, formType));
        modalFooter.querySelector('.btn-close-details-modal')?.addEventListener('click', () => closeDetailsModal());
    }
    
    document.getElementById('details-modal').classList.add('active');
}

function closeDetailsModal() {
    document.getElementById('details-modal').classList.remove('active');
}

// حذف طلب سحابياً أو محلياً
async function deleteSubmission(submissionId) {
    if (confirm(`هل أنت متأكد من رغبتك في حذف الطلب رقم ${submissionId} بشكل نهائي؟`)) {
        if (supabaseClient) {
            showToast("جاري حذف الطلب من السحابة...", "info");
            try {
                const { error } = await supabaseClient.from('submissions').delete().eq('id', submissionId);
                if (error) throw error;
                showToast('تم حذف الطلب بنجاح من قاعدة البيانات السحابية', 'success');
            } catch (err) {
                console.error("Delete Error:", err);
                showToast("فشل الحذف من السحابة، يرجى فحص الصلاحيات", "danger");
            }
        } else {
            let submissions = JSON.parse(localStorage.getItem('km_submissions'));
            submissions = submissions.filter(s => s.id !== submissionId);
            localStorage.setItem('km_submissions', JSON.stringify(submissions));
            showToast('تم حذف الطلب بنجاح محلياً', 'success');
        }
        await renderAdminSubmissions();
    }
}

// 14. التصدير الفعلي إلى Excel (صيغة CSV متوافقة مع Excel مع BOM للغة العربية)
async function exportSubmissionsToExcel() {
    let submissions = [];
    if (supabaseClient) {
        try {
            submissions = await fetchAllSubmissions();
        } catch (e) {
            submissions = getLocalSubmissions();
        }
    } else {
        submissions = getLocalSubmissions();
    }
    
    if (submissions.length === 0) {
        showToast('لا توجد بيانات لتصديرها حالياً', 'danger');
        return;
    }
    
    let csvContent = "\uFEFF"; // إضافة BOM للغة العربية
    csvContent += "الرقم المرجعي (التسلسلي),المعرف الأساسي,نوع النموذج,الإدارة / القسم,عنوان المعرفة أو العملية,تاريخ التقديم,حالة المراجعة,طريقة الإدخال,تصنيف النموذج 5,الملف المصدر\n";
    
    submissions.forEach(sub => {
        const meta = extractSubmissionMeta(sub);
        const displayId = getDisplayReferenceId(sub.id);
        const dateStr = new Date(sub.created_at || sub.submitted_at).toLocaleDateString('ar-EG', {
            year: 'numeric', month: '2-digit', day: '2-digit'
        });

        const row = [
            `"${displayId}"`,
            `"${sub.id}"`,
            `"${FORM_NAMES[sub.form_type] || sub.form_type}"`,
            `"${(meta.dept || '').replace(/"/g, '""')}"`,
            `"${(meta.title || '').replace(/"/g, '""')}"`,
            `"${dateStr}"`,
            `"${({pending:'بانتظار المراجعة',approved:'معتمد',rejected:'مرفوض',needs_info:'يحتاج استكمال'})[sub.review_status] || 'معتمد'}"`,
            `"${sub.ingest_method === 'auto' ? 'أرشفة آلية' : 'يدوي'}"`,
            `"${sub.form5_strategic_project_plan?.record_category ? (CATEGORY_LABELS[sub.form5_strategic_project_plan.record_category] || '') : ''}"`,
            `"${(sub.source_path || '').replace(/"/g, '""')}"`
        ];
        csvContent += row.join(",") + "\n";
    });
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `KM_Export_${new Date().toISOString().slice(0, 10)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast('تم تصدير البيانات بنجاح', 'success');
}

// 15. طباعة النماذج بشكل مطابق للأصل الورقي
async function printSubmissionDirectly(submissionId, formType) {
    showToast("جاري تهيئة صفحة الطباعة...", "info");
    const detailData = await getSubmissionDetailData(submissionId, formType);
    if (!detailData) {
        showToast("فشل جلب البيانات للطباعة", "danger");
        return;
    }

    const printArea = document.createElement('div');
    printArea.id = 'print-container-temp';
    printArea.style.direction = 'rtl';
    printArea.style.fontFamily = 'Cairo, sans-serif';
    printArea.style.padding = '40px';
    
    const htmlContent = `
        <div style="text-align: center; margin-bottom: 30px; border-bottom: 3px double #000; padding-bottom: 20px;">
            <h2 style="font-size: 24px; font-weight: 800; margin-bottom: 5px;">منصة إدارة المعرفة التفاعلية</h2>
            <h3 style="font-size: 18px; font-weight: 700; color: #555;">${FORM_NAMES[formType]}</h3>
            <div style="display: flex; justify-content: space-between; margin-top: 15px; font-size: 12px; color: #777;">
                <span>الرقم المرجعي للطلب: ${escapeHTML(submissionId)}</span>
                <span>تاريخ التقديم: ${new Date().toLocaleDateString('ar-EG')}</span>
            </div>
        </div>
        <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
            ${generatePrintTableRows(formType, detailData)}
        </table>
    `;
    
    printArea.innerHTML = htmlContent;
    document.body.appendChild(printArea);
    
    const originalStyle = document.createElement('style');
    originalStyle.id = 'print-style-temp';
    originalStyle.innerHTML = `
        @media print {
            body > *:not(#print-container-temp) {
                display: none !important;
            }
            #print-container-temp {
                display: block !important;
                position: absolute;
                top: 0;
                right: 0;
                width: 100%;
            }
        }
    `;
    document.head.appendChild(originalStyle);
    
    window.print();
    
    document.body.removeChild(printArea);
    document.head.removeChild(originalStyle);
}

function generatePrintTableRows(formType, data) {
    const config = FORM_FIELDS_CONFIG[formType];
    let rowsHtml = "";
    
    config.forEach(field => {
        const labelText = document.querySelector(`label[for="${field.id}"]`)?.textContent.replace('*', '').trim() || field.id;
        
        let dataKey = field.id;
        if (supabaseClient) {
            // رسم خرائط الحقول
            if (field.id === 'f1_dept') dataKey = 'department_name';
            else if (field.id === 'f1_process') dataKey = 'process_name';
            else if (field.id === 'f1_know_type') dataKey = 'knowledge_type';
            else if (field.id === 'f1_expert_name') dataKey = 'knowledge_owner_name';
            else if (field.id === 'f1_expert_job') dataKey = 'knowledge_owner_job';
            else if (field.id === 'f1_storage') dataKey = 'storage_location';
            else if (field.id === 'f1_risk') dataKey = 'risk_level';
            else if (field.id === 'f1_doc_status') dataKey = 'documentation_status';
            
            else if (field.id === 'f2_title') dataKey = 'knowledge_title';
            else if (field.id === 'f2_code') dataKey = 'reference_code';
            else if (field.id === 'f2_dept') dataKey = 'owning_department';
            else if (field.id === 'f2_expert_name') dataKey = 'expert_name';
            else if (field.id === 'f2_expert_sig') dataKey = 'expert_signature';
            else if (field.id === 'f2_expert_date') dataKey = 'expert_date';
            else if (field.id === 'f2_goal') dataKey = 'objective';
            else if (field.id === 'f2_scope') dataKey = 'application_scope';
            else if (field.id === 'f2_inputs') dataKey = 'input_requirements';
            else if (field.id === 'f2_tools') dataKey = 'associated_tools';
            else if (field.id === 'f2_tips') dataKey = 'expert_tips';
            else if (field.id === 'f2_review_date') dataKey = 'next_review_date';
            
            else if (field.id === 'f3_asset') dataKey = 'asset_name';
            else if (field.id === 'f3_assessor') dataKey = 'assessor_name';
            else if (field.id === 'f3_date') dataKey = 'assessment_date';
            else if (field.id === 'f3_acc') dataKey = 'accuracy_score';
            else if (field.id === 'f3_comp') dataKey = 'completeness_score';
            else if (field.id === 'f3_clarity') dataKey = 'clarity_score';
            else if (field.id === 'f3_recency') dataKey = 'recency_score';
            else if (field.id === 'f3_access') dataKey = 'accessibility_score';
            
            else if (field.id === 'f4_name') dataKey = 'project_name';
            else if (field.id === 'f4_close_date') dataKey = 'closure_date';
            else if (field.id === 'f4_leader') dataKey = 'team_leader';
            else if (field.id === 'f4_planned') dataKey = 'planned_goals';
            else if (field.id === 'f4_actual') dataKey = 'actual_results';
            else if (field.id === 'f4_reason') dataKey = 'root_cause_difference';
            else if (field.id === 'f4_lesson') dataKey = 'lesson_learned';
            else if (field.id === 'f4_rec') dataKey = 'future_recommendation';
            else if (field.id === 'f4_owner') dataKey = 'recommendation_owner';
            else if (field.id === 'f4_status') dataKey = 'closure_status';
            
            else if (field.id === 'f5_name') dataKey = 'project_name';
            else if (field.id === 'f5_manager') dataKey = 'project_manager';
            else if (field.id === 'f5_start') dataKey = 'expected_start_date';
            else if (field.id === 'f5_end') dataKey = 'target_end_date';
            else if (field.id === 'f5_goals') dataKey = 'expected_outputs';
            else if (field.id === 'f5_date_analysis') dataKey = 'requirements_analysis_date';
            else if (field.id === 'f5_date_dev') dataKey = 'development_automation_date';
            else if (field.id === 'f5_date_test') dataKey = 'beta_testing_date';
            else if (field.id === 'f5_date_launch') dataKey = 'launch_training_date';
            else if (field.id === 'f5_resources') dataKey = 'required_resources';
            else if (field.id === 'f5_risks') dataKey = 'expected_risks';
            else if (field.id === 'f5_progress') dataKey = 'current_progress_percentage';
            else if (field.id === 'f5_status') dataKey = 'project_status';
        }
        
        let val = data[dataKey];
        if (field.type === 'radio') {
            if (field.id === 'f1_know_type') val = KNOWLEDGE_TYPES[val] || val;
            else if (field.id === 'f1_risk') val = RISK_LEVELS[val] || val;
            else if (field.id === 'f1_doc_status') val = DOC_STATUSES[val] || val;
            else if (field.id === 'f4_status') val = CLOSURE_STATUSES[val] || val;
            else if (field.id === 'f5_status') val = PROJECT_STATUSES[val] || val;
        } else if (field.type === 'rating') {
            val = `★ `.repeat(val) + `☆ `.repeat(5 - val) + ` (${val} من 5)`;
        }
        
        rowsHtml += `
            <tr style="border-bottom: 1px solid #ccc;">
                <td style="padding: 12px; font-weight: 700; width: 30%; background-color: #f9f9f9; border: 1px solid #ccc;">${labelText}</td>
                <td style="padding: 12px; border: 1px solid #ccc; white-space: pre-line;">${val ? escapeHTML(val) : 'لا يوجد'}</td>
            </tr>
        `;
    });
    
    if (formType === 'form2') {
        let stepsHtml = "<ol style='padding-right: 20px;'>";
        const stepsArr = data.f2_steps || [];
        stepsArr.forEach(st => {
            if (st.trim() !== '') stepsHtml += `<li>${escapeHTML(st)}</li>`;
        });
        stepsHtml += "</ol>";
        rowsHtml += `
            <tr style="border-bottom: 1px solid #ccc;">
                <td style="padding: 12px; font-weight: 700; background-color: #f9f9f9; border: 1px solid #ccc;">الخطوات الإجرائية</td>
                <td style="padding: 12px; border: 1px solid #ccc;">${stepsHtml}</td>
            </tr>
        `;
    }
    
    if (formType === 'form3') {
        const decisionText = DECISIONS[data.accreditation_decision || data.f3_decision] || '';
        const totalScore = data.total_score || data.f3_total || '';
        const notesText = data.assessor_notes || data.f3_notes || '';
        
        rowsHtml += `
            <tr style="border-bottom: 1px solid #ccc;">
                <td style="padding: 12px; font-weight: 700; background-color: #f9f9f9; border: 1px solid #ccc;">مجموع الدرجات (من 25)</td>
                <td style="padding: 12px; border: 1px solid #ccc;">${totalScore ? escapeHTML(totalScore) : ''}</td>
            </tr>
            <tr style="border-bottom: 1px solid #ccc;">
                <td style="padding: 12px; font-weight: 700; background-color: #f9f9f9; border: 1px solid #ccc;">قرار الاعتماد</td>
                <td style="padding: 12px; border: 1px solid #ccc; font-weight: bold;">${decisionText}</td>
            </tr>
            <tr style="border-bottom: 1px solid #ccc;">
                <td style="padding: 12px; font-weight: 700; background-color: #f9f9f9; border: 1px solid #ccc;">ملاحظات المقيم</td>
                <td style="padding: 12px; border: 1px solid #ccc;">${notesText ? escapeHTML(notesText) : 'لا توجد'}</td>
            </tr>
        `;
    }
    
    if (formType === 'form1') {
        const notesText = data.team_notes || data.f1_notes || '';
        rowsHtml += `
            <tr style="border-bottom: 1px solid #ccc;">
                <td style="padding: 12px; font-weight: 700; background-color: #f9f9f9; border: 1px solid #ccc;">ملاحظات فريق الحصر</td>
                <td style="padding: 12px; border: 1px solid #ccc;">${notesText ? escapeHTML(notesText) : 'لا توجد'}</td>
            </tr>
        `;
    }
    
    return rowsHtml;
}

// 16. نظام التنبيهات المنبثقة (Toasts)
function showToast(message, type = 'info') {
    const toast = document.getElementById('alert_toast');
    if (!toast) return;
    
    toast.textContent = message;
    toast.className = 'alert-toast show';
    
    if (type === 'success') toast.classList.add('success');
    else if (type === 'danger') toast.classList.add('danger');
    else if (type === 'warning') toast.classList.add('warning');
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 4000);
}


// =========================================================================
// مصادقة المراجعين وإدارة الجلسات السحابية (C-02 Admin Authentication)
// =========================================================================

async function checkAdminSession() {
    // الدخول يتم عبر بوابة المنصة؛ لوحة الإدارة تظهر للمراجعين والمدير فقط بحسب الدور المخزن في قاعدة البيانات
    const loginCard = document.getElementById('admin-login-card');
    const adminWorkspace = document.getElementById('admin-workspace');
    const userEmailSpan = document.getElementById('admin-user-email');
    const allowed = typeof isReviewerRole === 'function' && isReviewerRole();
    if (loginCard) loginCard.style.display = 'none';
    if (adminWorkspace) adminWorkspace.style.display = allowed ? 'block' : 'none';
    if (userEmailSpan && currentUser) userEmailSpan.textContent = currentUser.full_name || currentUser.email;
    if (allowed) await renderAdminSubmissions();
}

async function handleAdminLogin() {
    const emailInput = document.getElementById('admin_login_email');
    const passwordInput = document.getElementById('admin_login_password');
    const errorBox = document.getElementById('admin_login_error');

    if (!emailInput || !passwordInput) return;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
        if (errorBox) {
            errorBox.textContent = 'يرجى إدخال البريد الإلكتروني وكلمة المرور';
            errorBox.style.display = 'block';
        }
        return;
    }

    if (!supabaseClient) {
        showToast("الخدمة السحابية غير متصلة، لا يمكن تسجيل الدخول", "danger");
        return;
    }

    showToast("جاري التحقق من بيانات الدخول...", "info");
    if (errorBox) errorBox.style.display = 'none';

    try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email: email,
            password: password
        });

        if (error) {
            if (errorBox) {
                errorBox.textContent = 'فشل تسجيل الدخول: ' + (error.message || 'بيانات اعتماد غير صحيحة');
                errorBox.style.display = 'block';
            }
            showToast("فشل تسجيل الدخول: " + error.message, "danger");
            return;
        }

        showToast("تم تسجيل الدخول بنجاح كـ مراجع معتمد ✔️", "success");
        emailInput.value = '';
        passwordInput.value = '';
        await checkAdminSession();
    } catch (err) {
        console.error("Login Exception:", err);
        if (errorBox) {
            errorBox.textContent = 'حدث خطأ في عملية الاتصال بالمصادقة';
            errorBox.style.display = 'block';
        }
    }
}

async function handleAdminLogout() {
    if (supabaseClient) await supabaseClient.auth.signOut();
    window.location.reload();
}

// =========================================================================
// استعادة وتحديث كلمة المرور للمراجعين (Password Recovery Flow)
// =========================================================================

function openForgotPasswordModal() {
    const modal = document.getElementById('forgot-password-modal');
    const emailLoginInput = document.getElementById('admin_login_email');
    const emailForgotInput = document.getElementById('forgot_email_input');
    const msgBox = document.getElementById('forgot_password_msg');

    if (msgBox) {
        msgBox.style.display = 'none';
        msgBox.textContent = '';
    }

    if (emailForgotInput && emailLoginInput && emailLoginInput.value.trim()) {
        emailForgotInput.value = emailLoginInput.value.trim();
    }

    if (modal) modal.classList.add('active');
}

function closeForgotPasswordModal() {
    const modal = document.getElementById('forgot-password-modal');
    if (modal) modal.classList.remove('active');
}

function closeUpdatePasswordModal() {
    const modal = document.getElementById('update-password-modal');
    // في حالة كلمة المرور المؤقتة لا يُسمح بإغلاق النافذة قبل تعيين كلمة جديدة
    if (modal && modal.classList.contains('forced')) return;
    if (modal) modal.classList.remove('active');
}

async function handleForgotPasswordRequest() {
    const emailInput = document.getElementById('forgot_email_input');
    const msgBox = document.getElementById('forgot_password_msg');
    const sendBtn = document.getElementById('btn_send_reset_password');

    if (!emailInput || !emailInput.value.trim()) {
        if (msgBox) {
            msgBox.innerHTML = 'يرجى إدخال البريد الإلكتروني المسجل';
            msgBox.style.display = 'block';
            msgBox.style.backgroundColor = '#fee2e2';
            msgBox.style.color = 'var(--danger)';
        }
        return;
    }

    if (!supabaseClient) {
        showToast('الخدمة السحابية غير متصلة، لا يمكن إرسال الطلب', 'danger');
        return;
    }

    const email = emailInput.value.trim();

    if (msgBox) {
        msgBox.innerHTML = 'جاري إرسال رابط التعيين...';
        msgBox.style.display = 'block';
        msgBox.style.backgroundColor = '#e0f2fe';
        msgBox.style.color = '#0369a1';
    }
    if (sendBtn) sendBtn.disabled = true;

    try {
        const { data, error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin
        });

        if (error) {
            if (msgBox) {
                msgBox.innerHTML = 'تعذر الإرسال: ' + (error.message || 'حدث خطأ غير متوقع');
                msgBox.style.backgroundColor = '#fee2e2';
                msgBox.style.color = 'var(--danger)';
            }
        } else {
            if (msgBox) {
                msgBox.innerHTML = '✔️ تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني بنجاح!<br><br>💡 يرجى تفقد صندوق الوارد، وكذلك مجلد <strong>الرسائل غير المرغوب فيها (Spam / Junk)</strong>.';
                msgBox.style.backgroundColor = '#f0fdf4';
                msgBox.style.color = '#15803d';
            }
            showToast('تم إرسال رابط تعيين كلمة المرور بنجاح ✔️', 'success');
        }
    } catch (err) {
        console.error('Password reset request error:', err);
        if (msgBox) {
            msgBox.innerHTML = 'حدث خطأ أثناء الاتصال بالخادم';
            msgBox.style.backgroundColor = '#fee2e2';
            msgBox.style.color = 'var(--danger)';
        }
    } finally {
        if (sendBtn) sendBtn.disabled = false;
    }
}

async function handleUpdatePasswordSubmit() {
    const newPwdInput = document.getElementById('new_password_input');
    const confirmPwdInput = document.getElementById('confirm_password_input');
    const msgBox = document.getElementById('update_password_msg');
    const saveBtn = document.getElementById('btn_save_new_password');

    if (!newPwdInput || !confirmPwdInput) return;

    const newPwd = newPwdInput.value;
    const confirmPwd = confirmPwdInput.value;

    if (!newPwd || newPwd.length < 8 || !/[A-Za-z]/.test(newPwd) || !/[0-9]/.test(newPwd)) {
        if (msgBox) {
            msgBox.innerHTML = 'يجب ألا تقل كلمة المرور عن 8 خانات، وأن تجمع بين حروف إنجليزية وأرقام';
            msgBox.style.display = 'block';
            msgBox.style.backgroundColor = '#fee2e2';
            msgBox.style.color = 'var(--danger)';
        }
        return;
    }

    if (newPwd !== confirmPwd) {
        if (msgBox) {
            msgBox.innerHTML = 'كلمتا المرور غير متطابقتين';
            msgBox.style.display = 'block';
            msgBox.style.backgroundColor = '#fee2e2';
            msgBox.style.color = 'var(--danger)';
        }
        return;
    }

    if (!supabaseClient) {
        showToast('الخدمة السحابية غير متصلة', 'danger');
        return;
    }

    if (msgBox) {
        msgBox.innerHTML = 'جاري حفظ كلمة المرور الجديدة...';
        msgBox.style.display = 'block';
        msgBox.style.backgroundColor = '#e0f2fe';
        msgBox.style.color = '#0369a1';
    }
    if (saveBtn) saveBtn.disabled = true;

    try {
        const { error } = await supabaseClient.auth.updateUser({
            password: newPwd,
            data: { must_change_password: false }
        });

        if (error) {
            if (msgBox) {
                msgBox.innerHTML = 'فشل تحديث كلمة المرور: ' + error.message;
                msgBox.style.backgroundColor = '#fee2e2';
                msgBox.style.color = 'var(--danger)';
            }
        } else {
            if (msgBox) {
                msgBox.innerHTML = '✔️ تم تحديث كلمة المرور بنجاح! جاري تسجيل الدخول...';
                msgBox.style.backgroundColor = '#f0fdf4';
                msgBox.style.color = '#15803d';
            }
            showToast('تم تحديث كلمة المرور بنجاح ✔️', 'success');

            setTimeout(() => {
                if (window.history.replaceState) {
                    window.history.replaceState(null, null, window.location.pathname);
                }
                window.location.reload();
            }, 1500);
        }
    } catch (err) {
        console.error('Password update error:', err);
        if (msgBox) {
            msgBox.innerHTML = 'حدث خطأ في عملية التحديث';
            msgBox.style.backgroundColor = '#fee2e2';
            msgBox.style.color = 'var(--danger)';
        }
    } finally {
        if (saveBtn) saveBtn.disabled = false;
    }
}


function setupDOMEventListeners() {
    // 1. كروت لوحة القيادة
    document.querySelectorAll('.dashboard-card[data-dash-form]').forEach(card => {
        card.addEventListener('click', () => {
            const formsNav = document.querySelector('[data-target="forms-page"]');
            if (formsNav) formsNav.click();
            const targetForm = card.getAttribute('data-dash-form');
            const formBtn = document.querySelector('[data-form="' + targetForm + '"]');
            if (formBtn) formBtn.click();
        });
    });

    // 2. تبويبات النماذج الداخلية
    document.querySelectorAll('.form-tab-btn[data-inner-tab-form]').forEach(btn => {
        btn.addEventListener('click', () => {
            const formId = btn.getAttribute('data-inner-tab-form');
            const idx = parseInt(btn.getAttribute('data-inner-tab-index'), 10);
            switchInnerTab(formId, idx);
        });
    });

    // 3. أزرار إفراغ المسودات
    document.querySelectorAll('.btn-reset-form').forEach(btn => {
        btn.addEventListener('click', () => resetActiveForm());
    });

    // 4. أزرار فتح لوحة المراجعة
    document.querySelectorAll('.btn-open-review-panel').forEach(btn => {
        btn.addEventListener('click', () => openReviewPanel());
    });

    // 5. أزرار إغلاق المودالات
    document.querySelectorAll('.btn-close-review-modal').forEach(btn => {
        btn.addEventListener('click', () => closeReviewModal());
    });

    document.querySelectorAll('.btn-close-details-modal').forEach(btn => {
        btn.addEventListener('click', () => closeDetailsModal());
    });

    // تفويض نقر إغلاق نافذة التفاصيل عند النقر على الخلفية أو الزر
    const detailsModal = document.getElementById('details-modal');
    if (detailsModal) {
        detailsModal.addEventListener('click', (e) => {
            if (e.target.closest('.btn-close-details-modal') || e.target === detailsModal) {
                closeDetailsModal();
            }
        });
    }

    // تفاعل نافذة النماذج الاسترشادية المكتملة
    const exemplarModal = document.getElementById('exemplar-modal');
    const openExemplarBtn = document.getElementById('btn_open_exemplar_modal');
    if (openExemplarBtn && exemplarModal) {
        openExemplarBtn.addEventListener('click', () => {
            exemplarModal.classList.add('active');
        });
    }

    if (exemplarModal) {
        exemplarModal.addEventListener('click', (e) => {
            if (e.target.closest('.btn-close-exemplar-modal') || e.target === exemplarModal) {
                exemplarModal.classList.remove('active');
            }
        });
    }

    document.querySelectorAll('.btn-exemplar-tab').forEach(tabBtn => {
        tabBtn.addEventListener('click', () => {
            document.querySelectorAll('.btn-exemplar-tab').forEach(b => {
                b.classList.remove('active', 'btn-primary');
                b.classList.add('btn-secondary');
            });
            tabBtn.classList.add('active', 'btn-primary');
            tabBtn.classList.remove('btn-secondary');

            const targetId = tabBtn.getAttribute('data-target');
            document.querySelectorAll('.exemplar-content-tab').forEach(content => {
                if (content.id === targetId) {
                    content.style.display = 'block';
                    content.classList.add('active');
                } else {
                    content.style.display = 'none';
                    content.classList.remove('active');
                }
            });
        });
    });

    // التصفية السريعة بنقر بطاقات الإحصائيات في لوحة الإدارة
    document.querySelectorAll('.stat-card.stat-clickable').forEach(card => {
        card.addEventListener('click', async () => {
            const formType = card.getAttribute('data-filter-form');
            const filterSelect = document.getElementById('admin_filter_form');
            if (filterSelect && formType) {
                filterSelect.value = formType;
                await renderAdminSubmissions();
            }
        });
    });

    // 6. زر إرسال النموذج النهائي
    const submitBtn = document.getElementById('btn_submit_active_form');
    if (submitBtn) {
        submitBtn.addEventListener('click', () => submitActiveForm());
    }

    // 7. أزرار إعدادات Supabase
    const saveSbBtn = document.getElementById('btn_save_supabase_connection');
    if (saveSbBtn) {
        saveSbBtn.addEventListener('click', () => testAndSaveSupabaseConnection());
    }

    const disSbBtn = document.getElementById('btn_disconnect_supabase');
    if (disSbBtn) {
        disSbBtn.addEventListener('click', () => disconnectSupabase());
    }

    // 8. زر تصدير Excel
    const exportBtn = document.getElementById('btn_export_excel');
    if (exportBtn) {
        exportBtn.addEventListener('click', () => exportSubmissionsToExcel());
    }

    // 9. نموذج تسجيل دخول المراجعين وتسجيل الخروج
    const loginForm = document.getElementById('admin_login_form');
    if (loginForm) {
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            handleAdminLogin();
        });
    }

    const logoutBtn = document.getElementById('btn_admin_logout');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => handleAdminLogout());
    }

    // 10. التفويض على الجدول (Event Delegation) لأزرار الجدول
    const tbody = document.getElementById('admin_table_body');
    if (tbody) {
        
    // أحداث استعادة كلمة المرور
    const openForgotBtn = document.getElementById('btn_open_forgot_modal');
    if (openForgotBtn) {
        openForgotBtn.addEventListener('click', () => openForgotPasswordModal());
    }

    document.querySelectorAll('.btn-close-forgot-modal').forEach(btn => {
        btn.addEventListener('click', () => closeForgotPasswordModal());
    });

    document.querySelectorAll('.btn-close-update-pwd-modal').forEach(btn => {
        btn.addEventListener('click', () => closeUpdatePasswordModal());
    });

    const sendResetBtn = document.getElementById('btn_send_reset_password');
    if (sendResetBtn) {
        sendResetBtn.addEventListener('click', () => handleForgotPasswordRequest());
    }

    const saveNewPwdBtn = document.getElementById('btn_save_new_password');
    if (saveNewPwdBtn) {
        saveNewPwdBtn.addEventListener('click', () => handleUpdatePasswordSubmit());
    }

    tbody.addEventListener('click', (e) => {
            const viewBtn = e.target.closest('.btn-view-sub');
            if (viewBtn) {
                viewSubmissionDetails(viewBtn.getAttribute('data-id'), viewBtn.getAttribute('data-type'));
                return;
            }
            const printBtn = e.target.closest('.btn-print-sub');
            if (printBtn) {
                printSubmissionDirectly(printBtn.getAttribute('data-id'), printBtn.getAttribute('data-type'));
                return;
            }
            const reviewBtn = e.target.closest('.btn-review');
            if (reviewBtn) {
                setReviewStatus(reviewBtn.getAttribute('data-id'), reviewBtn.getAttribute('data-status'));
                return;
            }
            const deleteBtn = e.target.closest('.btn-delete-sub');
            if (deleteBtn) {
                deleteSubmission(deleteBtn.getAttribute('data-id'));
                return;
            }
        });
    }
}
