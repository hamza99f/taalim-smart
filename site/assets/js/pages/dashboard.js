/* Institution dashboard — authenticated, org-scoped CRUD with real Supabase data */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var state = { org: null, orgId: null, role: null, courses: [], leads: [], courseHasDescription: false, editingCourseId: null };
  var loading = T.$('dashLoading');
  var content = T.$('dashContent');
  var setupCard = T.$('setupCard');
  var authMsg = T.$('authMsg');

  function statusOptions(selected) {
    return T.statuses.map(function (s) {
      return '<option value="' + s.value + '"' + (selected === s.value ? ' selected' : '') + '>' + T.esc(T.t(s.key)) + '</option>';
    }).join('');
  }

  function populateStatusFilter() {
    var filter = T.$('leadStatusFilter');
    if (!filter) return;
    var current = filter.value;
    filter.innerHTML = '<option value="">' + T.esc(T.t('dash.statusAll')) + '</option>' + statusOptions('');
    filter.value = current;
  }

  function courseName(id) {
    var found = state.courses.find(function (c) { return c.id === id; });
    return found ? found.name : '—';
  }

  /* Mirrors the server rule (migration: taalim_is_org_admin) so read-only members
     never even see mutating controls; RLS remains the authoritative enforcement. */
  function canManage() {
    return ['owner', 'admin'].indexOf(String(state.role || '').toLowerCase()) !== -1;
  }

  function renderCourses() {
    var box = T.$('courseList');
    if (!box) return;
    if (!state.courses.length) {
      box.innerHTML = '<p class="muted">' + T.esc(T.t('dash.noCourses')) + '</p>';
      return;
    }
    box.innerHTML = '<div style="display:grid;gap:9px">' + state.courses.map(function (c) {
      return '<div class="course-item"><div><strong>' + T.esc(c.name) + '</strong>' +
        (c.description ? '<div class="muted small">' + T.esc(c.description) + '</div>' : '') +
        '<div class="muted small">' + (c.price != null ? T.esc(c.price) + ' ' + T.esc(c.currency || 'MAD') : '—') + '</div></div>' +
        (canManage() ?
        '<div class="btn-row">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-edit-course="' + T.esc(c.id) + '">' + T.esc(T.t('common.edit')) + '</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-delete-course="' + T.esc(c.id) + '">' + T.esc(T.t('dash.delete')) + '</button></div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function preferredLabel(value) {
    var keys = { morning: 'public.morning', afternoon: 'public.afternoon', evening: 'public.evening', any_time: 'public.anyTime' };
    return keys[value] ? T.t(keys[value]) : value;
  }

  function syncCourseFormMode() {
    var btn = T.$('addCourseBtn');
    var cancel = T.$('cancelCourseEditBtn');
    if (btn) btn.textContent = T.t(state.editingCourseId ? 'dash.editCourse' : 'dash.saveCourse');
    if (cancel) cancel.classList.toggle('hidden', !state.editingCourseId);
  }

  function resetCourseEdit() {
    state.editingCourseId = null;
    var form = T.$('courseForm');
    if (form) form.reset();
    syncCourseFormMode();
    // setBusy() restores the label captured when the submit started (edit mode);
    // drop that snapshot so it cannot resurrect the stale edit label afterwards.
    var btn = T.$('addCourseBtn');
    if (btn) delete btn.dataset.originalLabel;
  }

  function startEditCourse(id) {
    var course = state.courses.find(function (c) { return String(c.id) === String(id); });
    if (!course) return;
    state.editingCourseId = course.id;
    T.$('courseName').value = course.name || '';
    T.$('coursePrice').value = course.price != null ? course.price : '';
    T.$('courseDesc').value = course.description || '';
    syncCourseFormMode();
    T.clearMsg('courseMsg');
    if (T.$('courseName')) T.$('courseName').focus();
  }

  function filteredLeads() {
    var q = (T.$('leadSearch').value || '').trim().toLocaleLowerCase();
    var status = T.$('leadStatusFilter').value || '';
    return state.leads.filter(function (x) {
      if (status && x.status !== status) return false;
      if (!q) return true;
      return String(x.full_name || '').toLocaleLowerCase().includes(q) ||
        String(x.phone || '').toLocaleLowerCase().includes(q) ||
        String(courseName(x.course_id) || '').toLocaleLowerCase().includes(q);
    });
  }

  function renderLeads() {
    var rows = T.$('leadRows');
    if (!rows) return;
    var filtered = filteredLeads();
    T.$('leadCountLabel').textContent = T.t('dash.countLabel', { shown: filtered.length, total: state.leads.length });
    T.$('leadEmpty').classList.toggle('hidden', filtered.length > 0);
    rows.innerHTML = filtered.map(function (x) {
      var contactPrefs = [x.preferred_time ? preferredLabel(x.preferred_time) : '', x.preferred_language || ''].filter(Boolean).join(' · ');
      return '<tr>' +
        '<td>' + T.esc(x.full_name) + (x.message ? '<div class="muted small">' + T.esc(x.message) + '</div>' : '') + '</td>' +
        '<td dir="ltr">' + T.esc(x.phone) + (contactPrefs ? '<div class="muted small">' + T.esc(contactPrefs) + '</div>' : '') + '</td>' +
        '<td>' + T.esc(x.email || '—') + '</td>' +
        '<td>' + T.esc(courseName(x.course_id)) + '</td>' +
        '<td>' + T.esc(x.current_level || '—') + '</td>' +
        '<td><select data-status="' + T.esc(x.id) + '" aria-label="' + T.esc(T.t('dash.status')) + '"' + (canManage() ? '' : ' disabled') + '>' + statusOptions(x.status) + '</select></td>' +
        '<td>' + T.esc(T.formatDate(x.created_at)) + '</td>' +
        '<td>' + (canManage() ? '<button type="button" class="btn btn-danger btn-sm" data-delete-lead="' + T.esc(x.id) + '">' + T.esc(T.t('dash.delete')) + '</button>' : '') + '</td>' +
        '</tr>';
    }).join('');
  }

  function renderActivity() {
    var box = T.$('activityList');
    if (!box) return;
    if (!state.leads.length) {
      box.innerHTML = '<p class="muted">' + T.esc(T.t('dash.noNotifications')) + '</p>';
      return;
    }
    box.innerHTML = state.leads.slice(0, 5).map(function (x) {
      var statusLabel = (T.statuses.find(function (s) { return s.value === x.status; }) || { key: 'dash.statusNew' }).key;
      return '<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)">' +
        '<div><b>' + T.esc(x.full_name) + '</b><div class="muted small">' + T.esc(courseName(x.course_id)) + ' · ' + T.esc(T.formatDate(x.created_at)) + '</div></div>' +
        '<span class="status">' + T.esc(T.t(statusLabel)) + '</span></div>';
    }).join('');
  }

  function renderSelectCourse() {
    var select = T.$('leadCourse');
    var current = select.value;
    select.innerHTML = '<option value="">' + T.esc(T.t('dash.leadCourse')) + '</option>' +
      state.courses.map(function (c) { return '<option value="' + T.esc(c.id) + '">' + T.esc(c.name) + '</option>'; }).join('');
    select.value = current;
  }

  function renderAll() {
    T.$('leadTotal').textContent = state.leads.length;
    T.$('leadNew').textContent = state.leads.filter(function (x) { return x.status === 'new'; }).length;
    var enrolledCount = state.leads.filter(function (x) { return x.status === 'enrolled'; }).length;
    T.$('enrolled').textContent = enrolledCount;
    var conv = T.$('conversionRate');
    if (conv) conv.textContent = state.leads.length ? Math.round((enrolledCount / state.leads.length) * 100) + '%' : '—';
    if (state.editingCourseId && !state.courses.some(function (c) { return String(c.id) === String(state.editingCourseId); })) {
      state.editingCourseId = null;
      syncCourseFormMode();
    }
    T.$('courseTotal').textContent = state.courses.length;
    populateStatusFilter();
    renderSelectCourse();
    renderCourses();
    renderLeads();
    renderActivity();
    if (T.$('mgrList')) { renderMgrForm(); renderMgrList(); }
  }

  function switchTab(tab) {
    T.$$('.app-tabs button[data-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    T.$$('.dash-view').forEach(function (section) {
      section.classList.toggle('hidden', section.id !== 'view' + tab.charAt(0).toUpperCase() + tab.slice(1));
    });
  }

  function fillSettings() {
    var o = state.org || {};
    T.$('editName').value = o.name || '';
    T.$('editType').value = o.institution_type || 'language_center';
    T.$('editEmail').value = o.email || '';
    T.$('editPhone').value = o.phone || '';
    T.$('editCity').value = o.city || '';
    T.$('editAddress').value = o.address || '';
    T.$('editDescription').value = o.description || '';
    if (o.logo_url && /^https?:\/\//i.test(o.logo_url)) {
      T.$('editLogoPreview').src = o.logo_url;
      T.$('editLogoPreview').classList.remove('hidden');
    }
    if (!canManage()) {
      ['saveInstitutionBtn', 'addCourseBtn', 'addLeadBtn', 'mgrSubmitBtn'].forEach(function (id) {
        if (T.$(id)) T.$(id).disabled = true;
      });
      T.showMsg('instSettingsMsg', T.t('dash.readOnly'), 'warn');
    }
  }

  async function loadData() {
    var db = T.supabase();
    var [leadsRes, coursesRes] = await Promise.all([
      db.from('leads').select('*').eq('organization_id', state.orgId).order('created_at', { ascending: false }),
      db.from('courses').select('*').eq('organization_id', state.orgId).order('created_at', { ascending: false })
    ]);
    if (leadsRes.error) throw leadsRes.error;
    if (coursesRes.error) throw coursesRes.error;
    state.leads = leadsRes.data || [];
    state.courses = coursesRes.data || [];
    state.courseHasDescription = state.courses.some(function (c) { return 'description' in c; });
    renderAll();
  }

  /* ---------- Academic data manager (students, teachers, lessons, exams, enrollments) ----------
     Field names below are matched to the live public schema (verified from information_schema).
     Reads and writes remain organization-scoped; RLS is authoritative. The fallback retry only
     drops a genuinely missing optional column when an older deployment has schema drift. */
  var MGR_TABLES = ['students', 'teachers', 'lessons', 'exams', 'enrollments'];
  var ENTITIES = {
    students: { labelKey: 'dash.students', nameField: 'full_name', fields: [
      { key: 'full_name', labelKey: 'mgr.fullName', required: true },
      { key: 'phone', labelKey: 'dash.leadPhone' },
      { key: 'email', labelKey: 'auth.email', type: 'email' },
      { key: 'date_of_birth', labelKey: 'mgr.dateOfBirth', type: 'date' },
      { key: 'level', labelKey: 'dash.leadLevel' },
      { key: 'status', labelKey: 'dash.status' },
      { key: 'notes', labelKey: 'mgr.notes' } ] },
    teachers: { labelKey: 'dash.teachers', nameField: 'full_name', fields: [
      { key: 'full_name', labelKey: 'mgr.fullName', required: true },
      { key: 'specialization', labelKey: 'mgr.subject' },
      { key: 'phone', labelKey: 'dash.leadPhone' },
      { key: 'email', labelKey: 'auth.email', type: 'email' },
      { key: 'status', labelKey: 'dash.status' },
      { key: 'bio', labelKey: 'mgr.bio' } ] },
    lessons: { labelKey: 'dash.lessons', nameField: 'title', fields: [
      { key: 'title', labelKey: 'mgr.title', required: true },
      { key: 'course_id', labelKey: 'dash.leadCourse', type: 'select', source: 'courses', required: true },
      { key: 'teacher_id', labelKey: 'mgr.teacher', type: 'select', source: 'teachers' },
      { key: 'starts_at', labelKey: 'mgr.scheduledAt', type: 'datetime-local' },
      { key: 'duration_minutes', labelKey: 'mgr.durationMinutes', type: 'number' },
      { key: 'description', labelKey: 'mgr.description' },
      { key: 'content', labelKey: 'mgr.content' } ] },
    exams: { labelKey: 'dash.exams', nameField: 'title', fields: [
      { key: 'title', labelKey: 'mgr.title', required: true },
      { key: 'course_id', labelKey: 'dash.leadCourse', type: 'select', source: 'courses', required: true },
      { key: 'exam_date', labelKey: 'mgr.examDate', type: 'datetime-local' },
      { key: 'max_score', labelKey: 'mgr.maxScore', type: 'number' },
      { key: 'description', labelKey: 'mgr.description' } ] },
    enrollments: { labelKey: 'dash.enrollments', nameField: null, fields: [
      { key: 'student_id', labelKey: 'mgr.student', type: 'select', source: 'students', required: true },
      { key: 'course_id', labelKey: 'dash.leadCourse', type: 'select', source: 'courses', required: true },
      { key: 'enrolled_at', labelKey: 'mgr.enrolledAt', type: 'date' },
      { key: 'status', labelKey: 'dash.status', type: 'select', options: [
        { value: 'active', labelKey: 'mgr.statusActive' },
        { value: 'completed', labelKey: 'mgr.statusCompleted' },
        { value: 'cancelled', labelKey: 'mgr.statusCancelled' } ] } ] }
  };
  var mgrCache = Object.create(null);
  var mgrEntity = 'students';
  var mgrEditingId = null;

  function mgrName(row) {
    return (row && (row.full_name || row.name || row.title || row.subject)) || '';
  }
  function mgrFind(table, id) {
    if (table === 'courses') return state.courses.find(function (c) { return String(c.id) === String(id); }) || null;
    return (mgrCache[table] || []).find(function (r) { return String(r.id) === String(id); }) || null;
  }
  function mgrDisplay(row, entity) {
    if (entity === 'enrollments') {
      var student = row.student_id ? mgrFind('students', row.student_id) : null;
      var course = row.course_id ? mgrFind('courses', row.course_id) : null;
      var statusKeys = { active: 'mgr.statusActive', completed: 'mgr.statusCompleted', cancelled: 'mgr.statusCancelled' };
      var parts = [student ? mgrName(student) : row.student_id, course ? course.name : row.course_id,
        row.status ? T.t(statusKeys[row.status] || 'mgr.statusActive') : ''].filter(Boolean);
      return parts.length ? parts.join(' · ') : String(row.id || '—');
    }
    var name = mgrName(row);
    if (name) return name;
    return row.id != null ? String(row.id).slice(0, 8) : '—';
  }
  function mgrSubtitle(row, entity) {
    if (entity === 'enrollments') return '';
    var keys = ['specialization', 'phone', 'email', 'level', 'starts_at', 'exam_date', 'enrolled_at', 'duration_minutes', 'max_score'];
    var nameField = ENTITIES[entity] && ENTITIES[entity].nameField;
    return keys.filter(function (k) { return k !== nameField && row[k] != null && row[k] !== ''; })
      .map(function (k) { return /(_at|_date)$/.test(k) ? T.formatDate(row[k]) : String(row[k]); }).join(' · ');
  }

  async function loadMgrEntity(entity) {
    if (mgrCache[entity]) return mgrCache[entity];
    var db = T.supabase();
    var res = await db.from(entity).select('*').eq('organization_id', state.orgId).order('created_at', { ascending: false });
    if (res.error) res = await db.from(entity).select('*').eq('organization_id', state.orgId);
    if (res.error) throw res.error;
    mgrCache[entity] = res.data || [];
    return mgrCache[entity];
  }

  function mgrSourceRows(field) {
    if (!field.source) return [];
    if (field.source === 'courses') return state.courses;
    return mgrCache[field.source] || [];
  }

  function renderMgrForm() {
    var box = T.$('mgrFields');
    if (!box) return;
    var cfg = ENTITIES[mgrEntity];
    var previous = {};
    cfg.fields.forEach(function (f) { var el = T.$('mgr_' + f.key); if (el) previous[f.key] = el.value; });
    box.innerHTML = '';
    cfg.fields.forEach(function (f) {
      var label = document.createElement('label');
      label.setAttribute('for', 'mgr_' + f.key);
      label.textContent = T.t(f.labelKey) + (f.required ? ' *' : '');
      box.appendChild(label);
      var input;
      if (f.type === 'select') {
        input = document.createElement('select');
        var empty = document.createElement('option');
        empty.value = '';
        empty.textContent = '—';
        input.appendChild(empty);
        var options = f.options || mgrSourceRows(f).map(function (r) {
          return { value: r.id, text: mgrDisplay(r, f.source || mgrEntity) };
        });
        options.forEach(function (o) {
          var opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.text || T.t(o.labelKey || '');
          input.appendChild(opt);
        });
      } else {
        input = document.createElement('input');
        input.type = f.type || 'text';
        if (f.type === 'number') { input.min = '0'; input.step = 'any'; }
      }
      input.id = 'mgr_' + f.key;
      input.name = f.key;
      if (previous[f.key] != null) input.value = previous[f.key];
      box.appendChild(input);
    });
    var submit = T.$('mgrSubmitBtn');
    if (submit) {
      submit.textContent = T.t(mgrEditingId ? 'common.save' : 'dash.dataAdd');
      submit.disabled = !canManage();
    }
    var cancel = T.$('mgrCancelBtn');
    if (cancel) cancel.classList.toggle('hidden', !mgrEditingId);
    var title = T.$('mgrListTitle');
    if (title) title.textContent = T.t(cfg.labelKey);
  }

  function renderMgrList() {
    var box = T.$('mgrList');
    if (!box) return;
    var rows = mgrCache[mgrEntity] || [];
    if (!rows.length) { box.innerHTML = '<p class="muted">' + T.esc(T.t('dash.dataEmpty')) + '</p>'; return; }
    box.innerHTML = '<div style="display:grid;gap:9px">' + rows.map(function (r) {
      var sub = mgrSubtitle(r, mgrEntity);
      return '<div class="course-item"><div><strong>' + T.esc(mgrDisplay(r, mgrEntity)) + '</strong>' +
        (sub ? '<div class="muted small">' + T.esc(sub) + '</div>' : '') +
        (r.created_at ? '<div class="muted small">' + T.esc(T.formatDate(r.created_at)) + '</div>' : '') + '</div>' +
        (canManage() ? '<div class="btn-row">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-edit-mgr="' + T.esc(mgrEntity + ':' + r.id) + '">' + T.esc(T.t('common.edit')) + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-delete-mgr="' + T.esc(mgrEntity + ':' + r.id) + '">' + T.esc(T.t('dash.delete')) + '</button></div>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  function unknownColumnName(error) {
    var msg = String((error && error.message) || '');
    var m = msg.match(/find the '([a-z_][a-z0-9_]*)' column/) ||
      msg.match(/column\s+["']?([a-z_][a-z0-9_]*)["']?\s+(?:of|does)/i) ||
      msg.match(/["']([a-z_][a-z0-9_]*)["']\s+column/i);
    return m ? m[1] : null;
  }

  async function mgrMutate(table, op, payload, id) {
    var attempt = Object.assign({}, payload);
    for (var i = 0; i < 6; i++) {
      var q = T.supabase().from(table);
      var res = op === 'insert' ? await q.insert(attempt)
        : await q.update(attempt).eq('id', id).eq('organization_id', state.orgId);
      if (!res.error) return res;
      var col = unknownColumnName(res.error);
      if (!col || !(col in attempt)) return res;
      delete attempt[col];
    }
    return { error: { message: T.t('dash.loadError') } };
  }

  async function refreshMgr() {
    mgrCache = Object.create(null);
    try { await loadMgrEntity(mgrEntity); } catch (err) { T.toast(T.errText(err), 'err'); }
    renderMgrForm();
    renderMgrList();
  }

  function resetMgrEdit() {
    mgrEditingId = null;
    renderMgrForm();
    var form = T.$('mgrForm');
    if (form) form.reset();
    renderMgrForm();
  }

  function startEditMgr(entity, id) {
    var row = (mgrCache[entity] || []).find(function (r) { return String(r.id) === String(id); });
    if (!row) return;
    mgrEditingId = row.id;
    renderMgrForm();
    ENTITIES[entity].fields.forEach(function (f) {
      var el = T.$('mgr_' + f.key);
      if (el && row[f.key] != null) {
        var value = row[f.key];
        if (f.type === 'datetime-local' && value) {
          var date = new Date(value);
          if (!isNaN(date.getTime())) value = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        } else if (f.type === 'date' && value) {
          // Date inputs need YYYY-MM-DD; a timestamptz column serialises as full ISO, a date as plain.
          value = String(value).slice(0, 10);
        }
        el.value = String(value);
      }
    });
    var submit = T.$('mgrSubmitBtn');
    if (submit) submit.textContent = T.t('common.save');
    var cancel = T.$('mgrCancelBtn');
    if (cancel) cancel.classList.remove('hidden');
    T.clearMsg('mgrMsg');
  }

  var mgrSelect = T.$('mgrEntity');
  if (mgrSelect) mgrSelect.addEventListener('change', async function () {
    mgrEntity = mgrSelect.value;
    mgrEditingId = null;
    T.clearMsg('mgrMsg');
    var cfg = ENTITIES[mgrEntity];
    var loads = [loadMgrEntity(mgrEntity).catch(function (err) { T.toast(T.errText(err), 'err'); })];
    cfg.fields.forEach(function (f) {
      if (f.source && f.source !== 'courses' && !mgrCache[f.source]) loads.push(loadMgrEntity(f.source).catch(function () {}));
    });
    await Promise.all(loads);
    renderMgrForm();
    renderMgrList();
  });

  var mgrFormEl = T.$('mgrForm');
  if (mgrFormEl) mgrFormEl.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg('mgrMsg');
    if (!canManage()) return T.showMsg('mgrMsg', T.t('dash.readOnly'), 'warn');
    var cfg = ENTITIES[mgrEntity];
    var payload = { organization_id: state.orgId };
    for (var i = 0; i < cfg.fields.length; i++) {
      var f = cfg.fields[i];
      var el = T.$('mgr_' + f.key);
      var value = el ? String(el.value || '').trim() : '';
      if (f.required && !value) return T.showMsg('mgrMsg', T.t(f.labelKey) + ' — ' + T.t('inst.validation'), 'err');
      if (value !== '') payload[f.key] = f.type === 'number' ? Number(value) : value;
    }
    var btn = T.$('mgrSubmitBtn');
    T.setBusy(btn, true);
    try {
      var res = mgrEditingId
        ? await mgrMutate(mgrEntity, 'update', payload, mgrEditingId)
        : await mgrMutate(mgrEntity, 'insert', payload, null);
      if (res.error) throw res.error;
      var wasEditing = mgrEditingId;
      mgrEditingId = null;
      T.showMsg('mgrMsg', T.t(wasEditing ? 'dash.dataUpdated' : 'dash.dataSaved'), 'ok');
      await refreshMgr();
      T.$('mgrForm').reset();
      renderMgrForm();
    } catch (err) { T.showMsg('mgrMsg', T.errText(err), 'err'); }
    finally { T.setBusy(btn, false); if (!canManage()) btn.disabled = true; }
  });

  var mgrCancel = T.$('mgrCancelBtn');
  if (mgrCancel) mgrCancel.addEventListener('click', function () { resetMgrEdit(); T.clearMsg('mgrMsg'); });

  var mgrListEl = T.$('mgrList');
  if (mgrListEl) mgrListEl.addEventListener('click', async function (e) {
    var editBtn = e.target.closest('[data-edit-mgr]');
    if (editBtn) {
      if (!canManage()) return T.toast(T.t('dash.readOnly'), 'warn');
      var parts = editBtn.getAttribute('data-edit-mgr').split(':');
      mgrEntity = parts[0];
      if (mgrSelect) mgrSelect.value = mgrEntity;
      startEditMgr(parts[0], parts.slice(1).join(':'));
      return;
    }
    var delBtn = e.target.closest('[data-delete-mgr]');
    if (!delBtn) return;
    if (!canManage()) return T.toast(T.t('dash.readOnly'), 'warn');
    if (!confirm(T.t('dash.confirmDeleteLead'))) return;
    var dp = delBtn.getAttribute('data-delete-mgr').split(':');
    try {
      var res = await T.supabase().from(dp[0]).delete().eq('id', dp.slice(1).join(':')).eq('organization_id', state.orgId);
      if (res.error) throw res.error;
      T.toast(T.t('dash.deleted'), 'ok');
      mgrEditingId = null;
      await refreshMgr();
    } catch (err) { T.toast(T.errText(err), 'err'); }
  });

  /* Tabs */
  T.$$('.app-tabs button[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
  });
  T.$('tabProfileLink').addEventListener('click', function () { location.href = T.config.page('profile.html'); });

  /* Search / filter */
  T.$('leadSearch').addEventListener('input', renderLeads);
  T.$('leadStatusFilter').addEventListener('change', renderLeads);

  /* Lead status & delete via delegation */
  T.$('leadRows').addEventListener('change', async function (e) {
    var el = e.target;
    if (!el || !el.getAttribute('data-status')) return;
    if (!canManage()) { T.toast(T.t('dash.readOnly'), 'warn'); return; }
    try {
      var db = T.supabase();
      var res = await db.from('leads').update({ status: el.value, updated_at: new Date().toISOString() })
        .eq('id', el.getAttribute('data-status')).eq('organization_id', state.orgId);
      if (res.error) {
        // Base schema may not have updated_at (optional migration); retry with status only.
        var fallback = await db.from('leads').update({ status: el.value })
          .eq('id', el.getAttribute('data-status')).eq('organization_id', state.orgId);
        if (fallback.error) throw fallback.error;
      }
      T.toast(T.t('dash.statusUpdated'), 'ok');
      await loadData();
    } catch (err) { T.toast(T.errText(err), 'err'); await loadData(); }
  });
  T.$('leadRows').addEventListener('click', async function (e) {
    var btn = e.target.closest('[data-delete-lead]');
    if (!btn) return;
    if (!canManage()) { T.toast(T.t('dash.readOnly'), 'warn'); return; }
    if (!confirm(T.t('dash.confirmDeleteLead'))) return;
    try {
      var res = await T.supabase().from('leads').delete().eq('id', btn.getAttribute('data-delete-lead')).eq('organization_id', state.orgId);
      if (res.error) throw res.error;
      T.toast(T.t('dash.deleted'), 'ok');
      await loadData();
    } catch (err) { T.toast(T.errText(err), 'err'); }
  });
  T.$('courseList').addEventListener('click', async function (e) {
    if (!canManage()) return;
    var editBtn = e.target.closest('[data-edit-course]');
    if (editBtn) { startEditCourse(editBtn.getAttribute('data-edit-course')); return; }
    var btn = e.target.closest('[data-delete-course]');
    if (!btn) return;
    if (!confirm(T.t('dash.confirmDeleteCourse'))) return;
    try {
      var res = await T.supabase().from('courses').delete().eq('id', btn.getAttribute('data-delete-course')).eq('organization_id', state.orgId);
      if (res.error) throw res.error;
      T.toast(T.t('dash.deleted'), 'ok');
      await loadData();
    } catch (err) { T.toast(T.errText(err), 'err'); }
  });

  /* Add course */
  T.$('courseForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg('courseMsg');
    if (!canManage()) return T.showMsg('courseMsg', T.t('dash.readOnly'), 'warn');
    var name = T.$('courseName').value.trim();
    var price = T.$('coursePrice').value;
    var description = T.$('courseDesc').value.trim();
    if (!name) return T.showMsg('courseMsg', T.t('dash.courseName'), 'err');
    if (price !== '' && (isNaN(Number(price)) || Number(price) < 0)) return T.showMsg('courseMsg', T.t('dash.coursePrice'), 'err');
    var btn = T.$('addCourseBtn');
    T.setBusy(btn, true);
    try {
      var db = T.supabase();
      var editingId = state.editingCourseId;
      var payload = { organization_id: state.orgId, name: name, price: price === '' ? null : Number(price), currency: 'MAD' };
      if (description && state.courseHasDescription) payload.description = description;
      if (editingId) {
        var upd = await db.from('courses').update(payload).eq('id', editingId).eq('organization_id', state.orgId);
        if (upd.error && description && payload.description != null) {
          // Base schema without courses.description: retry without the optional column.
          var retryPayload = Object.assign({}, payload);
          delete retryPayload.description;
          upd = await db.from('courses').update(retryPayload).eq('id', editingId).eq('organization_id', state.orgId);
          if (!upd.error) T.toast(T.t('dash.courseDescSkipped'), 'warn');
        }
        if (upd.error) throw upd.error;
        resetCourseEdit();
        T.showMsg('courseMsg', T.t('dash.courseUpdated'), 'ok');
      } else {
        var res = await db.from('courses').insert(payload);
        if (res.error) throw res.error;
        if (description && !state.courseHasDescription) T.toast(T.t('dash.courseDescSkipped'), 'warn');
        T.$('courseForm').reset();
        T.showMsg('courseMsg', T.t('dash.courseSaved'), 'ok');
      }
      await loadData();
    } catch (err) { T.showMsg('courseMsg', T.errText(err), 'err'); }
    finally { T.setBusy(btn, false); }
  });

  var cancelCourseEdit = T.$('cancelCourseEditBtn');
  if (cancelCourseEdit) cancelCourseEdit.addEventListener('click', function () {
    resetCourseEdit();
    T.clearMsg('courseMsg');
  });

  /* Add lead */
  T.$('leadForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg('leadMsg');
    if (!canManage()) return T.showMsg('leadMsg', T.t('dash.readOnly'), 'warn');
    var name = T.$('leadName').value.trim();
    var phone = T.$('leadPhone').value.trim();
    if (!name) return T.showMsg('leadMsg', T.t('dash.leadName'), 'err');
    if (!T.isPhone(phone)) return T.showMsg('leadMsg', T.t('dash.leadPhone'), 'err');
    if (!T.$('leadConsent').checked) return T.showMsg('leadMsg', T.t('dash.leadConsent'), 'err');
    var btn = T.$('addLeadBtn');
    T.setBusy(btn, true);
    try {
      var res = await T.supabase().from('leads').insert({
        organization_id: state.orgId,
        course_id: T.$('leadCourse').value || null,
        full_name: name,
        phone: phone,
        current_level: T.$('leadLevel').value.trim() || null,
        consent: true,
        consent_at: new Date().toISOString(),
        source: 'dashboard'
      });
      if (res.error) throw res.error;
      T.$('leadForm').reset();
      T.showMsg('leadMsg', T.t('dash.leadSaved'), 'ok');
      await loadData();
    } catch (err) { T.showMsg('leadMsg', T.errText(err), 'err'); }
    finally { T.setBusy(btn, false); }
  });

  /* Copy share link */
  T.$('copyPublicLink').addEventListener('click', async function () {
    var input = T.$('publicLink');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(input.value);
      else { input.select(); document.execCommand('copy'); }
      T.showMsg('shareMsg', T.t('dash.copied'), 'ok');
      T.toast(T.t('dash.copied'), 'ok');
    } catch (e) {
      input.select();
      T.showMsg('shareMsg', T.t('dash.copyLink'), 'warn');
    }
  });

  /* Export CSV */
  T.$('exportCsvBtn').addEventListener('click', function () {
    var csv = [['name', 'phone', 'email', 'course', 'level', 'message', 'preferred_time', 'preferred_language', 'status', 'created_at']];
    filteredLeads().forEach(function (x) {
      csv.push([x.full_name, x.phone, x.email, courseName(x.course_id), x.current_level, x.message, x.preferred_time, x.preferred_language, x.status, x.created_at].map(function (v) {
        return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      }));
    });
    var blob = new Blob(['\ufeff' + csv.map(function (r) { return r.join(','); }).join('\n')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'taalim-leads.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  /* Edit institution (owner/admin only; RLS enforced server-side) */
  T.$('editInstitutionForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg('instSettingsMsg');
    if (!canManage()) return T.showMsg('instSettingsMsg', T.t('dash.readOnly'), 'warn');
    var name = T.$('editName').value.trim();
    var email = T.$('editEmail').value.trim();
    var phone = T.$('editPhone').value.trim();
    if (name.length < 2) return T.showMsg('instSettingsMsg', T.t('inst.name'), 'err');
    if (email && !T.isEmail(email)) return T.showMsg('instSettingsMsg', T.t('auth.emailInvalid'), 'err');
    if (phone && !T.isPhone(phone)) return T.showMsg('instSettingsMsg', T.t('inst.phone'), 'err');
    var btn = T.$('saveInstitutionBtn');
    T.setBusy(btn, true);
    try {
      var db = T.supabase();
      var updates = {
        name: name,
        email: email || null,
        phone: phone || null,
        city: T.$('editCity').value.trim() || null,
        institution_type: T.$('editType').value,
        address: T.$('editAddress').value.trim() || null,
        description: T.$('editDescription').value.trim() || null
      };
      var file = T.$('editLogo').files && T.$('editLogo').files[0];
      if (file && file.size <= 2 * 1024 * 1024) {
        var ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
        var path = state.orgId + '/logo-' + Date.now() + '.' + ext;
        var up = await db.storage.from(T.config.STORAGE_LOGO_BUCKET).upload(path, file, { upsert: true, contentType: file.type });
        if (up.error) T.toast(T.t('inst.logoHint'), 'warn');
        else {
          var pub = db.storage.from(T.config.STORAGE_LOGO_BUCKET).getPublicUrl(path);
          if (pub && pub.data && pub.data.publicUrl) updates.logo_url = pub.data.publicUrl;
        }
      }
      var res = await db.from('organizations').update(updates).eq('id', state.orgId);
      if (res.error) {
        // Fallback to the columns known to exist in the base schema.
        var minimal = await db.from('organizations').update({ name: name, email: email || null, phone: phone || null, city: T.$('editCity').value.trim() || null }).eq('id', state.orgId);
        if (minimal.error) throw minimal.error;
        T.showMsg('instSettingsMsg', T.t('dash.instSaved') + '\n(' + T.t('inst.logoHint') + ')', 'warn');
      } else {
        T.showMsg('instSettingsMsg', T.t('dash.instSaved'), 'ok');
      }
      state.org = Object.assign({}, state.org, updates);
      T.$('orgTitle').textContent = state.org.name;
      T.toast(T.t('dash.instSaved'), 'ok');
    } catch (err) { T.showMsg('instSettingsMsg', T.errText(err), 'err'); }
    finally { T.setBusy(btn, false); }
  });

  /* Logout */
  T.$('logoutBtn').addEventListener('click', async function () {
    var btn = T.$('logoutBtn');
    T.setBusy(btn, true);
    try { await T.signOut(); }
    finally { location.replace(T.config.page('login.html') + '?loggedOut=1'); }
  });

  window.TaalimRenderPage = function () { renderAll(); };

  T.ready().then(async function () {
    var db = T.supabase();
    db.auth.onAuthStateChange(function (event) {
      if (event === 'SIGNED_OUT') location.replace(T.config.page('login.html') + '?loggedOut=1');
    });
    var user = await T.requireAuth();
    if (!user) return;
    T.$('userEmail').textContent = user.email || user.id;
    try {
      var membership = await T.getMembership(user.id);
      if (!membership) {
        loading.classList.add('hidden');
        setupCard.classList.remove('hidden');
        return;
      }
      state.org = membership.org;
      state.orgId = membership.orgId;
      state.role = membership.role;
      T.$('orgTitle').textContent = membership.org.name || T.t('nav.dashboard');
      T.$('orgMeta').textContent = [membership.org.city, membership.org.type || membership.org.institution_type].filter(Boolean).join(' · ');
      if (membership.org.slug) {
        var publicUrl = T.publicUrl(membership.org.slug);
        T.$('publicLink').value = publicUrl;
        T.$('openPublicPage').href = publicUrl;
      } else {
        T.$('publicLink').value = '';
        T.$('publicLink').placeholder = T.t('dash.noSlug');
        T.$('copyPublicLink').disabled = true;
        T.$('openPublicPage').classList.add('hidden');
        T.showMsg('shareMsg', T.t('dash.noSlug'), 'warn');
      }
      fillSettings();
      await loadData();
      loadMgrEntity('students').then(function () { renderMgrForm(); renderMgrList(); }).catch(function () {});
      loading.classList.add('hidden');
      content.classList.remove('hidden');
    } catch (err) {
      loading.classList.add('hidden');
      T.showMsg(authMsg, T.t('dash.loadError') + ' — ' + T.errText(err), 'err');
    }
  });
});
