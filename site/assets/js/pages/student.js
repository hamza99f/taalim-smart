/* Student portal — real institution lookup via the public-school Edge Function,
   plus the signed-in student account panel and saved institutions. */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('lookupForm');
  if (!form) return;
  var msg = T.$('studentMsg');
  var key = 'taalim.savedSlugs';
  var metaKey = 'taalim.savedMeta';

  function saved() {
    try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return []; }
  }
  function persist(list) {
    try { localStorage.setItem(key, JSON.stringify(list.slice(0, 8))); } catch (e) {}
  }
  function meta() {
    try { return JSON.parse(localStorage.getItem(metaKey) || '{}'); } catch (e) { return {}; }
  }
  function persistMeta(data) {
    try { localStorage.setItem(metaKey, JSON.stringify(data)); } catch (e) {}
  }

  function renderSaved() {
    var list = saved();
    var box = T.$('savedLinks');
    if (!list.length) {
      box.textContent = T.t('student.noSaved');
      return;
    }
    var info = meta();
    box.innerHTML = '<div style="display:grid;gap:8px">' + list.map(function (slug) {
      var known = info[slug] || {};
      var label = known.name ? known.name + (known.city ? ' — ' + known.city : '') : slug;
      var chips = (known.courses || []).map(function (c) {
        return '<a class="status" style="text-decoration:none" href="' + T.esc(T.publicUrl(slug, c.id)) +
          '" target="_blank" rel="noopener noreferrer" title="' + T.esc(T.t('public.applyCourse')) + '">' + T.esc(c.name) + '</a>';
      }).join(' ');
      return '<div class="course-item" style="align-items:flex-start"><div>' +
        '<a href="' + T.esc(T.publicUrl(slug)) + '" target="_blank" rel="noopener noreferrer">' + T.esc(label) + ' ↗</a>' +
        (chips ? '<div class="btn-row" style="margin-top:8px;flex-wrap:wrap">' + chips + '</div>' : '') +
        '</div><button type="button" class="btn btn-danger btn-sm" data-remove="' + T.esc(slug) + '">' + T.esc(T.t('student.remove')) + '</button></div>';
    }).join('') + '</div>';
  }

  function refreshSavedMeta() {
    var list = saved();
    if (!list.length) return;
    var info = meta();
    var todo = list.filter(function (slug) { return !info[slug]; });
    if (!todo.length) return;
    Promise.all(todo.map(function (slug) {
      return fetch(T.config.SUPABASE_URL + '/functions/v1/' + T.config.PUBLIC_FUNCTION + '?slug=' + encodeURIComponent(slug))
        .then(function (r) {
          if (r.ok) return r.json();
          if (r.status === 404 && T.$('studentMsg')) T.showMsg('studentMsg', T.t('public.notAvailable'), 'warn');
          return null;
        })
        .then(function (d) {
          var o = d && d.organization;
          if (o && o.name) {
            info[slug] = {
              name: o.name,
              city: o.city || '',
              courses: (d.courses || []).slice(0, 6).map(function (c) { return { id: c.id, name: c.name }; })
            };
          }
        })
        .catch(function () {});
    })).then(function () { persistMeta(info); renderSaved(); });
  }

  async function renderAccount() {
    var user = await T.getUser().catch(function () { return null; });
    var account = T.$('studentAccount');
    var guest = T.$('studentGuest');
    if (!account || !guest) return;
    if (!user) {
      guest.classList.remove('hidden');
      account.classList.add('hidden');
      return;
    }
    guest.classList.add('hidden');
    account.classList.remove('hidden');
    var name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || (user.email || '').split('@')[0];
    T.$('studentName').textContent = name || '—';
    T.$('studentEmail').textContent = user.email || '—';
    var membership = await T.getMembership(user.id).catch(function () { return null; });
    var orgInfo = T.$('studentOrgInfo');
    if (membership && membership.org) {
      orgInfo.textContent = T.t('student.orgFound') + ' ' + membership.org.name;
      orgInfo.classList.remove('hidden');
    } else {
      orgInfo.classList.add('hidden');
    }
  }

  var logoutBtn = T.$('studentLogout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      T.setBusy(logoutBtn, true);
      try { await T.signOut(); } finally { location.replace(T.config.page('login.html') + '?loggedOut=1'); }
    });
  }

  function extractSlug(raw) {
    var value = String(raw || '').trim();
    if (!value) return '';
    try {
      var url = new URL(value, T.config.baseUrl);
      var param = url.searchParams.get('slug') || url.searchParams.get('id');
      if (param) return param.trim();
      var parts = url.pathname.split('/').filter(Boolean);
      var last = parts[parts.length - 1] || '';
      // A pasted page URL without ?slug=/?id= (e.g. ".../Taalim_Smart_AI_Public.html")
      // must not be mistaken for an institution slug.
      if (/\.html$/i.test(last)) return '';
      return last.trim();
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
      var data = await res.json().catch(function () { return null; });
      var list = saved().filter(function (s) { return s !== slug; });
      list.unshift(slug);
      persist(list);
      if (data && data.organization && data.organization.name) {
        var info = meta();
        info[slug] = {
          name: data.organization.name,
          city: data.organization.city || '',
          courses: (data.courses || []).slice(0, 6).map(function (c) { return { id: c.id, name: c.name }; })
        };
        persistMeta(info);
      }
      renderSaved();
      location.href = T.publicUrl(slug);
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally { T.setBusy(btn, false); }
  });

  window.TaalimRenderPage = function () { renderSaved(); renderAccount(); };
  T.ready().then(function () { renderSaved(); refreshSavedMeta(); renderAccount(); });
});
