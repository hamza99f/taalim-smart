/* Public institution registration page — reads courses and submits leads via the public-school Edge Function */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('leadForm');
  if (!form) return;
  var params = new URLSearchParams(location.search);
  var slug = params.get('slug') || params.get('id') || '';
  var preselectedCourse = params.get('course') || '';
  var courses = [];
  var orgCache = null;

  function renderOrg() {
    if (!orgCache) return;
    var o = orgCache.organization || {};
    T.$('orgName').textContent = o.name || T.t('public.errorTitle');
    T.$('orgDesc').textContent = [o.city, o.address, o.phone, o.email, o.description].filter(Boolean).join(' · ') ||
      (T.lang === 'fr' ? 'Inscrivez-vous ou envoyez une demande de renseignement.' : 'سجل اهتمامك وسنتواصل معك قريباً.');
    var logo = T.$('orgLogo');
    if (logo) {
      if (o.logo_url && /^https?:\/\//i.test(String(o.logo_url))) {
        logo.src = String(o.logo_url);
        logo.alt = o.name || '';
        logo.classList.remove('hidden');
      } else {
        logo.removeAttribute('src');
        logo.classList.add('hidden');
      }
    }
  }

  function renderCourses() {
    var box = T.$('courses');
    if (!courses.length) {
      box.innerHTML = '<p class="muted">' + T.esc(T.t('public.noCourses')) + '</p>';
      return;
    }
    box.innerHTML = courses.map(function (c) {
      var selected = String(c.id) === String(preselectedCourse);
      return '<div class="course-item"' + (selected ? ' style="border-color:var(--blue-2)"' : '') + '><div><strong>' + T.esc(c.name) + '</strong>' +
        (c.description ? '<p class="muted small" style="margin:4px 0 0">' + T.esc(c.description) + '</p>' : '') +
        '<button class="btn btn-ghost btn-sm" type="button" data-apply-course="' + T.esc(c.id) + '" style="margin-top:8px">' +
        T.esc(T.t('public.applyCourse')) + '</button></div>' +
        (c.price != null ? '<span class="status">' + T.esc(c.price) + ' ' + T.esc(c.currency || 'MAD') + '</span>' : '') + '</div>';
    }).join('');
  }

  function applyCourse(id) {
    preselectedCourse = String(id || '');
    var select = T.$('courseSelect');
    if (select) select.value = preselectedCourse;
    renderCourses();
    T.clearMsg('formMsg');
    T.toast(T.t('public.courseRequested'), 'ok');
    if (form && typeof form.scrollIntoView === 'function') form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (T.$('f_full_name')) T.$('f_full_name').focus();
  }

  T.$('courses').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-apply-course]');
    if (btn) applyCourse(btn.getAttribute('data-apply-course'));
  });

  function selectOptions() {
    var current = T.$('courseSelect').value || preselectedCourse;
    T.$('courseSelect').innerHTML = '<option value="">' + T.esc(T.t('public.courseOptional')) + '</option>' +
      courses.map(function (c) { return '<option value="' + T.esc(c.id) + '">' + T.esc(c.name) + '</option>'; }).join('');
    T.$('courseSelect').value = current;
  }

  /* Honest, localised errors: a missing deployment must not look like a broken institution. */
  var ERROR_KEYS = {
    invalid_name: 'public.fullName',
    invalid_phone: 'public.phone',
    invalid_email: 'auth.emailInvalid',
    consent_required: 'public.consent',
    missing_slug: 'public.missingSlug',
    invalid_slug: 'public.missingSlug',
    not_found: 'public.errorTitle',
    save_failed: 'public.serverError',
    server_error: 'public.serverError'
  };

  function friendlyError(status, serverMessage) {
    if (ERROR_KEYS[serverMessage]) return T.t(ERROR_KEYS[serverMessage]);
    if (status === 404) return T.t('public.notAvailable');
    if (status === 429) return T.t('auth.rateLimit');
    if (status >= 500) return T.t('public.serverError');
    return serverMessage || T.t('public.errorTitle');
  }

  window.__taalimFriendlyError = friendlyError;

  async function init() {
    var api = T.config.SUPABASE_URL + '/functions/v1/' + T.config.PUBLIC_FUNCTION;
    T.$('orgName').textContent = T.t('common.loading');
    try {
      if (!slug) throw new Error(T.t('public.missingSlug'));
      var r = await fetch(api + '?slug=' + encodeURIComponent(slug));
      var d = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(friendlyError(r.status, d.error));
      orgCache = d;
      courses = d.courses || [];
      if (orgCache.organization && orgCache.organization.name) {
        T.titleOverride = true;
        document.title = orgCache.organization.name + ' | Taalim Smart';
      }
      renderOrg();
      renderCourses();
      selectOptions();
      if (T.$('courseSelect') && preselectedCourse) T.$('courseSelect').value = preselectedCourse;
    } catch (err) {
      T.$('orgName').textContent = T.t('public.errorTitle');
      T.$('orgDesc').textContent = T.errText(err);
      var reason = T.errText(err);
      T.$('courses').innerHTML = '<p class="muted">' + T.esc(reason) + '</p>';
      var fallbackLink = document.createElement('a');
      fallbackLink.className = 'btn btn-light btn-sm';
      fallbackLink.href = T.config.page('contact.html');
      fallbackLink.textContent = T.t('nav.contact');
      T.$('courses').appendChild(fallbackLink);
      form.classList.add('hidden');
    }
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg('formMsg');
    var f = e.currentTarget;
    var payload = {};
    new FormData(f).forEach(function (value, key) { payload[key] = value; });
    if (String(payload.website || '').trim()) return; // honeypot: silently ignore bots
    var name = String(payload.full_name || '').trim();
    var phone = String(payload.phone || '').trim();
    if (name.length < 2) return T.showMsg('formMsg', T.t('public.fullName'), 'err');
    if (!T.isPhone(phone)) return T.showMsg('formMsg', T.t('public.phone'), 'err');
    if (payload.email && !T.isEmail(payload.email)) return T.showMsg('formMsg', T.t('auth.emailInvalid'), 'err');
    if (f.querySelector('[name=consent]').checked !== true) return T.showMsg('formMsg', T.t('public.consent'), 'err');

    payload.slug = slug;
    payload.consent = true;
    delete payload.website;
    var btn = T.$('sendBtn');
    T.setBusy(btn, true, T.t('public.sending'));
    try {
      var r = await fetch(T.config.SUPABASE_URL + '/functions/v1/' + T.config.PUBLIC_FUNCTION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      var d = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(friendlyError(r.status, d.error));
      T.showMsg('formMsg', '✓ ' + (d.message && /^[a-z_]+$/.test(d.message) ? T.t('dash.leadSaved') : (d.message || T.t('dash.leadSaved'))), 'ok');
      f.reset();
      if (preselectedCourse && T.$('courseSelect')) T.$('courseSelect').value = preselectedCourse;
    } catch (err) {
      T.showMsg('formMsg', T.errText(err), 'err');
    } finally { T.setBusy(btn, false); }
  });

  window.TaalimRenderPage = function () {
    renderOrg();
    renderCourses();
    var keep = T.$('courseSelect').value;
    selectOptions();
    if (keep) T.$('courseSelect').value = keep;
  };
  init();
});
