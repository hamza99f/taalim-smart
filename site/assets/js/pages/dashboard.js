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
      ['saveInstitutionBtn', 'addCourseBtn', 'addLeadBtn'].forEach(function (id) {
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
      loading.classList.add('hidden');
      content.classList.remove('hidden');
    } catch (err) {
      loading.classList.add('hidden');
      T.showMsg(authMsg, T.t('dash.loadError') + ' — ' + T.errText(err), 'err');
    }
  });
});
