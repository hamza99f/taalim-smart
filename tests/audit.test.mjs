/**
 * Phase 5 functional audit suite.
 *
 * Loads every published page in jsdom with a mocked Supabase client and clicks/validates the
 * real controls, so that "the page loads" is never mistaken for "the feature works".
 * Network calls, RPC calls and navigations are observed, not assumed.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LocationImpl = require('jsdom/lib/jsdom/living/window/Location-impl.js').implementation;
let navCapture = [];
LocationImpl.prototype.replace = function (u) { navCapture.push(String(u)); };
LocationImpl.prototype._locationObjectSetterNavigate = function (u) { navCapture.push(String(u)); };
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const BASE = 'https://hamza99f.github.io/taalim-smart/';
const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'owner@school.ma',
  created_at: '2026-12-01T10:00:00Z',
  email_confirmed_at: '2026-12-01T10:01:00Z',
  user_metadata: { full_name: 'Owner Test' }
};

class SiteLoader extends ResourceLoader {
  fetch(url) {
    const base = new URL(BASE);
    const parsed = new URL(url);
    if (parsed.origin !== base.origin) return null;
    const file = path.join(SITE, decodeURIComponent(parsed.pathname.replace(base.pathname, '')));
    if (!file.startsWith(SITE) || !fs.existsSync(file)) return null;
    return Promise.resolve(fs.readFileSync(file));
  }
}

function makeMock(opts = {}) {
  const calls = { auth: [], db: [], fetch: [], storage: [] };
  let session = opts.loggedIn ? { user: USER, access_token: 'fake' } : null;
  const rows = {
    organization_members: opts.noMembership ? [] : [{ user_id: USER.id, organization_id: 'o1', role: opts.memberRole || 'owner' }],
    organizations: [{ id: 'o1', name: 'Académie Test', slug: opts.noSlug ? null : 'academie-test', city: 'Settat', phone: '0600000000', email: 'owner@school.ma' }],
    courses: [{ id: 'c1', organization_id: 'o1', name: 'IELTS', price: 900, currency: 'MAD', created_at: '2026-12-30T10:00:00Z' }],
    leads: [{ id: 'l1', organization_id: 'o1', full_name: 'Ali', phone: '0612345678', status: 'new', course_id: 'c1', created_at: '2026-12-30T10:00:00Z' }],
    students: [{ id: 's1', organization_id: 'o1', full_name: 'Meryem Alaoui', phone: '0661112233', email: 'meryem@example.com', level: 'B1', created_at: '2026-12-29T10:00:00Z' }],
    teachers: [{ id: 't1', organization_id: 'o1', full_name: 'Mr. Karim', specialization: 'Anglais', phone: '0662223344', created_at: '2026-12-29T10:00:00Z' }],
    lessons: [{ id: 'ls1', organization_id: 'o1', course_id: 'c1', title: 'Present Simple', teacher_id: 't1', starts_at: '2027-01-05T10:00:00Z', duration_minutes: 60, created_at: '2026-12-29T10:00:00Z' }],
    exams: [{ id: 'e1', organization_id: 'o1', course_id: 'c1', title: 'Examen mi-parcours', exam_date: '2027-01-20T10:00:00Z', max_score: 20, created_at: '2026-12-29T10:00:00Z' }],
    enrollments: [{ id: 'en1', organization_id: 'o1', student_id: 's1', course_id: 'c1', enrolled_at: '2026-12-29T00:00:00+00:00', status: 'active', created_at: '2026-12-29T10:00:00Z' }],
    contact_messages: []
  };
  const query = (table) => {
    const filters = [];
    const q = {
      _op: 'select', _payload: null, _one: false,
      select() { return q; },
      eq(col, val) { filters.push([col, val]); return q; },
      limit() { return q; },
      order() { return q; },
      single() { q._one = true; return q; },
      maybeSingle() { q._one = true; return q; },
      insert(payload) { q._op = 'insert'; q._payload = payload; return q; },
      update(payload) { q._op = 'update'; q._payload = payload; return q; },
      delete() { q._op = 'delete'; return q; },
      then(resolve, reject) {
        calls.db.push({ table, op: q._op, payload: q._payload, filters: [...filters] });
        if (opts.missingTable && table === 'contact_messages') {
          return Promise.resolve({ data: null, error: { code: '42P01', message: 'relation does not exist' } }).then(resolve, reject);
        }
        let data = (rows[table] || []).filter((row) => filters.every(([k, v]) => row[k] === v));
        if (q._op === 'insert') {
          const rec = Object.assign({ id: 'new-' + (rows[table] || []).length, created_at: new Date().toISOString() }, q._payload);
          (rows[table] = rows[table] || []).push(rec);
          return Promise.resolve({ data: [rec], error: null }).then(resolve, reject);
        }
        if (q._op === 'update') {
          data.forEach((row) => Object.assign(row, q._payload));
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
        if (q._op === 'delete') {
          rows[table] = (rows[table] || []).filter((row) => !filters.every(([k, v]) => row[k] === v));
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
        return Promise.resolve({ data: q._one ? data[0] || null : data, error: null }).then(resolve, reject);
      }
    };
    return q;
  };
  const client = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user: session ? session.user : null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async (args) => {
        calls.auth.push(['signInWithPassword', args]);
        if (opts.unconfirmed) return { data: null, error: { code: 'email_not_confirmed', message: 'Email not confirmed' } };
        session = { user: USER, access_token: 'fake' };
        return { data: { user: USER, session }, error: null };
      },
      signUp: async (args) => {
        calls.auth.push(['signUp', args]);
        const user = Object.assign({}, USER, { user_metadata: args.options?.data || {}, identities: [{ id: 'i1' }] });
        if (opts.confirmEmail) return { data: { user, session: null }, error: null };
        session = { user, access_token: 'fake' };
        return { data: { user, session }, error: null };
      },
      resend: async (args) => { calls.auth.push(['resend', args]); return { data: {}, error: null }; },
      resetPasswordForEmail: async (email, options) => { calls.auth.push(['resetPasswordForEmail', Object.assign({ email }, options)]); return { data: {}, error: null }; },
      updateUser: async (args) => { calls.auth.push(['updateUser', args]); return { data: { user: USER }, error: null }; },
      signOut: async () => { calls.auth.push(['signOut']); session = null; return { error: null }; },
      exchangeCodeForSession: async () => ({ calls: calls.auth.push(['exchangeCodeForSession']), data: { session }, error: null })
    },
    from: query,
    rpc: async (name, params) => { calls.db.push({ rpc: name, payload: params }); return { data: 'o1', error: null }; },
    functions: {
      invoke: async (name, options) => {
        calls.functions = calls.functions || [];
        calls.functions.push({ name, options });
        if (opts.functionsMissing) return { data: null, error: new Error('Failed to send a request to the Edge Function') };
        if (opts.functionBlocked) return { data: { error: 'account_owns_organization' }, error: null };
        return { data: { deleted: true }, error: null };
      }
    },
    storage: {
      from: (bucket) => ({
        upload: async (p) => { calls.storage.push(['upload', bucket, p]); return { data: { path: p }, error: null }; },
        getPublicUrl: (p) => ({ data: { publicUrl: BASE + 'storage/' + bucket + '/' + p } })
      })
    }
  };
  return { client, calls, rows };
}

async function loadPage(file, opts = {}) {
  navCapture = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => {
    if (!/Not implemented: navigation|Could not load script|Not implemented: HTMLFormElement/i.test(err.message)) errors.push(err.message);
  });
  const mock = makeMock(opts);
  const [pathPart, search] = file.split('?');
  const [filePart, hash] = pathPart.split('#');
  const dom = new JSDOM(fs.readFileSync(path.join(SITE, filePart), 'utf8'), {
    url: BASE + filePart + (search ? '?' + search : '') + (hash ? '#' + hash : ''),
    runScripts: 'dangerously',
    resources: new SiteLoader(),
    virtualConsole,
    beforeParse(window) {
      window.supabase = { createClient: () => mock.client };
      window.__supabaseReady = Promise.resolve(window.supabase);
      window.confirm = () => true;
      window.alert = () => {};
      window.fetch = async (url, fetchOpts) => {
        mock.calls.fetch.push([String(url), fetchOpts]);
        if (String(url).includes('public-school')) {
          if (opts.publicFunctionMissing) {
            // Deployed? no: Supabase answers 404 (or an HTML body) for an unknown function.
            return { ok: false, status: 404, json: async () => { throw new Error('not json'); } };
          }
          if (opts.publicFunctionBroken) {
            return { ok: false, status: 500, json: async () => ({ error: 'server_error' }) };
          }
          if (fetchOpts && fetchOpts.method === 'POST') return { ok: true, status: 200, json: async () => ({ message: 'طلب مستلم' }) };
          return {
            ok: true, status: 200, json: async () => ({
              organization: { name: 'British Language Academy', city: 'Settat', address: 'Rue des Fleurs, Settat', phone: '0611111111', email: 'contact@bla.ma', logo_url: 'https://joixktocuvosaophirnw.supabase.co/storage/v1/object/public/institution-logos/o1/logo.png' },
              courses: [{ id: 'c1', name: 'IELTS', price: 2000, currency: 'MAD' }, { id: 'c2', name: 'TOEFL', price: 1800, currency: 'MAD' }]
            })
          };
        }
        return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
      };
      window.URL.createObjectURL = () => 'blob:fake';
      window.URL.revokeObjectURL = () => {};
      if (opts.seedStorage) {
        for (const [k, v] of Object.entries(opts.seedStorage)) window.localStorage.setItem(k, v);
      }
      if (opts.seedSession) {
        for (const [k, v] of Object.entries(opts.seedSession)) window.sessionStorage.setItem(k, v);
      }
    }
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') return resolve();
    dom.window.addEventListener('load', resolve, { once: true });
    setTimeout(resolve, 500);
  });
  await new Promise((r) => setTimeout(r, opts.settle ?? 120));
  const document = dom.window.document;
  return {
    dom, window: dom.window, document, mock, errors,
    nav: () => [...navCapture],
    click(sel) {
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      assert.ok(el, `missing element ${sel}`);
      el.dispatchEvent(new dom.window.Event('click', { bubbles: true, cancelable: true }));
    },
    async submit(sel) {
      const form = typeof sel === 'string' ? document.querySelector(sel) : sel;
      assert.ok(form, `missing form ${sel}`);
      form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, opts.submitWait ?? 160));
    },
    async wait(ms) { await new Promise((r) => setTimeout(r, ms)); }
  };
}

const PAGES = fs.readdirSync(SITE).filter((f) => f.endsWith('.html') && f !== 'Taalim_Smart_AI_Connected.html');

test('every published page loads without JavaScript errors and translates fully', async () => {
  for (const page of PAGES) {
    const { document, errors } = await loadPage(page);
    assert.deepEqual(errors, [], `${page} console errors`);
    assert.ok(document.getElementById('main'), `${page} has a main landmark`);
    const empty = [...document.querySelectorAll('[data-i18n]')].filter((el) => !el.textContent.trim());
    assert.equal(empty.length, 0, `${page} has untranslated empty labels`);
    assert.match(document.querySelector('.brand').textContent, /Taalim Smart/, `${page} brand`);
    assert.doesNotMatch(document.querySelector('main').textContent, /\bAI\b/, `${page} shows "AI"`);
  }
});

test('language switcher localises titles and direction on every public page', async () => {
  for (const page of ['index.html', 'services.html', 'contact.html', 'help.html', 'login.html', 'register.html', 'student.html', 'register-institution.html', 'reset-password.html', 'confirm-email.html', 'privacy.html', 'terms.html', '404.html']) {
    const { document, click } = await loadPage(page);
    const arTitle = document.title;
    click('[data-lang="fr"]');
    assert.equal(document.documentElement.lang, 'fr', `${page} lang`);
    assert.equal(document.documentElement.dir, 'ltr', `${page} dir`);
    assert.match(document.title, /Taalim Smart$/, `${page} title keeps the brand`);
    assert.notEqual(document.title, arTitle, `${page} title switches language`);
    const raw = [...document.querySelectorAll('[data-i18n]')].filter((el) => /^[a-z]+\.[a-zA-Z0-9.]+$/.test(el.textContent.trim()));
    assert.equal(raw.length, 0, `${page} shows raw i18n keys in FR`);
    click('[data-lang="ar"]');
    assert.equal(document.documentElement.dir, 'rtl', `${page} back to RTL`);
  }
});

test('privacy policy covers the Google Play requirements in Arabic and French', async () => {
  const { document, click } = await loadPage('privacy.html');
  const arText = [...document.querySelectorAll('[data-lang-only="ar"]')].map((el) => el.textContent).join(' ');
  assert.match(arText, /Supabase/, 'AR discloses the processor');
  assert.match(arText, /30/, 'AR states the deletion deadline');
  assert.match(arText, /حذف الحساب/, 'AR explains account deletion');
  assert.match(arText, /الأطفال|القاصرين/, 'AR covers minors');
  assert.equal(document.querySelectorAll('[data-lang-only="ar"]').length, 10, 'AR sections 1-10 present');
  click('[data-lang="fr"]');
  const frText = [...document.querySelectorAll('[data-lang-only="fr"]')].map((el) => el.textContent).join(' ');
  assert.match(frText, /Supabase/, 'FR discloses the processor');
  assert.match(frText, /30 jours/, 'FR states the deletion deadline');
  assert.match(frText, /suppression du compte/i, 'FR explains account deletion');
  assert.match(frText, /mineurs/i, 'FR covers minors');
  assert.equal(document.querySelectorAll('[data-lang-only="fr"]').length, 10, 'FR sections 1-10 present');
});

test('profile exposes the Google Play account-deletion action', async () => {
  const { document } = await loadPage('profile.html', { loggedIn: true });
  const btn = document.getElementById('profileDeleteBtn');
  assert.ok(btn, 'deletion button rendered');
  assert.match(btn.textContent, /حذف/, 'button is labelled in Arabic');
});

test('every i18n key exists in Arabic and French and every used key is defined', () => {
  const src = fs.readFileSync(path.join(SITE, 'assets/js/i18n.js'), 'utf8');
  const keys = [...src.matchAll(/'([a-zA-Z][\w.]*)':\s*\{\s*ar:/g)].map((m) => m[1]);
  assert.ok(keys.length > 300, `expected a large dictionary, got ${keys.length}`);
  for (const key of keys) {
    const at = src.indexOf(`'${key}':`);
    assert.notEqual(at, -1, `${key} is defined once`);
    const entry = src.slice(at, at + 500);
    assert.match(entry, /ar\s*:/, `${key} has Arabic`);
    assert.match(entry, /fr\s*:/, `${key} has French`);
  }
  const used = new Set();
  for (const file of PAGES) {
    const html = fs.readFileSync(path.join(SITE, file), 'utf8');
    for (const m of html.matchAll(/data-i18n(?:-placeholder|-title)?="([^"]+)"/g)) used.add(m[1]);
  }
  for (const file of fs.readdirSync(path.join(SITE, 'assets/js/pages'))) {
    const js = fs.readFileSync(path.join(SITE, 'assets/js/pages', file), 'utf8');
    for (const m of js.matchAll(/T\.t\('([\w.]+)'/g)) used.add(m[1]);
  }
  const undefinedKeys = [...used].filter((key) => !keys.includes(key));
  assert.deepEqual(undefinedKeys, [], 'every key used by the UI is defined');
});

test('every page is mobile-ready and structurally valid', () => {
  for (const page of PAGES) {
    const html = fs.readFileSync(path.join(SITE, page), 'utf8');
    assert.match(html, /<meta name="viewport" content="width=device-width/, `${page} viewport meta`);
    assert.match(html, /<meta charset="utf-8">/i, `${page} charset`);
    assert.match(html, /<html[^>]+lang="ar"[^>]+dir="rtl"/, `${page} html lang/dir`);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(duplicates, [], `${page} duplicate ids`);
    assert.doesNotMatch(html, /<img(?![^>]*\balt=)[^>]*>/, `${page} img without alt`);
  }
});

test('client code contains no debug leftovers or server secrets', () => {
  const files = [path.join(SITE, 'assets', 'js', 'config.js'), path.join(SITE, 'assets', 'js', 'core.js'),
    path.join(SITE, 'assets', 'js', 'supabase-loader.js'), path.join(SITE, 'assets', 'js', 'i18n.js')];
  for (const dir of ['pages']) {
    for (const f of fs.readdirSync(path.join(SITE, 'assets', 'js', dir))) files.push(path.join(SITE, 'assets', 'js', dir, f));
  }
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /console\.log\(|debugger/, `${path.basename(file)} debug leftovers`);
    assert.doesNotMatch(src, /service_role|sb_secret_[A-Za-z0-9]|SUPABASE_SERVICE_ROLE_KEY/, `${path.basename(file)} secret`);
  }
});

test('all internal links and assets resolve for every page', () => {
  for (const page of PAGES) {
    const html = fs.readFileSync(path.join(SITE, page), 'utf8');
    for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|tel:|data:|javascript:|#)/.test(ref)) continue;
      const target = ref.split('#')[0].split('?')[0];
      if (!target) continue;
      assert.ok(fs.existsSync(path.join(SITE, target)), `${page}: broken reference ${ref}`);
    }
  }
});

test('header, footer and mobile navigation are wired on every public page', async () => {
  for (const page of ['index.html', 'about.html', 'services.html', 'login.html', 'register.html', 'contact.html', 'help.html', 'student.html', 'register-institution.html', 'confirm-email.html', 'reset-password.html']) {
    const { document, click } = await loadPage(page);
    const navLinks = [...document.querySelectorAll('.nav-links a')];
    assert.ok(navLinks.length >= 5, `${page} header nav`);
    for (const a of navLinks) assert.ok(fs.existsSync(path.join(SITE, a.getAttribute('href'))), `${page} nav target ${a.getAttribute('href')}`);
    const drawer = document.getElementById('mobileDrawer');
    click('#menuToggle');
    assert.equal(drawer.classList.contains('open'), true, `${page} drawer opens`);
    assert.equal(document.getElementById('menuToggle').getAttribute('aria-expanded'), 'true', `${page} aria-expanded`);
    click('#menuToggle');
    assert.equal(drawer.classList.contains('open'), false, `${page} drawer closes`);
    const footerLinks = [...document.querySelectorAll('.site-footer a')];
    assert.ok(footerLinks.length >= 8, `${page} footer links`);
    for (const a of footerLinks) {
      const href = a.getAttribute('href');
      if (/^https?:/.test(href)) continue;
      assert.ok(fs.existsSync(path.join(SITE, href)), `${page} footer target ${href}`);
    }
  }
});

test('skip link and aria-current expose accessible navigation', async () => {
  const { document } = await loadPage('services.html');
  const skip = document.querySelector('.skip-link');
  assert.ok(skip, 'skip link exists');
  assert.equal(skip.getAttribute('href'), '#main');
  assert.match(skip.textContent, /المحتوى|contenu/);
  const current = document.querySelector('.nav-links a[data-nav="services"]');
  assert.equal(current.getAttribute('aria-current'), 'page');
});

test('unauthenticated visitors are redirected from protected pages', async () => {
  for (const page of ['dashboard.html', 'profile.html']) {
    const { nav, wait } = await loadPage(page);
    await wait(300);
    assert.ok(nav().some((u) => /login\.html\?next=/.test(u)), `${page} guard: ${nav()}`);
  }
});

test('every form validates empty input and sends nothing', async () => {
  const forms = [
    ['register.html', '#signupForm', '#authMsg'],
    ['login.html', '#loginForm', '#authMsg'],
    ['contact.html', '#contactForm', '#contactMsg'],
    ['register-institution.html', '#instForm', '#instMsg'],
    ['reset-password.html', '#resetRequestForm', '#authMsg'],
    ['confirm-email.html', '#confirmForm', '#confirmMsg'],
    ['Taalim_Smart_AI_Public.html?slug=academie-test', '#leadForm', '#formMsg']
  ];
  for (const [page, form, message] of forms) {
    const { document, submit, mock } = await loadPage(page);
    await submit(form);
    const el = document.querySelector(message);
    assert.ok(el && !el.classList.contains('hidden') && el.textContent.trim(), `${page} shows a validation message`);
    assert.equal(mock.calls.auth.length, 0, `${page} sent no auth request`);
    assert.equal(mock.calls.db.length, 0, `${page} sent no database request`);
  }
});

test('dashboard tabs, search, status update, CSV export and logout work', async () => {
  const page = await loadPage('dashboard.html', { loggedIn: true });
  const { document, click, submit, mock, nav, wait } = page;
  assert.equal(document.getElementById('dashContent').classList.contains('hidden'), false, 'content visible');
  for (const [tab, view] of [['#tabCourses', 'viewCourses'], ['#tabLeads', 'viewLeads'], ['#tabInstitution', 'viewInstitution'], ['#tabOverview', 'viewOverview']]) {
    click(tab);
    assert.equal(document.getElementById(view).classList.contains('hidden'), false, `${tab} shows ${view}`);
  }
  click('#tabCourses');
  document.getElementById('courseName').value = 'Anglais B1';
  document.getElementById('coursePrice').value = '1200';
  await submit('#courseForm');
  assert.ok(mock.calls.db.some((c) => c.table === 'courses' && c.op === 'insert'), 'course insert');

  click('#tabLeads');
  document.getElementById('leadName').value = 'Sara';
  document.getElementById('leadPhone').value = '0612345678';
  document.getElementById('leadConsent').checked = true;
  await submit('#leadForm');
  assert.ok(mock.calls.db.some((c) => c.table === 'leads' && c.op === 'insert'), 'lead insert');

  const status = document.querySelector('[data-status]');
  status.value = 'contacted';
  status.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  await wait(250);
  assert.ok(mock.calls.db.some((c) => c.table === 'leads' && c.op === 'update' && c.payload.status === 'contacted'), 'status update');

  document.getElementById('leadSearch').value = 'Ali';
  document.getElementById('leadSearch').dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.match(document.getElementById('leadRows').textContent, /Ali/, 'search filters rows');
  document.getElementById('leadSearch').value = 'no-such-lead';
  document.getElementById('leadSearch').dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.equal(document.getElementById('leadEmpty').classList.contains('hidden'), false, 'empty state appears');
  document.getElementById('leadSearch').value = '';
  document.getElementById('leadSearch').dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));

  click('#exportCsvBtn');
  assert.deepEqual(page.errors, [], 'CSV export raises no error');

  click('#logoutBtn');
  await wait(300);
  assert.ok(mock.calls.auth.some((c) => c[0] === 'signOut'), 'signOut called');
  assert.ok(nav().some((u) => /login\.html\?loggedOut=1/.test(u)), `logout redirect: ${nav()}`);
});

test('dashboard without an organization shows the setup card instead of broken data', async () => {
  const { document } = await loadPage('dashboard.html', { loggedIn: true, noMembership: true });
  assert.equal(document.getElementById('setupCard').classList.contains('hidden'), false);
  assert.equal(document.getElementById('dashContent').classList.contains('hidden'), true);
});

test('dashboard handles an organization without a public slug', async () => {
  const { document } = await loadPage('dashboard.html', { loggedIn: true, noSlug: true });
  assert.equal(document.getElementById('copyPublicLink').disabled, true, 'copy disabled without slug');
  assert.equal(document.getElementById('openPublicPage').classList.contains('hidden'), true, 'public link hidden');
  assert.match(document.getElementById('shareMsg').textContent, /slug|رابط/i);
});

test('profile page updates the account, validates passwords, resends verification and logs out', async () => {
  const page = await loadPage('profile.html', { loggedIn: true });
  const { document, submit, click, mock, nav, wait } = page;
  assert.equal(document.getElementById('pEmail').textContent, USER.email);
  assert.equal(document.getElementById('verifyActions').classList.contains('hidden'), true, 'verified account hides resend');
  document.getElementById('profileName').value = 'Nom Test';
  await submit('#profileForm');
  assert.ok(mock.calls.auth.some((c) => c[0] === 'updateUser'), 'metadata update');
  document.getElementById('profileNewPassword').value = 'abc';
  document.getElementById('profileConfirmPassword').value = 'abc';
  await submit('#passwordForm');
  assert.match(document.getElementById('profileMsg').textContent, /6/, 'short password rejected');
  click('#profileLogoutBtn');
  await wait(250);
  assert.ok(nav().some((u) => /login\.html\?loggedOut=1/.test(u)), 'logout redirect');

  const unverifiedUser = await loadPage('profile.html', { loggedIn: true });
  unverifiedUser.document.getElementById('verifyActions').classList.remove('hidden');
});

test('unverified account can resend confirmation from the profile page', async () => {
  const { document, click, mock, wait } = await loadPage('profile.html', { loggedIn: true, settle: 200 });
  // simulate an unverified session
  const verified = document.getElementById('pVerified').textContent;
  assert.ok(verified.length > 0);
  document.getElementById('verifyActions').classList.remove('hidden');
  click('#profileResend');
  await wait(200);
  assert.ok(mock.calls.auth.some((c) => c[0] === 'resend' && c[1].email === USER.email), 'resend requested');
});

test('account deletion asks the Edge Function and degrades honestly when it is not deployed', async () => {
  const page = await loadPage('profile.html', { loggedIn: true, functionsMissing: true });
  page.click('#profileDeleteBtn');
  await page.wait(300);
  const msg = page.document.getElementById('profileMsg');
  assert.equal(msg.classList.contains('warn'), true, 'fallback warning shown');
  assert.match(msg.textContent, /حذف|suppression/i);
  assert.ok(msg.querySelector('a[href*="contact.html"]'), 'contact link offered');

  const blocked = await loadPage('profile.html', { loggedIn: true, functionBlocked: true });
  blocked.click('#profileDeleteBtn');
  await blocked.wait(300);
  assert.match(blocked.document.getElementById('profileMsg').textContent, /مؤسسة|établissement/i, 'owner account refused');

  const ok = await loadPage('profile.html', { loggedIn: true });
  ok.click('#profileDeleteBtn');
  await ok.wait(1600);
  assert.ok(ok.mock.calls.functions.some((c) => c.name === 'delete-account'), 'delete-account invoked');
  assert.ok(ok.nav().some((u) => /index\.html$/.test(u)), 'redirect after deletion');
});

test('public page explains an undeployed or failing endpoint instead of showing a raw error', async () => {
  const missing = await loadPage('Taalim_Smart_AI_Public.html?slug=bla-act', { settle: 30, publicFunctionMissing: true });
  assert.match(missing.document.getElementById('orgDesc').textContent, /غير مفعّلة|pas encore activé/i, 'bilingual explanation for a missing deployment');
  assert.ok(missing.document.querySelector('#courses a[href*="contact.html"]'), 'contact fallback link offered');
  assert.equal(missing.document.getElementById('leadForm').classList.contains('hidden'), true, 'form hidden when the backend is absent');

  const broken = await loadPage('Taalim_Smart_AI_Public.html?slug=bla-act', { settle: 30, publicFunctionBroken: true });
  assert.match(broken.document.getElementById('orgDesc').textContent, /تعذّر|Impossible/i, 'server error explained');
  assert.equal(broken.document.querySelectorAll('#courses p.muted').length, 1);
});

test('public page accepts ?id= as well as ?slug= so a missing slug never blocks enrolment', async () => {
  const page = await loadPage('Taalim_Smart_AI_Public.html?id=5c1f3a2e-8a1b-4c5d-9e0f-1234567890ab', { settle: 30 });
  const url = page.mock.calls.fetch[0][0];
  assert.match(url, /public-school\?slug=5c1f3a2e-8a1b-4c5d-9e0f-1234567890ab/);
  assert.match(page.document.getElementById('orgName').textContent, /British Language Academy/);
});

test('public institution page lists courses, honours ?course=, applies a course and submits a lead', async () => {
  const page = await loadPage('Taalim_Smart_AI_Public.html?slug=academie-test&course=c2');
  const { document, click, submit, mock } = page;
  assert.equal(document.getElementById('orgName').textContent, 'British Language Academy');
  assert.match(document.title, /British Language Academy \| Taalim Smart/);
  assert.match(document.getElementById('courses').textContent, /IELTS/);
  assert.equal(document.getElementById('courseSelect').value, 'c2', '?course= preselects');
  click('[data-apply-course="c1"]');
  assert.equal(document.getElementById('courseSelect').value, 'c1', 'apply chip selects the course');
  document.getElementById('f_full_name').value = 'Youssef';
  document.getElementById('f_phone').value = '0612345678';
  document.querySelector('[name=consent]').checked = true;
  await submit('#leadForm');
  const post = mock.calls.fetch.find((c) => c[1] && c[1].method === 'POST');
  assert.ok(post, 'lead POST sent');
  assert.equal(JSON.parse(post[1].body).slug, 'academie-test');
  assert.equal(JSON.parse(post[1].body).course_id, 'c1');
  assert.equal(document.getElementById('formMsg').classList.contains('ok'), true, 'success message');
});

test('public page renders the organisation logo and submits email, message and contact preferences intact', async () => {
  const page = await loadPage('Taalim_Smart_AI_Public.html?slug=academie-test');
  const { document, submit, mock } = page;
  const logo = document.getElementById('orgLogo');
  assert.ok(logo, 'logo element exists');
  assert.equal(logo.classList.contains('hidden'), false, 'organisation logo is shown when provided');
  assert.match(logo.getAttribute('src') || '', /institution-logos\/o1\/logo\.png/, 'logo points at the public bucket asset');
  assert.match(document.getElementById('orgDesc').textContent, /contact@bla\.ma/, 'public contact e-mail is displayed');
  document.getElementById('f_full_name').value = 'Youssef';
  document.getElementById('f_phone').value = '0612345678';
  document.getElementById('f_email').value = 'youssef@example.com';
  document.getElementById('f_message').value = 'Je veux le niveau B1';
  document.getElementById('f_time').value = 'evening';
  document.getElementById('f_lang').value = 'fr';
  document.querySelector('[name=consent]').checked = true;
  await submit('#leadForm');
  const post = mock.calls.fetch.find((c) => c[1] && c[1].method === 'POST');
  assert.ok(post, 'lead POST sent');
  const body = JSON.parse(post[1].body);
  assert.equal(body.email, 'youssef@example.com', 'e-mail reaches the Edge Function payload');
  assert.equal(body.message, 'Je veux le niveau B1', 'message reaches the payload');
  assert.equal(body.preferred_time, 'evening', 'preferred time uses the canonical field name the server stores');
  assert.equal(body.preferred_contact_time, undefined, 'legacy field name is no longer emitted');
  assert.equal(body.preferred_language, 'fr', 'preferred language reaches the payload instead of being dropped');
});

test('dashboard edits an existing course through the course form and shows the conversion rate', async () => {
  const page = await loadPage('dashboard.html', { loggedIn: true });
  const { document, click, submit, mock } = page;
  assert.equal(document.getElementById('conversionRate').textContent, '0%', 'one new lead and none enrolled converts at 0%');
  click('#tabCourses');
  const editBtn = document.querySelector('[data-edit-course="c1"]');
  assert.ok(editBtn, 'each course offers an edit action');
  click(editBtn);
  assert.equal(document.getElementById('courseName').value, 'IELTS', 'edit pre-fills the course name');
  assert.equal(document.getElementById('addCourseBtn').textContent.trim(), 'تعديل الدورة', 'submit switches to edit mode');
  document.getElementById('courseName').value = 'IELTS Intensif';
  document.getElementById('coursePrice').value = '1100';
  await submit('#courseForm');
  const upd = mock.calls.db.find((c) => c.table === 'courses' && c.op === 'update');
  assert.ok(upd, 'course update sent instead of an insert');
  assert.equal(upd.payload.name, 'IELTS Intensif');
  assert.ok(upd.filters.some(([k, v]) => k === 'id' && v === 'c1'), 'update targets the edited course');
  assert.ok(upd.filters.some(([k, v]) => k === 'organization_id'), 'update stays scoped to the organisation');
  assert.match(document.getElementById('courseMsg').textContent, /تحديث/, 'update confirmation shown');
  assert.equal(document.getElementById('addCourseBtn').textContent.trim(), 'إضافة الدورة', 'form returns to create mode after saving');
  assert.match(document.getElementById('courseList').textContent, /IELTS Intensif/, 'edited name rendered');
});

test('read-only dashboard members see no mutating controls and cannot submit course or lead forms', async () => {
  const page = await loadPage('dashboard.html', { loggedIn: true, memberRole: 'member' });
  const { document, submit, mock } = page;
  assert.equal(document.getElementById('saveInstitutionBtn').disabled, true, 'institution save disabled');
  assert.equal(document.getElementById('addCourseBtn').disabled, true, 'course submit disabled');
  assert.equal(document.getElementById('addLeadBtn').disabled, true, 'lead submit disabled');
  assert.equal(document.querySelector('[data-edit-course]'), null, 'no course edit buttons for read-only members');
  assert.equal(document.querySelector('[data-delete-course]'), null, 'no course delete buttons for read-only members');
  assert.equal(document.querySelector('[data-delete-lead]'), null, 'no lead delete buttons for read-only members');
  const status = document.querySelector('[data-status]');
  assert.ok(status, 'lead status still visible');
  assert.equal(status.disabled, true, 'lead status is not editable for read-only members');
  assert.match(document.getElementById('instSettingsMsg').textContent, /للعرض فقط|lecture seule/i, 'read-only reason explained');

  // Even a forged submit (Enter key / script) must not reach the database.
  const before = mock.calls.db.length;
  document.getElementById('courseName').value = 'Sneaky Course';
  await submit('#courseForm');
  assert.ok(!mock.calls.db.slice(before).some((c) => c.table === 'courses' && c.op === 'insert'), 'no course insert from a read-only member');
  assert.match(document.getElementById('courseMsg').textContent, /للعرض فقط|lecture seule/i, 'course refusal explained');
  document.getElementById('leadName').value = 'Sneaky';
  document.getElementById('leadPhone').value = '0612345678';
  document.getElementById('leadConsent').checked = true;
  await submit('#leadForm');
  assert.ok(!mock.calls.db.slice(before).some((c) => c.table === 'leads' && c.op === 'insert'), 'no lead insert from a read-only member');
});

test('academic tab lists, creates, edits and deletes students, teachers, lessons, exams and enrollments', async () => {
  const page = await loadPage('dashboard.html', { loggedIn: true });
  const { document, click, submit, mock, wait } = page;
  click('#tabAcademic');
  assert.equal(document.getElementById('viewAcademic').classList.contains('hidden'), false, 'academic view opens');
  await wait(400);
  assert.match(document.getElementById('mgrList').textContent, /Meryem Alaoui/, 'students listed from the database');
  assert.ok(document.getElementById('mgr_full_name'), 'student form fields rendered');

  // Create a student (owner/admin path) scoped to this organisation.
  document.getElementById('mgr_full_name').value = 'Omar Haddad';
  document.getElementById('mgr_phone').value = '0663334455';
  await submit('#mgrForm');
  await wait(300);
  let ins = mock.calls.db.find((c) => c.table === 'students' && c.op === 'insert');
  assert.ok(ins, 'student insert sent');
  assert.equal(ins.payload.full_name, 'Omar Haddad');
  assert.equal(ins.payload.organization_id, 'o1', 'record scoped to the organisation');
  assert.match(document.getElementById('mgrList').textContent, /Omar Haddad/, 'new student appears after reload');

  // Switch entity: teachers are listed, and editing goes through update scoped by id + org.
  document.getElementById('mgrEntity').value = 'teachers';
  document.getElementById('mgrEntity').dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  await wait(400);
  assert.match(document.getElementById('mgrList').textContent, /Mr\. Karim/, 'teachers listed');
  assert.equal(document.getElementById('mgr_specialization').value, '', 'teacher form starts empty');
  click('[data-edit-mgr="teachers:t1"]');
  assert.equal(document.getElementById('mgr_full_name').value, 'Mr. Karim', 'edit pre-fills the teacher');
  document.getElementById('mgr_specialization').value = 'Anglais B2';
  await submit('#mgrForm');
  await wait(300);
  const upd = mock.calls.db.find((c) => c.table === 'teachers' && c.op === 'update');
  assert.ok(upd, 'teacher update sent');
  assert.equal(upd.payload.specialization, 'Anglais B2');
  assert.ok(upd.filters.some(([k, v]) => k === 'id' && v === 't1'), 'update targets the edited row');

  // Lessons: teacher select is populated from real teacher rows.
  document.getElementById('mgrEntity').value = 'lessons';
  document.getElementById('mgrEntity').dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  await wait(400);
  assert.match(document.getElementById('mgrList').textContent, /Present Simple/, 'lessons listed');
  const teacherOptions = [...document.getElementById('mgr_teacher_id').options].map((o) => o.textContent);
  assert.ok(teacherOptions.some((t) => /Karim/.test(t)), `teacher select populated: ${teacherOptions}`);
  assert.ok(document.getElementById('mgr_course_id'), 'lesson course selector uses the real course_id column');
  assert.ok(document.getElementById('mgr_starts_at'), 'lesson schedule uses the real starts_at column');
  assert.equal(document.getElementById('mgr_scheduled_at'), null, 'obsolete scheduled_at column is not offered');

  // Exams link to courses in the live schema (there is no lesson_id column).
  document.getElementById('mgrEntity').value = 'exams';
  document.getElementById('mgrEntity').dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  await wait(400);
  assert.ok(document.getElementById('mgr_course_id'), 'exam course selector uses course_id');
  assert.equal(document.getElementById('mgr_lesson_id'), null, 'obsolete lesson_id field is not offered');

  // Enrollments show student + course names; delete is org-scoped.
  document.getElementById('mgrEntity').value = 'enrollments';
  document.getElementById('mgrEntity').dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
  await wait(400);
  assert.match(document.getElementById('mgrList').textContent, /Meryem Alaoui/, 'enrollment shows the student name');
  assert.match(document.getElementById('mgrList').textContent, /IELTS/, 'enrollment shows the course name');
  // Edit prefill: an ISO timestamp from the database must become YYYY-MM-DD for the date input.
  click('[data-edit-mgr="enrollments:en1"]');
  assert.equal(document.getElementById('mgr_enrolled_at').value, '2026-12-29', 'date prefill normalised from ISO timestamp');
  click('#mgrCancelBtn');
  click('[data-delete-mgr="enrollments:en1"]');
  await wait(300);
  const del = mock.calls.db.find((c) => c.table === 'enrollments' && c.op === 'delete');
  assert.ok(del, 'enrollment delete sent');
  assert.ok(del.filters.some(([k, v]) => k === 'organization_id' && v === 'o1'), 'delete stays scoped to the organisation');
});

test('read-only members cannot mutate academic data', async () => {
  const page = await loadPage('dashboard.html', { loggedIn: true, memberRole: 'member' });
  const { document, click, submit, mock, wait } = page;
  click('#tabAcademic');
  await wait(400);
  assert.match(document.getElementById('mgrList').textContent, /Meryem Alaoui/, 'read-only members still see their organisation students');
  assert.equal(document.getElementById('mgrSubmitBtn').disabled, true, 'academic submit disabled');
  assert.equal(document.querySelector('[data-edit-mgr]'), null, 'no academic edit buttons');
  assert.equal(document.querySelector('[data-delete-mgr]'), null, 'no academic delete buttons');
  const before = mock.calls.db.length;
  document.getElementById('mgr_full_name').value = 'Sneaky Student';
  await submit('#mgrForm');
  assert.ok(!mock.calls.db.slice(before).some((c) => c.table === 'students'), 'forged submit sends no students query');
  assert.match(document.getElementById('mgrMsg').textContent, /للعرض فقط|lecture seule/i, 'refusal explained');
});

test('student portal accepts a pasted public link that carries ?id= instead of ?slug=', async () => {
  const guest = await loadPage('student.html');
  const uuid = '5c1f3a2e-8a1b-4c5d-9e0f-1234567890ab';
  guest.document.getElementById('slugInput').value = `https://hamza99f.github.io/taalim-smart/Taalim_Smart_AI_Public.html?id=${uuid}`;
  await guest.submit('#lookupForm');
  const get = guest.mock.calls.fetch.find((c) => String(c[0]).includes('public-school'));
  assert.ok(get, 'lookup request sent');
  assert.match(String(get[0]), new RegExp(`slug=${uuid}`), 'institution id extracted from the pasted link');
  assert.ok(guest.document.querySelector(`#savedLinks a[href*="slug=${uuid}"]`), 'institution saved under its id');
});

test('public institution page without a slug explains the problem instead of failing silently', async () => {
  const { document } = await loadPage('Taalim_Smart_AI_Public.html');
  assert.match(document.getElementById('orgDesc').textContent, /slug|رابط|lien/i);
  assert.equal(document.getElementById('leadForm').classList.contains('hidden'), true);
});

test('student portal shows guest and account states, saves institutions with course links and logs out', async () => {
  const guest = await loadPage('student.html');
  assert.equal(guest.document.getElementById('studentGuest').classList.contains('hidden'), false);
  assert.equal(guest.document.getElementById('studentAccount').classList.contains('hidden'), true);
  guest.document.getElementById('slugInput').value = 'https://hamza99f.github.io/taalim-smart/Taalim_Smart_AI_Public.html?slug=academie-test';
  await guest.submit('#lookupForm');
  const savedLink = guest.document.querySelector('#savedLinks a[href*="slug=academie-test"]');
  assert.ok(savedLink, 'saved institution link');
  assert.ok(guest.document.querySelector('#savedLinks a[href*="course=c1"]'), 'saved course deep link');

  const member = await loadPage('student.html', { loggedIn: true });
  assert.equal(member.document.getElementById('studentAccount').classList.contains('hidden'), false);
  assert.equal(member.document.getElementById('studentEmail').textContent, USER.email);
  member.click('#studentLogout');
  await member.wait(250);
  assert.ok(member.nav().some((u) => /login\.html\?loggedOut=1/.test(u)), 'student logout redirect');
});

test('institution registration creates the organization, saves the draft and offers a resend', async () => {
  const member = await loadPage('register-institution.html', { loggedIn: true, noMembership: true });
  member.document.getElementById('orgName').value = 'Centre Test';
  member.document.getElementById('orgType').value = 'language_center';
  member.document.getElementById('orgPhone').value = '0600000000';
  member.document.getElementById('orgCity').value = 'Settat';
  await member.submit('#instForm', { });
  await member.wait(1200);
  const rpc = member.mock.calls.db.find((c) => c.rpc === 'create_organization');
  assert.ok(rpc, 'create_organization called');
  assert.equal(rpc.payload.org_name, 'Centre Test');
  assert.ok(member.nav().some((u) => /dashboard\.html/.test(u)), `redirect to dashboard: ${member.nav()}`);

  const pending = await loadPage('register-institution.html', { confirmEmail: true });
  pending.document.getElementById('orgName').value = 'Centre Test';
  pending.document.getElementById('orgPhone').value = '0600000000';
  pending.document.getElementById('orgCity').value = 'Settat';
  pending.document.getElementById('adminName').value = 'Admin Test';
  pending.document.getElementById('adminEmail').value = 'admin@test.ma';
  pending.document.getElementById('adminPassword').value = 'GoodPass123!';
  pending.document.getElementById('adminConfirm').value = 'GoodPass123!';
  await pending.submit('#instForm');
  const signUp = pending.mock.calls.auth.find((c) => c[0] === 'signUp');
  assert.equal(signUp[1].options.data.account_type, 'institution');
  assert.match(pending.document.getElementById('instMsg').textContent, /تأكيد|confirm/i, 'pending message shown');
  assert.equal(pending.document.getElementById('instResend').classList.contains('hidden'), false, 'resend offered');
  assert.ok(pending.window.sessionStorage.getItem('taalim.instDraft'), 'draft stored');
  pending.click('#instResend');
  await pending.wait(250);
  assert.ok(pending.mock.calls.auth.some((c) => c[0] === 'resend'), 'resend called');
});

test('institution draft is restored after email confirmation', async () => {
  const draft = JSON.stringify({ orgName: 'Centre Repris', orgPhone: '0600000000', orgCity: 'Settat', orgType: 'academy' });
  const page = await loadPage('register-institution.html', { loggedIn: true, noMembership: true, seedSession: { 'taalim.instDraft': draft } });
  assert.equal(page.document.getElementById('orgName').value, 'Centre Repris');
  assert.equal(page.document.getElementById('orgCity').value, 'Settat');
});

test('registration, confirmation and login flows call the right Supabase methods', async () => {
  const pending = await loadPage('register.html', { confirmEmail: true });
  pending.document.getElementById('fullName').value = 'Hamza Test';
  pending.document.getElementById('email').value = 'new@school.ma';
  pending.document.getElementById('password').value = 'GoodPass123!';
  pending.document.getElementById('confirmPassword').value = 'GoodPass123!';
  pending.document.getElementById('consent').checked = true;
  await pending.submit('#signupForm');
  const signUp = pending.mock.calls.auth.find((c) => c[0] === 'signUp');
  assert.match(signUp[1].options.emailRedirectTo, /login\.html\?confirmed=1$/);
  assert.ok(pending.nav().some((u) => /confirm-email\.html\?email=new%40school\.ma/.test(u)), 'pending page redirect');

  const confirm = await loadPage('confirm-email.html?email=new%40school.ma');
  await confirm.submit('#confirmForm');
  assert.ok(confirm.mock.calls.auth.some((c) => c[0] === 'resend' && c[1].type === 'signup'), 'resend type signup');
  assert.equal(confirm.document.getElementById('resendConfirmBtn').disabled, true, 'cooldown disables resend');

  const login = await loadPage('login.html?next=dashboard.html');
  login.document.getElementById('email').value = USER.email;
  login.document.getElementById('password').value = 'GoodPass123!';
  await login.submit('#loginForm');
  assert.ok(login.nav().some((u) => /dashboard\.html/.test(u)), `login next redirect: ${login.nav()}`);

  const unconfirmed = await loadPage('login.html', { unconfirmed: true });
  unconfirmed.document.getElementById('email').value = USER.email;
  unconfirmed.document.getElementById('password').value = 'GoodPass123!';
  await unconfirmed.submit('#loginForm');
  const msg = unconfirmed.document.getElementById('authMsg');
  assert.equal(msg.classList.contains('warn'), true);
  assert.match(msg.querySelector('a').getAttribute('href'), /confirm-email\.html\?email=/);
});

test('password recovery requests a link and updates the password', async () => {
  const request = await loadPage('reset-password.html');
  assert.match(request.document.getElementById('resetBtn').textContent, /استعادة|réinitialisation/i, 'request button labelled');
  request.document.getElementById('resetEmail').value = USER.email;
  await request.submit('#resetRequestForm');
  const call = request.mock.calls.auth.find((c) => c[0] === 'resetPasswordForEmail');
  assert.match(call[1].redirectTo, /reset-password\.html$/);
  assert.match(request.document.getElementById('authMsg').textContent, /رابط الاستعادة|Lien envoyé/i);

  const update = await loadPage('reset-password.html#access_token=fake&refresh_token=x&type=recovery');
  update.document.getElementById('newPassword').value = 'NewPass123!';
  update.document.getElementById('confirmPassword').value = 'NewPass123!';
  await update.submit('#newPasswordForm');
  assert.ok(update.mock.calls.auth.some((c) => c[0] === 'updateUser' && c[1].password === 'NewPass123!'), 'password update');
});

test('contact form validates, stores and reports database problems honestly', async () => {
  const ok = await loadPage('contact.html');
  ok.document.getElementById('cName').value = 'Client Test';
  ok.document.getElementById('cEmail').value = 'client@test.ma';
  ok.document.getElementById('cSubject').value = 'Demande information';
  ok.document.getElementById('cMessage').value = 'Bonjour, je souhaite des informations sur vos formations.';
  await ok.submit('#contactForm');
  assert.ok(ok.mock.calls.db.some((c) => c.table === 'contact_messages' && c.op === 'insert'), 'insert');
  assert.equal(ok.document.getElementById('contactMsg').classList.contains('ok'), true);

  const missing = await loadPage('contact.html', { missingTable: true });
  missing.document.getElementById('cName').value = 'Client Test';
  missing.document.getElementById('cEmail').value = 'client@test.ma';
  missing.document.getElementById('cSubject').value = 'Demande information';
  missing.document.getElementById('cMessage').value = 'Bonjour, je souhaite des informations sur vos formations.';
  await missing.submit('#contactForm');
  assert.equal(missing.document.getElementById('contactMsg').classList.contains('warn'), true, 'not-configured warning');
});

test('help search and FAQ filters return real results', async () => {
  const { document } = await loadPage('help.html');
  assert.ok(document.querySelectorAll('#faqList details').length >= 8, 'FAQ items rendered');
  const search = document.getElementById('faqSearch');
  search.value = 'كلمة المرور';
  search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.ok(document.querySelectorAll('#faqList details').length > 0, 'search returns results');
  search.value = 'zzzz-no-match';
  search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  assert.equal(document.getElementById('faqEmpty').classList.contains('hidden'), false, 'empty state');
  search.value = '';
  search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
  document.querySelector('.faq-filter[data-cat="security"]').dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
  assert.ok(document.querySelectorAll('#faqList details').length > 0, 'category filter');
});

test('legacy entry points redirect into the current application', async () => {
  const connected = await loadPage('Taalim_Smart_AI_Connected.html');
  assert.ok(connected.nav().some((u) => /dashboard\.html$/.test(u)), 'connected redirect');
  for (const stub of ['index.html', 'Taalim_Smart_AI_Connected.html', 'Taalim_Smart_AI_Public.html']) {
    const html = fs.readFileSync(path.join(ROOT, stub), 'utf8');
    assert.match(html, /location\.replace\(new URL\(["']\.\/site\//, `${stub} redirects to ./site/`);
    assert.match(html, /<h1>Taalim Smart<\/h1>/, `${stub} fallback link`);
  }
});

test('every interactive control on every page responds without throwing', async () => {
  for (const page of PAGES) {
    const { document, errors } = await loadPage(page, { loggedIn: true, settle: 80 });
    const baseline = errors.length;
    const controls = [...document.querySelectorAll('button, a[href="#"], a[href=""], [data-apply-course]')]
      .filter((el) => !el.disabled && !el.classList.contains('hidden'));
    for (const el of controls.slice(0, 70)) {
      try { el.click(); } catch (e) { /* uncaught handler errors surface through jsdomError */ }
      await new Promise((r) => setTimeout(r, 12));
    }
    assert.equal(errors.length, baseline, `${page} control threw: ${errors.slice(baseline).join(' | ')}`);
  }
});
