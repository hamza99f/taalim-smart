/* Public institution registration page — reads courses and submits leads via the public-school Edge Function */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('leadForm');
  if (!form) return;
  var slug = new URLSearchParams(location.search).get('slug') || '';
  var courses = [];
  var orgCache = null;

  function renderOrg() {
    if (!orgCache) return;
    var o = orgCache.organization || {};
    T.$('orgName').textContent = o.name || T.t('public.errorTitle');
    T.$('orgDesc').textContent = [o.city, o.phone, o.description].filter(Boolean).join(' · ') ||
      (T.lang === 'fr' ? 'Inscrivez-vous ou envoyez une demande de renseignement.' : 'سجل اهتمامك وسنتواصل معك قريباً.');
  }

  function renderCourses() {
    var box = T.$('courses');
    if (!courses.length) {
      box.innerHTML = '<p class="muted">' + T.esc(T.t('public.noCourses')) + '</p>';
      return;
    }
    box.innerHTML = courses.map(function (c) {
      return '<div class="course-item"><div><strong>' + T.esc(c.name) + '</strong>' +
        (c.description ? '<p class="muted small" style="margin:4px 0 0">' + T.esc(c.description) + '</p>' : '') + '</div>' +
        (c.price != null ? '<span class="status">' + T.esc(c.price) + ' ' + T.esc(c.currency || 'MAD') + '</span>' : '') + '</div>';
    }).join('');
  }

  function selectOptions() {
    var current = T.$('courseSelect').value;
    T.$('courseSelect').innerHTML = '<option value="">' + T.esc(T.t('public.courseOptional')) + '</option>' +
      courses.map(function (c) { return '<option value="' + T.esc(c.id) + '">' + T.esc(c.name) + '</option>'; }).join('');
    T.$('courseSelect').value = current;
  }

  async function init() {
    var api = T.config.SUPABASE_URL + '/functions/v1/' + T.config.PUBLIC_FUNCTION;
    T.$('orgName').textContent = T.t('common.loading');
    try {
      if (!slug) throw new Error(T.t('public.missingSlug'));
      var r = await fetch(api + '?slug=' + encodeURIComponent(slug));
      var d = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(d.error || T.t('public.errorTitle'));
      orgCache = d;
      courses = d.courses || [];
      renderOrg();
      renderCourses();
      selectOptions();
    } catch (err) {
      T.$('orgName').textContent = T.t('public.errorTitle');
      T.$('orgDesc').textContent = T.errText(err);
      T.$('courses').innerHTML = '<p class="muted">' + T.esc(T.errText(err)) + '</p>';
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
      if (!r.ok) throw new Error(d.error || T.t('public.errorTitle'));
      T.showMsg('formMsg', '✓ ' + (d.message || T.t('dash.leadSaved')), 'ok');
      f.reset();
    } catch (err) {
      T.showMsg('formMsg', T.errText(err), 'err');
    } finally { T.setBusy(btn, false); }
  });

  window.TaalimRenderPage = function () { renderOrg(); renderCourses(); selectOptions(); };
  init();
});
