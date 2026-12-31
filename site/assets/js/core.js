/* Taalim Smart — shared core: i18n, UI utilities, Supabase auth session management */
(function () {
  'use strict';
  var T = window.Taalim = {};
  var cfg = window.TaalimConfig;
  var i18n = window.TaalimI18n;
  var client = null;
  var readyPromise = null;

  T.config = cfg;
  T.$ = function (id) { return document.getElementById(id); };
  T.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  T.esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  T.isEmail = function (value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || '').trim());
  };
  T.isPhone = function (value) {
    return /^[0-9+\s().-]{8,22}$/.test(String(value || '').trim());
  };
  T.formatDate = function (value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    try { return d.toLocaleDateString(T.lang === 'fr' ? 'fr-FR' : 'ar-MA'); }
    catch (e) { return d.toISOString().slice(0, 10); }
  };
  T.statuses = [
    { value: 'new', key: 'dash.statusNew' },
    { value: 'contact_needed', key: 'dash.statusContactNeeded' },
    { value: 'contacted', key: 'dash.statusContacted' },
    { value: 'enrolled', key: 'dash.statusEnrolled' },
    { value: 'not_interested', key: 'dash.statusNotInterested' }
  ];
  T.publicUrl = function (slug, courseId) {
    var url = cfg.page('Taalim_Smart_AI_Public.html') + '?slug=' + encodeURIComponent(slug || '');
    if (courseId) url += '&course=' + encodeURIComponent(courseId);
    return url;
  };
  T.PENDING_EMAIL_KEY = 'taalim.pendingEmail';
  T.RESEND_AT_KEY = 'taalim.lastResendAt';
  T.setPendingEmail = function (email) {
    try { sessionStorage.setItem(T.PENDING_EMAIL_KEY, String(email || '').trim()); } catch (e) {}
  };
  T.getPendingEmail = function () {
    try { return sessionStorage.getItem(T.PENDING_EMAIL_KEY) || ''; } catch (e) { return ''; }
  };
  T.clearPendingEmail = function () {
    try { sessionStorage.removeItem(T.PENDING_EMAIL_KEY); } catch (e) {}
  };
  T.confirmationRedirect = function () {
    return cfg.page('login.html') + '?confirmed=1';
  };
  /* Supabase returns a user with no identities when an email is already registered
     (anti user-enumeration). Do not tell such users a new account was created. */
  T.isAlreadyRegistered = function (data) {
    return !!(data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0 && !data.session);
  };
  T.isRateLimitError = function (error) {
    var code = (error && (error.code || error.status)) || '';
    return /rate.?limit|429|over_email_send/i.test(String(code) + ' ' + ((error && error.message) || ''));
  };
  T.resendConfirmation = async function (email) {
    var db = T.supabase();
    return db.auth.resend({
      type: 'signup',
      email: String(email || '').trim(),
      options: { emailRedirectTo: T.confirmationRedirect() }
    });
  };

  /* ---------- Language / i18n ---------- */
  try { T.lang = localStorage.getItem('taalim.lang') || i18n.defaultLang; } catch (e) { T.lang = i18n.defaultLang; }
  if (T.lang !== 'ar' && T.lang !== 'fr') T.lang = 'ar';

  T.t = function (key, vars) {
    var entry = i18n.dict[key];
    var text = entry ? (entry[T.lang] || entry.ar || key) : key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        text = text.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return text;
  };

  T.titles = {
    home: { ar: 'الرئيسية', fr: 'Accueil' },
    about: { ar: 'عن المنصة', fr: 'À propos' },
    services: { ar: 'الخدمات', fr: 'Services' },
    faq: { ar: 'المساعدة', fr: 'Aide' },
    contact: { ar: 'اتصل بنا', fr: 'Contact' },
    login: { ar: 'تسجيل الدخول', fr: 'Connexion' },
    register: { ar: 'إنشاء حساب', fr: 'Créer un compte' },
    confirm: { ar: 'تأكيد البريد الإلكتروني', fr: 'Confirmer l’adresse e-mail' },
    reset: { ar: 'استعادة كلمة المرور', fr: 'Mot de passe oublié' },
    inst: { ar: 'التسجيل في المؤسسة', fr: 'Inscrire un établissement' },
    dashboard: { ar: 'لوحة المؤسسة', fr: 'Tableau de bord' },
    student: { ar: 'فضاء الطالب', fr: 'Espace étudiant' },
    profile: { ar: 'ملفي الشخصي', fr: 'Mon profil' },
    privacy: { ar: 'سياسة الخصوصية', fr: 'Confidentialité' },
    terms: { ar: 'شروط الاستخدام', fr: 'Conditions d’utilisation' },
    notfound: { ar: 'الصفحة غير موجودة', fr: 'Page introuvable' },
    public: { ar: 'التسجيل في المؤسسة', fr: 'Inscription' }
  };
  T.applyTranslations = function (root) {
    var scope = root || document;
    T.$$('[data-i18n]', scope).forEach(function (el) {
      el.textContent = T.t(el.getAttribute('data-i18n'));
    });
    T.$$('[data-i18n-placeholder]', scope).forEach(function (el) {
      el.setAttribute('placeholder', T.t(el.getAttribute('data-i18n-placeholder')));
    });
    T.$$('[data-i18n-title]', scope).forEach(function (el) {
      el.setAttribute('title', T.t(el.getAttribute('data-i18n-title')));
    });
    T.$$('[data-lang]', scope).forEach(function (el) {
      el.classList.toggle('active', el.getAttribute('data-lang') === T.lang);
    });
    T.$$('[data-lang-only]', scope).forEach(function (el) {
      el.classList.toggle('hidden', el.getAttribute('data-lang-only') !== T.lang);
    });
    document.documentElement.lang = T.lang;
    document.documentElement.dir = T.lang === 'ar' ? 'rtl' : 'ltr';
    var pageKey = document.body && document.body.getAttribute('data-page');
    if (pageKey && T.titles[pageKey] && !T.titleOverride) {
      document.title = T.titles[pageKey][T.lang] + ' | Taalim Smart';
    }
  };

  T.setLang = function (lang) {
    if (lang !== 'ar' && lang !== 'fr') return;
    T.lang = lang;
    try { localStorage.setItem('taalim.lang', lang); } catch (e) {}
    T.applyTranslations();
    document.dispatchEvent(new CustomEvent('taalim:lang', { detail: { lang: lang } }));
  };

  /* ---------- Messages / loading ---------- */
  T.showMsg = function (id, text, type) {
    var el = typeof id === 'string' ? T.$(id) : id;
    if (!el) return;
    el.textContent = text || '';
    el.classList.remove('hidden', 'ok', 'err', 'warn');
    if (type) el.classList.add(type);
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
  };
  T.showMsgWithLink = function (id, text, linkText, href, type) {
    var el = typeof id === 'string' ? T.$(id) : id;
    if (!el) return;
    el.textContent = '';
    el.appendChild(document.createTextNode(text + ' '));
    if (linkText && href) {
      var a = document.createElement('a');
      a.href = href;
      a.textContent = linkText;
      el.appendChild(a);
    }
    el.classList.remove('hidden', 'ok', 'err', 'warn');
    if (type) el.classList.add(type);
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
  };
  T.clearMsg = function (id) {
    var el = typeof id === 'string' ? T.$(id) : id;
    if (!el) return;
    el.textContent = '';
    el.classList.add('hidden');
  };
  T.toast = function (text, type) {
    var stack = T.$('toastStack');
    if (!stack) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = text;
    stack.appendChild(el);
    setTimeout(function () { el.remove(); }, 4600);
  };
  T.setBusy = function (btn, busy, label) {
    if (!btn) return;
    if (busy) {
      if (btn.dataset.originalLabel == null) btn.dataset.originalLabel = btn.textContent;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> ' + T.esc(label || T.t('common.loading'));
    } else {
      btn.disabled = false;
      if (btn.dataset.originalLabel != null) {
        btn.textContent = btn.dataset.originalLabel;
        delete btn.dataset.originalLabel;
      }
    }
  };
  T.errText = function (error) {
    var msg = (error && (error.message || error.error_description)) || String(error || T.t('auth.networkError'));
    if (/Failed to fetch|NetworkError|Supabase SDK unavailable|Load failed/i.test(msg)) return T.t('auth.networkError');
    return msg;
  };

  /* ---------- Supabase client ---------- */
  T.supabase = function () {
    if (client) return client;
    if (!window.supabase || !window.supabase.createClient) throw new Error(T.t('auth.networkError'));
    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        /* Implicit flow keeps email confirmation links working when opened on another
           device or mail client, where a PKCE code verifier is not available. */
        flowType: 'implicit'
      }
    });
    return client;
  };

  T.safeAuth = async function (fn) {
    try { return await window.__supabaseReady.then(fn); }
    catch (err) {
      var message = T.errText(err);
      T.toast(message, 'err');
      return { error: { message: message }, failed: true };
    }
  };

  /* ---------- Auth helpers ---------- */
  T.getSession = async function () {
    var db = T.supabase();
    var res = await db.auth.getSession();
    return (res && res.data && res.data.session) || null;
  };
  T.getUser = async function () {
    var session = await T.getSession();
    return session ? session.user : null;
  };
  T.safeNext = function (raw) {
    if (!raw) return cfg.page('dashboard.html');
    try {
      var url = new URL(raw, cfg.baseUrl);
      if (url.origin !== new URL(cfg.baseUrl).origin) return cfg.page('dashboard.html');
      var path = url.pathname.split('/').pop();
      if (!/^[a-zA-Z0-9_.-]+\.html$/.test(path)) return cfg.page('dashboard.html');
      return url.pathname + url.search + url.hash;
    } catch (e) { return cfg.page('dashboard.html'); }
  };
  T.requireAuth = async function (next) {
    var user = await T.getUser().catch(function () { return null; });
    if (!user) {
      var target = next || (location.pathname.split('/').pop() + location.search);
      location.replace(cfg.page('login.html') + '?next=' + encodeURIComponent(target));
      return null;
    }
    return user;
  };
  T.signOut = async function () {
    var db = T.supabase();
    var res = await db.auth.signOut();
    try { sessionStorage.removeItem('taalim.institution'); } catch (e) {}
    T.clearPendingEmail();
    return res;
  };
  T.getMembership = async function (userId) {
    var db = T.supabase();
    var res = await db.from('organization_members')
      .select('organization_id,role')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    if (res.error) throw res.error;
    if (!res.data) return null;
    var orgRes = await db.from('organizations')
      .select('*')
      .eq('id', res.data.organization_id)
      .single();
    if (orgRes.error) throw orgRes.error;
    return { role: res.data.role, org: orgRes.data, orgId: res.data.organization_id };
  };
  T.redirectAfterLogin = async function () {
    var user = await T.getUser();
    if (!user) return;
    T.clearPendingEmail();
    var next = new URLSearchParams(location.search).get('next');
    if (next && !/login\.html|register\.html|register-institution\.html|reset-password\.html|confirm-email\.html/.test(next)) {
      location.replace(T.safeNext(next));
      return;
    }
    var membership = await T.getMembership(user.id).catch(function () { return null; });
    if (membership) return location.replace(cfg.page('dashboard.html'));
    var accountType = (user.user_metadata && user.user_metadata.account_type) || 'student';
    location.replace(cfg.page(accountType === 'institution' ? 'register-institution.html' : 'student.html'));
  };
  T.handleAuthCallback = async function () {
    var params = new URLSearchParams(location.search);
    if (params.has('code')) {
      var db = T.supabase();
      try {
        await db.auth.exchangeCodeForSession(params.get('code'));
        params.delete('code');
        var qs = params.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      } catch (err) { T.toast(T.errText(err), 'err'); }
    }
    // Clear implicit-flow tokens from the URL after Supabase has processed them.
    if (location.hash && /access_token=/.test(location.hash) && /type=(signup|magiclink|email_change|invite)/.test(location.hash)) {
      var session = await T.getSession().catch(function () { return null; });
      if (session) history.replaceState(null, '', location.pathname + location.search);
    }
  };

  /* ---------- UI bootstrap (runs on every page) ---------- */
  T.initUI = function () {
    T.applyTranslations();
    T.$$('[data-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () { T.setLang(btn.getAttribute('data-lang')); });
    });
    var toggle = T.$('menuToggle');
    var drawer = T.$('mobileDrawer');
    if (toggle && drawer) {
      var closeDrawer = function () {
        drawer.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('no-scroll');
      };
      toggle.addEventListener('click', function () {
        var open = drawer.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('no-scroll', open);
      });
      T.$$('a,button', drawer).forEach(function (el) { el.addEventListener('click', closeDrawer); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
      window.addEventListener('resize', function () { if (window.innerWidth > 960) closeDrawer(); });
    }
    var page = document.body.getAttribute('data-page');
    if (page) {
      T.$$('.nav-links a, .mobile-drawer a').forEach(function (a) {
        if (a.getAttribute('data-nav') === page) {
          a.classList.add('active');
          a.setAttribute('aria-current', 'page');
        }
      });
    }
    T.$$('[data-password-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var input = T.$(btn.getAttribute('data-password-toggle'));
        if (!input) return;
        var reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        btn.textContent = reveal ? '🙈' : '👁';
        btn.setAttribute('aria-label', reveal ? T.t('auth.hidePassword') || 'Hide' : T.t('auth.showPassword') || 'Show');
      });
    });
    document.addEventListener('taalim:lang', function () {
      if (typeof window.TaalimRenderPage === 'function') window.TaalimRenderPage();
    });
  };

  T.ready = function () {
    if (!readyPromise) {
      readyPromise = Promise.resolve(window.__supabaseReady)
        .then(function () { T.supabase(); return T.handleAuthCallback(); })
        .catch(function (err) { T.toast(T.errText(err), 'err'); });
    }
    return readyPromise;
  };

  document.addEventListener('DOMContentLoaded', function () { T.initUI(); });
})();
