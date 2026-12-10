/**
 * platform.js — وحدات المنصة المضافة (2026-12-09)
 * 1) بوابة الدخول الإلزامية للموظفين (دخول / إنشاء حساب بنطاق المؤسسة)
 * 2) الأدوار وإظهار الصفحات حسب الدور
 * 3) المهام المعرفية الإلزامية (رعاية المعرفة الضمنية) ولوحة الالتزام
 * 4) طابور مراجعة السجلات المؤرشفة آليًا
 * 5) إدارة المستخدمين والأدوار (للمدير)
 */

// رابط الدعوة يصل بـ type=invite في عنوان الصفحة؛ نلتقطه قبل أن تستهلكه مكتبة Supabase
const pendingInviteSetup = /type=invite/.test(window.location.hash || '');

let currentUser = null;          // { id, email, role, full_name, department }
let activeTaskContext = null;    // المهمة التي ينفذها الموظف حاليًا
let staffDirectory = [];         // للمراجعين: قائمة الحسابات لإسناد المهام

const ROLE_LABELS = { pending: 'بانتظار الاعتماد', employee: 'موظف', reviewer: 'مراجع', admin: 'مدير المنصة' };
const TASK_TYPE_LABELS = {
    document_tacit: 'توثيق معرفة ضمنية',
    lessons_learned: 'دروس مستفادة',
    review_overdue: 'مراجعة وثيقة متأخرة',
    knowledge_transfer: 'نقل معرفة'
};
const REVIEW_LABELS = { pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', needs_info: 'يحتاج استكمال' };
const CATEGORY_LABELS = {
    km_project: 'مشروع إدارة معرفة',
    internal_initiative: 'مبادرة داخلية',
    funded_project: 'مشروع ممول / اتفاقية',
    grant_proposal: 'مقترح منحة وارد',
    unclassified: 'غير مصنف'
};
const ALLOWED_DOMAIN_HINT = 'hcharity.org';

function isReviewerRole() { return currentUser && ['reviewer', 'admin'].includes(currentUser.role); }
function isAdminRole() { return currentUser && currentUser.role === 'admin'; }
function isStaffRole() { return currentUser && ['employee', 'reviewer', 'admin'].includes(currentUser.role); }

function formatDateAr(d) {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('ar-SA-u-ca-gregory', { year: 'numeric', month: 'short', day: 'numeric' });
}

function daysUntil(dateStr) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d = new Date(dateStr); d.setHours(0, 0, 0, 0);
    return Math.round((d - today) / 86400000);
}

// =========================================================================
// 1) بوابة الدخول
// =========================================================================

async function initAuthGate() {
    const gate = document.getElementById('auth-gate');
    if (!supabaseClient) {
        showGatePanel('gate-panel-error');
        if (gate) gate.classList.add('active');
        return false;
    }

    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) {
        showGatePanel('gate-panel-login');
        gate?.classList.add('active');
        return false;
    }

    const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('id, email, role, full_name, department')
        .eq('id', session.user.id)
        .maybeSingle();

    if (error || !profile) {
        console.error('Profile load error', error);
        currentUser = { id: session.user.id, email: session.user.email, role: 'pending' };
    } else {
        currentUser = profile;
    }

    if (!isStaffRole()) {
        document.getElementById('gate_pending_email').textContent = currentUser.email || '';
        showGatePanel('gate-panel-pending');
        gate?.classList.add('active');
        return false;
    }

    // كلمة مرور مؤقتة: يُلزم الموظف بتعيين كلمة مرور جديدة قبل استخدام المنصة
    if (session.user.user_metadata?.must_change_password) {
        showGatePanel('gate-panel-none');
        gate?.classList.add('active');
        const modal = document.getElementById('update-password-modal');
        if (modal) {
            modal.classList.add('active', 'forced');
            const intro = modal.querySelector('.modal-body p');
            if (intro) intro.textContent = 'هذا أول دخول لك إلى المنصة. لحماية حسابك، اختر كلمة مرور جديدة (8 خانات على الأقل تجمع بين حروف إنجليزية وأرقام).';
            const note = document.getElementById('update_password_msg');
            if (note) {
                note.innerHTML = `مرحبًا ${escapeHTML(currentUser.full_name || '')}، حسابك يعمل بكلمة مرور مؤقتة. عيّن كلمة مرور خاصة بك للمتابعة.`;
                note.style.display = 'block'; note.style.backgroundColor = '#e0f2fe'; note.style.color = '#0369a1';
            }
        }
        return false;
    }

    gate?.classList.remove('active');
    applyRoleToUI();
    if (pendingInviteSetup) {
        document.getElementById('update-password-modal')?.classList.add('active');
        showToast('مرحبًا بك في المنصة، عيّن كلمة المرور الخاصة بك للمتابعة', 'info');
    }
    return true;
}

function showGatePanel(id) {
    document.querySelectorAll('.gate-panel').forEach(p => p.style.display = p.id === id ? 'block' : 'none');
    document.querySelectorAll('.gate-tab').forEach(t => t.classList.toggle('active', t.dataset.panel === id));
    const tabs = document.querySelector('.gate-tabs');
    if (tabs) tabs.style.display = (id === 'gate-panel-login' || id === 'gate-panel-signup') ? 'flex' : 'none';
}

function gateError(id, msg) {
    const box = document.getElementById(id);
    if (!box) return;
    box.textContent = msg || '';
    box.style.display = msg ? 'block' : 'none';
}

async function handleGateLogin(e) {
    e.preventDefault();
    gateError('gate_login_error', '');
    const email = document.getElementById('gate_login_email').value.trim();
    const password = document.getElementById('gate_login_password').value;
    const btn = e.submitter; if (btn) btn.disabled = true;
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (btn) btn.disabled = false;
    if (error) {
        gateError('gate_login_error', error.message === 'Invalid login credentials'
            ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة'
            : (error.message === 'Email not confirmed' ? 'لم يُؤكَّد البريد بعد؛ افتح رسالة التأكيد في بريدك' : 'تعذر الدخول: ' + error.message));
        return;
    }
    window.location.reload();
}

async function handleGateSignup(e) {
    e.preventDefault();
    gateError('gate_signup_error', '');
    const fullName = document.getElementById('gate_signup_name').value.trim();
    const email = document.getElementById('gate_signup_email').value.trim().toLowerCase();
    const password = document.getElementById('gate_signup_password').value;
    const confirmPwd = document.getElementById('gate_signup_password2').value;

    if (fullName.split(/\s+/).length < 2) return gateError('gate_signup_error', 'يرجى كتابة الاسم الثنائي على الأقل (يُستخدم لإسناد المهام المعرفية إليك)');
    if (password.length < 8) return gateError('gate_signup_error', 'كلمة المرور يجب ألا تقل عن 8 أحرف');
    if (password !== confirmPwd) return gateError('gate_signup_error', 'كلمتا المرور غير متطابقتين');

    const btn = e.submitter; if (btn) btn.disabled = true;
    const { data, error } = await supabaseClient.auth.signUp({
        email, password,
        options: { data: { full_name: fullName }, emailRedirectTo: window.location.origin }
    });
    if (btn) btn.disabled = false;
    if (error) return gateError('gate_signup_error', 'تعذر إنشاء الحساب: ' + error.message);

    const outsideDomain = !email.endsWith('@' + ALLOWED_DOMAIN_HINT);
    if (data.session) {
        window.location.reload();
        return;
    }
    document.getElementById('gate_signup_done_note').textContent = outsideDomain
        ? 'تم إنشاء الحساب. البريد ليس من نطاق المؤسسة، لذا سيبقى بانتظار اعتماد مدير المنصة بعد تأكيد بريدك.'
        : 'تم إنشاء الحساب. افتح رسالة التأكيد المرسلة إلى بريدك، ثم سجّل الدخول.';
    showGatePanel('gate-panel-signup-done');
}

async function handleGlobalLogout() {
    await supabaseClient?.auth.signOut();
    window.location.reload();
}

// =========================================================================
// 2) الأدوار والواجهة
// =========================================================================

function applyRoleToUI() {
    const badge = document.getElementById('supabase-status-badge');
    if (badge) {
        badge.removeAttribute('style');
        badge.className = 'user-badge user-identity';
        badge.innerHTML = `<span>👤</span> ${escapeHTML(currentUser.full_name || currentUser.email)}
            <small class="role-chip role-${escapeHTML(currentUser.role)}">${escapeHTML(ROLE_LABELS[currentUser.role] || currentUser.role)}</small>
            <button type="button" id="btn_global_logout" class="btn-link-logout" title="تسجيل الخروج">خروج</button>`;
        document.getElementById('btn_global_logout')?.addEventListener('click', handleGlobalLogout);
    }

    document.querySelectorAll('[data-requires="reviewer"]').forEach(el => el.style.display = isReviewerRole() ? '' : 'none');
    document.querySelectorAll('[data-requires="admin"]').forEach(el => el.style.display = isAdminRole() ? '' : 'none');

    // تعبئة اسم الموظف تلقائيًا في حقول المسؤول عند فراغها
    if (currentUser.full_name) {
        ['f3_assessor'].forEach(id => {
            const el = document.getElementById(id);
            if (el && !el.value) el.value = currentUser.full_name;
        });
    }
}

// =========================================================================
// 3) المهام المعرفية
// =========================================================================

async function loadMyTasks() {
    const { data, error } = await supabaseClient
        .from('knowledge_tasks')
        .select('*')
        .eq('assignee_id', currentUser.id)
        .eq('status', 'open')
        .order('due_date', { ascending: true });
    if (error) { console.error(error); return []; }
    return data || [];
}

function taskCardHTML(t, opts = {}) {
    const left = daysUntil(t.due_date);
    const dueText = left < 0 ? `متأخرة ${Math.abs(left)} يومًا` : (left === 0 ? 'تستحق اليوم' : `متبقٍ ${left} يومًا`);
    const level = t.escalation_level >= 2 ? 'esc-2' : (t.escalation_level === 1 ? 'esc-1' : '');
    return `
    <div class="task-card ${level} ${t.priority === 'high' ? 'task-high' : ''}">
        <div class="task-card-head">
            <span class="task-type-chip">${escapeHTML(TASK_TYPE_LABELS[t.task_type] || t.task_type)}</span>
            ${t.priority === 'high' ? '<span class="task-priority">أولوية عالية</span>' : ''}
            <span class="task-due ${left < 0 ? 'overdue' : ''}">${escapeHTML(dueText)} · ${escapeHTML(formatDateAr(t.due_date))}</span>
        </div>
        <h4 class="task-title">${escapeHTML(t.title)}</h4>
        <p class="task-details">${escapeHTML(t.details || '')}</p>
        <div class="task-meta">
            ${t.department ? `<span>🏢 ${escapeHTML(t.department)}</span>` : ''}
            ${t.assignee_name ? `<span>👤 ${escapeHTML(t.assignee_name)}</span>` : ''}
            ${t.source_id ? `<span>🔗 ${escapeHTML(t.source_id)}</span>` : ''}
        </div>
        <div class="task-actions">
            ${opts.canStart !== false ? `<button class="btn btn-primary btn-sm btn-start-task" data-task="${t.id}">ابدأ التنفيذ ←</button>` : ''}
            ${t.source_id ? `<button class="btn btn-secondary btn-sm btn-task-source" data-id="${escapeHTML(t.source_id)}">عرض السجل المصدر</button>` : ''}
        </div>
    </div>`;
}

let tasksCache = new Map();

async function renderTasksPage() {
    if (!isStaffRole()) return;
    const myBox = document.getElementById('my_tasks_list');
    const myTasks = await loadMyTasks();
    myTasks.forEach(t => tasksCache.set(String(t.id), t));
    updateTasksBadge(myTasks);

    let queued = 0;
    try { const { data } = await supabaseClient.rpc('my_queued_task_count'); queued = Number(data || 0); } catch (e) { /* اختياري */ }
    const queuedNote = queued > 0
        ? `<div class="queued-note">📅 لديك ${queued} مهمة معرفية مجدولة لاحقًا؛ تظهر الواحدة منها كلما أنجزت مهمة مفتوحة (بحد أقصى مهمتين في الوقت نفسه).</div>` : '';

    if (myBox) {
        myBox.innerHTML = (myTasks.length
            ? myTasks.map(t => taskCardHTML(t)).join('')
            : `<div class="empty-state">لا توجد مهام معرفية مفتوحة لك حاليًا. ${currentUser.full_name ? '' : 'أضف اسمك الكامل في حسابك ليُسند إليك ما يخصك.'}</div>`) + queuedNote;
    }

    if (isReviewerRole()) {
        await Promise.all([renderAllTasksTable(), renderCompliance(), loadStaffDirectory()]);
    }
}

function updateTasksBadge(myTasks) {
    const badge = document.getElementById('nav_tasks_badge');
    if (!badge) return;
    const n = myTasks.length;
    badge.textContent = n;
    badge.style.display = n ? 'inline-flex' : 'none';
    badge.classList.toggle('badge-danger', myTasks.some(t => t.escalation_level >= 1));
}

async function loadStaffDirectory() {
    if (staffDirectory.length) return staffDirectory;
    const { data } = await supabaseClient.from('profiles').select('id, email, full_name, role').in('role', ['employee', 'reviewer', 'admin']).order('full_name');
    staffDirectory = data || [];
    const sel = document.getElementById('transfer_user');
    if (sel) {
        sel.innerHTML = '<option value="">— مطابقة تلقائية بالاسم —</option>' +
            staffDirectory.map(u => `<option value="${u.id}">${escapeHTML(u.full_name || u.email)}</option>`).join('');
    }
    return staffDirectory;
}

async function renderAllTasksTable() {
    const tbody = document.getElementById('all_tasks_body');
    if (!tbody) return;
    const status = document.getElementById('tasks_filter_status')?.value || 'open';
    const type = document.getElementById('tasks_filter_type')?.value || 'all';
    const assign = document.getElementById('tasks_filter_assign')?.value || 'all';

    let q = supabaseClient.from('knowledge_tasks').select('*').order('escalation_level', { ascending: false }).order('due_date').limit(500);
    if (status !== 'all') q = q.eq('status', status);
    if (type !== 'all') q = q.eq('task_type', type);
    if (assign === 'unassigned') q = q.is('assignee_id', null);
    if (assign === 'assigned') q = q.not('assignee_id', 'is', null);
    const { data, error } = await q;
    if (error) { tbody.innerHTML = `<tr><td colspan="7">تعذر التحميل: ${escapeHTML(error.message)}</td></tr>`; return; }

    await loadStaffDirectory();
    (data || []).forEach(t => tasksCache.set(String(t.id), t));
    document.getElementById('all_tasks_count').textContent = (data || []).length;

    tbody.innerHTML = (data || []).map(t => {
        const left = daysUntil(t.due_date);
        const options = '<option value="">— غير مسندة —</option>' + staffDirectory.map(u =>
            `<option value="${u.id}" ${u.id === t.assignee_id ? 'selected' : ''}>${escapeHTML(u.full_name || u.email)}</option>`).join('');
        return `<tr class="${t.escalation_level >= 2 ? 'row-esc-2' : (t.escalation_level === 1 ? 'row-esc-1' : '')}">
            <td><span class="task-type-chip">${escapeHTML(TASK_TYPE_LABELS[t.task_type])}</span></td>
            <td><strong>${escapeHTML(t.title)}</strong>${t.source_id ? `<br><small class="muted">${escapeHTML(t.source_id)}</small>` : ''}</td>
            <td>${escapeHTML(t.department || '—')}</td>
            <td><small class="muted">المسجّل: ${escapeHTML(t.assignee_name || '—')}</small><br>
                ${['open','queued'].includes(t.status) ? `<select class="task-assign-select" data-task="${t.id}">${options}</select>` : ''}</td>
            <td class="${left < 0 && t.status === 'open' ? 'text-danger' : ''}">${t.status === 'queued' ? '<small class="muted">تُحدد عند الإطلاق</small>' : escapeHTML(formatDateAr(t.due_date))}</td>
            <td>${t.status === 'queued' ? '📅 مجدولة' : t.status === 'open' ? (t.escalation_level >= 2 ? '🔴 مصعّدة' : t.escalation_level === 1 ? '🟠 متأخرة' : '🟢 ضمن المهلة')
                 : t.status === 'done' ? '✅ منجزة' : `⚪ معفاة${t.dismissed_reason ? ': ' + escapeHTML(t.dismissed_reason) : ''}`}</td>
            <td>${['open','queued'].includes(t.status) ? `<button class="btn btn-secondary btn-sm btn-dismiss-task" data-task="${t.id}">إعفاء</button>` : ''}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="7" class="empty-state">لا توجد مهام مطابقة</td></tr>';
}

async function renderCompliance() {
    const tbody = document.getElementById('compliance_body');
    if (!tbody) return;
    const { data, error } = await supabaseClient.rpc('knowledge_compliance');
    if (error) { tbody.innerHTML = `<tr><td colspan="6">${escapeHTML(error.message)}</td></tr>`; return; }
    let totals = { open: 0, overdue: 0, escalated: 0, done: 0 };
    tbody.innerHTML = (data || []).map(r => {
        totals.open += Number(r.open_tasks); totals.overdue += Number(r.overdue);
        totals.escalated += Number(r.escalated); totals.done += Number(r.done_30d);
        const rate = (Number(r.open_tasks) + Number(r.done_30d)) ? Math.round(Number(r.done_30d) * 100 / (Number(r.open_tasks) + Number(r.done_30d))) : 0;
        return `<tr><td>${escapeHTML(r.department)}</td><td>${r.open_tasks}</td><td class="${r.overdue > 0 ? 'text-warning' : ''}">${r.overdue}</td>
                <td class="${r.escalated > 0 ? 'text-danger' : ''}">${r.escalated}</td><td>${r.queued ?? 0}</td><td>${r.done_30d}</td><td>${r.unassigned}</td>
                <td><div class="mini-bar"><span style="width:${rate}%"></span></div><small>${rate}%</small></td></tr>`;
    }).join('') || '<tr><td colspan="8" class="empty-state">لا توجد مهام بعد</td></tr>';
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('kpi_tasks_open', totals.open); set('kpi_tasks_overdue', totals.overdue);
    set('kpi_tasks_escalated', totals.escalated); set('kpi_tasks_done', totals.done);
}

// بدء تنفيذ مهمة: فتح النموذج المناسب وتعبئة ما يمكن تعبئته
function startTask(taskId) {
    const t = tasksCache.get(String(taskId));
    if (!t) return;
    activeTaskContext = t;

    const formsNav = document.querySelector('[data-target="forms-page"]');
    formsNav?.click();
    const formBtn = document.querySelector(`[data-form="${t.target_form || 'form2'}"]`);
    formBtn?.click();

    const subject = t.title.replace(/^[^:]+:\s*/, '');
    const fill = (id, v) => { const el = document.getElementById(id); if (el && v && !el.value) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } };
    if (t.target_form === 'form2') {
        fill('f2_title', subject);
        fill('f2_dept', t.department);
        fill('f2_expert_name', t.assignee_name || currentUser.full_name);
    } else if (t.target_form === 'form4') {
        fill('f4_name', subject);
        fill('f4_leader', t.assignee_name || currentUser.full_name);
        fill('f4_owner', t.assignee_name || currentUser.full_name);
    } else if (t.target_form === 'form1') {
        fill('f1_dept', t.department);
        fill('f1_expert_name', t.assignee_name);
    }
    renderTaskBanner();
}

function renderTaskBanner() {
    const banner = document.getElementById('active_task_banner');
    if (!banner) return;
    if (!activeTaskContext) { banner.style.display = 'none'; return; }
    banner.style.display = 'flex';
    banner.querySelector('.banner-text').textContent = `تنفّذ الآن مهمة: ${activeTaskContext.title} — ستُغلق المهمة تلقائيًا عند إرسال النموذج.`;
}

function clearTaskContext() {
    activeTaskContext = null;
    renderTaskBanner();
}

async function handleTransferSubmit(e) {
    e.preventDefault();
    const name = document.getElementById('transfer_name').value.trim();
    const dept = document.getElementById('transfer_dept').value.trim();
    const day = document.getElementById('transfer_day').value;
    const user = document.getElementById('transfer_user').value || null;
    if (!name || !day) return showToast('يرجى إدخال اسم الموظف وآخر يوم عمل', 'danger');
    const { error } = await supabaseClient.rpc('open_knowledge_transfer', {
        p_employee_name: name, p_department: dept || null, p_last_day: day, p_user: user
    });
    if (error) return showToast('تعذر فتح الحزمة: ' + error.message, 'danger');
    showToast('فُتحت حزمة نقل المعرفة وأُسندت المهمة', 'success');
    e.target.reset();
    await renderTasksPage();
}

// =========================================================================
// 4) طابور المراجعة
// =========================================================================

async function setReviewStatus(id, status) {
    let note = null;
    if (status === 'rejected' || status === 'needs_info') {
        note = prompt(status === 'rejected' ? 'سبب الرفض (يظهر في السجل):' : 'ما المطلوب استكماله؟');
        if (note === null) return;
    }
    const { error } = await supabaseClient.rpc('review_submission', { p_id: id, p_status: status, p_note: note });
    if (error) return showToast('تعذر حفظ القرار: ' + error.message, 'danger');
    showToast(`تم: ${REVIEW_LABELS[status]}`, 'success');
    await renderAdminSubmissions();
}

async function bulkApproveVisible() {
    const ids = [...document.querySelectorAll('.row-select:checked')].map(c => c.dataset.id);
    if (!ids.length) return showToast('حدّد السجلات أولًا', 'warning');
    if (!confirm(`اعتماد ${ids.length} سجلًا دفعة واحدة؟`)) return;
    let ok = 0;
    for (const id of ids) {
        const { error } = await supabaseClient.rpc('review_submission', { p_id: id, p_status: 'approved', p_note: 'اعتماد جماعي' });
        if (!error) ok++;
    }
    await supabaseClient.rpc('refresh_portal_index');
    if (typeof portalState !== 'undefined') portalState.facetsLoaded = false;
    showToast(`اعتُمد ${ok} من ${ids.length}، وحُدّثت بوابة المعرفة`, 'success');
    await renderAdminSubmissions();
}

// =========================================================================
// 5) إدارة المستخدمين (للمدير)
// =========================================================================

async function renderUsersTable() {
    if (!isAdminRole()) return;
    const tbody = document.getElementById('users_body');
    if (!tbody) return;
    const { data, error } = await supabaseClient.rpc('admin_list_users');
    if (error) { tbody.innerHTML = `<tr><td colspan="5">${escapeHTML(error.message)}</td></tr>`; return; }
    tbody.innerHTML = (data || []).map(u => `
        <tr class="${u.role === 'pending' ? 'row-esc-1' : ''}">
            <td>${escapeHTML(u.full_name || '—')}</td>
            <td dir="ltr" style="text-align:right">${escapeHTML(u.email || '')}</td>
            <td><select class="user-role-select" data-user="${u.id}" ${u.id === currentUser.id ? 'disabled' : ''}>
                ${Object.entries(ROLE_LABELS).map(([k, v]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${v}</option>`).join('')}
            </select></td>
            <td>${escapeHTML(formatDateAr(u.created_at))}</td>
            <td>${escapeHTML(u.last_sign_in_at ? formatDateAr(u.last_sign_in_at) : 'لم يدخل بعد')}</td>
        </tr>`).join('');
}

// دعوة الموظفين
function parseInviteList(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    return lines.map(line => {
        const parts = line.split(/\t|،|,/).map(x => x.trim()).filter(Boolean);
        const email = (parts.find(x => /@/.test(x)) || '').toLowerCase();
        const rest = parts.filter(x => !/@/.test(x));
        const roleIdx = rest.findIndex(x => /^(مراجع|موظف|reviewer|employee)$/i.test(x));
        const roleRaw = roleIdx >= 0 ? rest.splice(roleIdx, 1)[0] : '';
        const [full_name = '', ...deptParts] = rest;
        return {
            full_name, email, department: deptParts.join(' - '),
            role: /مراجع|reviewer/i.test(roleRaw) ? 'reviewer' : 'employee'
        };
    }).filter(p => !/^(الاسم|name)/i.test(p.full_name) && p.email);
}

async function handleInvite() {
    const people = parseInviteList(document.getElementById('invite_list').value);
    if (!people.length) return showToast('الصق قائمة الموظفين أولًا', 'warning');
    const bad = people.filter(p => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) || p.full_name.length < 3);
    if (bad.length) return showToast(`${bad.length} سطر بصيغة غير صحيحة؛ راجع الاسم والبريد`, 'danger');
    if (!confirm(`إرسال ${people.length} دعوة؟`)) return;

    const btn = document.getElementById('btn_invite'); btn.disabled = true;
    const { data, error } = await supabaseClient.functions.invoke('admin-invite-users', { body: { people } });
    btn.disabled = false;
    const box = document.getElementById('invite_results');
    if (error) { box.innerHTML = `<div class="gate-error" style="display:block">تعذر الإرسال: ${escapeHTML(error.message)}</div>`; return; }
    const label = { invited: '✅ أُرسلت الدعوة', exists: 'ℹ️ الحساب موجود (حُدّث الاسم والإدارة)', error: '❌ خطأ' };
    box.innerHTML = `<table class="admin-table" style="margin-top:12px"><tbody>${data.results.map(r =>
        `<tr><td dir="ltr" style="text-align:right">${escapeHTML(r.email)}</td><td>${label[r.status] || r.status}${r.error ? ': ' + escapeHTML(r.error) : ''}</td></tr>`).join('')}</tbody></table>`;
    staffDirectory = [];
    await renderUsersTable();
}

// إنشاء الحسابات بكلمات مرور مؤقتة (بلا بريد): تُولَّد الكلمات في متصفح المدير ولا تُحفظ في أي مكان
function generateTempPassword() {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
    const digits = '23456789';
    const all = letters + digits;
    const rnd = new Uint32Array(12);
    crypto.getRandomValues(rnd);
    let pwd = letters[rnd[0] % letters.length] + digits[rnd[1] % digits.length];
    for (let i = 2; i < 12; i++) pwd += all[rnd[i] % all.length];
    return pwd.split('').sort(() => (crypto.getRandomValues(new Uint8Array(1))[0] & 1) - 0.5).join('');
}

function downloadCredentials(rows) {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let csv = '\uFEFF' + ['الاسم', 'البريد (اسم المستخدم)', 'كلمة المرور المؤقتة', 'الإدارة', 'رابط المنصة'].map(esc).join(',') + '\n';
    rows.forEach(r => { csv += [r.full_name, r.email, r.password, r.department, window.location.origin].map(esc).join(',') + '\n'; });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `حسابات_منصة_نجم_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function handleCreateWithPasswords() {
    const people = parseInviteList(document.getElementById('invite_list').value);
    if (!people.length) return showToast('الصق قائمة الموظفين أولًا', 'warning');
    const bad = people.filter(p => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) || p.full_name.length < 3);
    if (bad.length) return showToast(`${bad.length} سطر بصيغة غير صحيحة؛ راجع الاسم والبريد`, 'danger');
    if (!confirm(`إنشاء ${people.length} حسابًا بكلمات مرور مؤقتة؟\nسيُنزَّل ملف بكلمات المرور مرة واحدة فقط؛ احفظه بأمان ووزّعه على كل موظف بشكل فردي ثم احذفه.`)) return;

    people.forEach(p => p.password = generateTempPassword());
    const btn = document.getElementById('btn_create_accounts'); btn.disabled = true;
    const { data, error } = await supabaseClient.functions.invoke('admin-invite-users', { body: { mode: 'create', people } });
    btn.disabled = false;
    const box = document.getElementById('invite_results');
    if (error) { box.innerHTML = `<div class="gate-error" style="display:block">تعذر الإنشاء: ${escapeHTML(error.message)}</div>`; return; }

    const created = new Set(data.results.filter(r => r.status === 'created').map(r => r.email));
    const creds = people.filter(p => created.has(p.email));
    if (creds.length) downloadCredentials(creds);
    people.forEach(p => delete p.password);

    const label = { created: '✅ أُنشئ الحساب', exists: 'ℹ️ موجود مسبقًا (حُدّث الاسم والإدارة، وكلمة مروره لم تتغير)', error: '❌ خطأ' };
    box.innerHTML = `<p class="muted" style="margin-top:12px">أُنشئ ${creds.length} حسابًا ونُزّل ملف كلمات المرور. عند أول دخول يُلزم كل موظف بتعيين كلمة مرور خاصة به.</p>
        <table class="admin-table"><tbody>${data.results.map(r =>
        `<tr><td dir="ltr" style="text-align:right">${escapeHTML(r.email)}</td><td>${label[r.status] || r.status}${r.error ? ': ' + escapeHTML(r.error) : ''}</td></tr>`).join('')}</tbody></table>`;
    staffDirectory = [];
    await renderUsersTable();
}

// =========================================================================
// ربط الأحداث
// =========================================================================

function setupPlatformListeners() {
    document.getElementById('gate_login_form')?.addEventListener('submit', handleGateLogin);
    document.getElementById('gate_signup_form')?.addEventListener('submit', handleGateSignup);
    document.querySelectorAll('.gate-tab').forEach(t => t.addEventListener('click', () => showGatePanel(t.dataset.panel)));
    document.querySelectorAll('.btn-gate-logout').forEach(b => b.addEventListener('click', handleGlobalLogout));
    document.getElementById('btn_gate_back_login')?.addEventListener('click', () => showGatePanel('gate-panel-login'));
    document.getElementById('btn_gate_forgot')?.addEventListener('click', () => {
        const email = document.getElementById('gate_login_email')?.value;
        const adminEmail = document.getElementById('admin_login_email');
        if (adminEmail && email) adminEmail.value = email;
        openForgotPasswordModal();
    });

    document.getElementById('my_tasks_list')?.addEventListener('click', onTaskListClick);
    document.getElementById('all_tasks_body')?.addEventListener('click', onTaskListClick);
    document.getElementById('all_tasks_body')?.addEventListener('change', async (e) => {
        const sel = e.target.closest('.task-assign-select');
        if (!sel) return;
        const { error } = await supabaseClient.rpc('assign_knowledge_task', { p_task: Number(sel.dataset.task), p_user: sel.value || null });
        showToast(error ? 'تعذر الإسناد: ' + error.message : 'تم إسناد المهمة', error ? 'danger' : 'success');
    });
    ['tasks_filter_status', 'tasks_filter_type', 'tasks_filter_assign'].forEach(id =>
        document.getElementById(id)?.addEventListener('change', renderAllTasksTable));

    document.getElementById('btn_run_generator')?.addEventListener('click', async () => {
        const { data, error } = await supabaseClient.rpc('run_knowledge_task_generator');
        if (error) return showToast('تعذر التشغيل: ' + error.message, 'danger');
        showToast(`مهام جديدة: ${data.created} · أُطلقت: ${data.released ?? 0} · أُغلقت: ${data.closed}`, 'success');
        await renderTasksPage();
    });
    document.getElementById('transfer_form')?.addEventListener('submit', handleTransferSubmit);
    document.getElementById('btn_cancel_task')?.addEventListener('click', clearTaskContext);

    document.getElementById('users_body')?.addEventListener('change', async (e) => {
        const sel = e.target.closest('.user-role-select');
        if (!sel) return;
        const { error } = await supabaseClient.rpc('admin_set_user_role', { p_user: sel.dataset.user, p_role: sel.value });
        showToast(error ? 'تعذر التعديل: ' + error.message : 'تم تحديث الدور', error ? 'danger' : 'success');
        staffDirectory = [];
        await renderUsersTable();
    });

    document.getElementById('btn_bulk_approve')?.addEventListener('click', bulkApproveVisible);
    document.getElementById('btn_invite')?.addEventListener('click', handleInvite);
    document.getElementById('btn_create_accounts')?.addEventListener('click', handleCreateWithPasswords);
    document.getElementById('invite_list')?.addEventListener('input', (e) => {
        const n = parseInviteList(e.target.value).length;
        document.getElementById('invite_preview').textContent = n ? `${n} موظف في القائمة` : '';
    });
    document.getElementById('select_all_rows')?.addEventListener('change', (e) =>
        document.querySelectorAll('.row-select').forEach(c => c.checked = e.target.checked));
    ['admin_filter_review', 'admin_filter_source', 'admin_filter_category'].forEach(id =>
        document.getElementById(id)?.addEventListener('change', () => renderAdminSubmissions()));
    document.getElementById('admin_filter_form')?.addEventListener('change', () => {
        const catBox = document.getElementById('category_filter_box');
        if (catBox) catBox.style.display = document.getElementById('admin_filter_form').value === 'form5' ? '' : 'none';
    });
}

async function onTaskListClick(e) {
    const start = e.target.closest('.btn-start-task');
    if (start) return startTask(start.dataset.task);
    const src = e.target.closest('.btn-task-source');
    if (src) {
        const { data } = await supabaseClient.from('submissions').select('form_type').eq('id', src.dataset.id).maybeSingle();
        if (data) return viewSubmissionDetails(src.dataset.id, data.form_type);
        return showToast('السجل المصدر غير متاح لك', 'warning');
    }
    const dismiss = e.target.closest('.btn-dismiss-task');
    if (dismiss) {
        const reason = prompt('سبب الإعفاء من المهمة (إلزامي):');
        if (!reason) return;
        const { error } = await supabaseClient.rpc('dismiss_knowledge_task', { p_task: Number(dismiss.dataset.task), p_reason: reason });
        showToast(error ? error.message : 'تم الإعفاء', error ? 'danger' : 'success');
        await renderTasksPage();
    }
}
