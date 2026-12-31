/* Student portal — real institution lookup via the public-school Edge Function */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('lookupForm');
  if (!form) return;
  var msg = T.$('studentMsg');
  var key = 'taalim.savedSlugs';

  function saved() {
    try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return []; }
  }
  function persist(list) {
    try { localStorage.setItem(key, JSON.stringify(list.slice(0, 8))); } catch (e) {}
  }
  function renderSaved() {
    var list = saved();
    var box = T.$('savedLinks');
    if (!list.length) {
      box.textContent = T.t('student.noSaved');
      return;
    }
    box.innerHTML = '<div style="display:grid;gap:8px">' + list.map(function (slug) {
      return '<div class="course-item"><a href="' + T.esc(T.publicUrl(slug)) + '" target="_blank" rel="noopener noreferrer">' + T.esc(slug) + ' ↗</a>' +
        '<button type="button" class="btn btn-danger btn-sm" data-remove="' + T.esc(slug) + '">' + T.esc(T.t('student.remove')) + '</button></div>';
    }).join('') + '</div>';
  }

  function extractSlug(raw) {
    var value = String(raw || '').trim();
    if (!value) return '';
    try {
      var url = new URL(value, T.config.baseUrl);
      var param = url.searchParams.get('slug');
      if (param) return param.trim();
      var parts = url.pathname.split('/').filter(Boolean);
      var last = parts[parts.length - 1] || '';
      return last.replace(/\.html$/i, '').trim();
    } catch (e) { return ''; }
  }

  T.$('savedLinks').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-remove]');
    if (!btn) return;
    var slug = btn.getAttribute('data-remove');
    persist(saved().filter(function (s) { return s !== slug; }));
    renderSaved();
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var slug = extractSlug(T.$('slugInput').value);
    if (!/^[a-zA-Z0-9_-]{2,100}$/.test(slug)) return T.showMsg(msg, T.t('student.invalidSlug'), 'err');
    var btn = T.$('lookupBtn');
    T.setBusy(btn, true);
    try {
      var res = await fetch(T.config.SUPABASE_URL + '/functions/v1/' + T.config.PUBLIC_FUNCTION + '?slug=' + encodeURIComponent(slug));
      if (!res.ok) throw new Error((await res.json().catch(function () { return {}; })).error || T.t('public.errorTitle'));
      var list = saved().filter(function (s) { return s !== slug; });
      list.unshift(slug);
      persist(list);
      renderSaved();
      location.href = T.publicUrl(slug);
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally { T.setBusy(btn, false); }
  });

  window.TaalimRenderPage = renderSaved;
  renderSaved();
});
