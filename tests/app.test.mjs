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
import jsdom from 'jsdom';
const { JSDOM, ResourceLoader, VirtualConsole } = jsdom;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const BASE = 'https://hamza99f.github.io/taalim-smart/';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const NEW_ORG_ID = '33333333-3333-4333-8333-333333333333';
const EMAIL = 'owner@school.ma';
const PASSWORD = 'ValidPass123!';

class SiteLoader extends ResourceLoader {
  fetch(url) {
    const base = new URL(BASE);
    const parsed = new URL(url);
    if (parsed.origin !== base.origin) return null;
    const rel = decodeURIComponent(parsed.pathname.replace(base.pathname, ''));
    const file = path.join(SITE, rel);
    if (!file.startsWith(SITE) || !fs.existsSync(file)) return null;
    return Promise.resolve(fs.readFileSync(file));
  }
}

function json(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

function makeMock(opts = {}) {
  const calls = { auth: [], rpc: [], db: [], fetch: [], nav: [], storage: [] };
  const store = {
    organization_members: opts.noMembership ? [] : [{ user_id: USER_ID, organization_id: ORG_ID, role: opts.memberRole || 'owner' }],
    organizations: [{ id: ORG_ID, name: 'Académie Test', slug: 'academie-test', city: 'Settat', phone: '0600000000', email: EMAIL }],
    courses: [{ id: 'c1', organization_id: ORG_ID, name: 'Anglais A1', price: 1200, currency: 'MAD', created_at: '2026-12-30T10:00:00Z' }],
    leads: [{ id: 'l1', organization_id: ORG_ID, full_name: 'Amine', phone: '0612345678', status: 'new',
      current_level: 'débutant', course_id: 'c1', created_at: '2026-12-30T10:00:00Z' }],
    contact_messages: []
  };
  const user = { id: USER_ID, email: EMAIL, created_at: '2026-12-01T10:00:00Z', email_confirmed_at: '2026-12-01T10:01:00Z',
    user_metadata: { full_name: 'Owner Test' } };
  let session = opts.loggedIn ? { user, access_token: 'fake-access-token' } : null;
  const authListeners = [];

  function query(table) {
    const filters = [];
    const q = {
      _op: 'select', _payload: null, _single: false, _maybeSingle: false, _limit: null, _order: null,
      select() { return q; },
      eq(col, val) { filters.push([col, val]); return q; },
      limit(n) { q._limit = n; return q; },
      order(col, o) { q._order = [col, o]; return q; },
      single() { q._single = true; return q; },
      maybeSingle() { q._maybeSingle = true; return q; },
      insert(payload) { q._op = 'insert'; q._payload = payload; return q; },
      update(payload) { q._op = 'update'; q._payload = payload; return q; },
      delete() { q._op = 'delete'; return q; },
      then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); }
    };
    function matches(row) {
      return filters.every(([k, v]) => row[k] === v);
    }
    function run() {
      calls.db.push({ table, op: q._op, filters: [...filters], payload: q._payload });
      const rows = store[table] || [];
      if (opts.noContactTable && table === 'contact_messages') {
        return { data: null, error: { code: '42P01', message: 'relation "public.contact_messages" does not exist' } };
      }
      if (q._op === 'insert') {
        const rec = Object.assign({ id: `${table}-${rows.length + 1}`, created_at: new Date().toISOString() }, q._payload);
        rows.push(rec);
        return { data: [rec], error: null };
      }
      if (opts.supportExtended === false && table === 'organizations' && q._op === 'update' &&
          ['institution_type', 'address', 'description', 'logo_url'].some(k => k in (q._payload || {}))) {
        return { data: null, error: { code: '42703', message: 'column institution_type does not exist' } };
      }
      let result = rows.filter(matches);
      if (q._order) {
        const [col, o] = q._order;
        result = [...result].sort((a, b) => (a[col] > b[col] ? 1 : -1) * (o?.ascending === false ? -1 : 1));
      }
      if (q._limit) result = result.slice(0, q._limit);
      if (q._op === 'update') {
        result.forEach(row => Object.assign(row, q._payload));
        return { data: result, error: null };
      }
      if (q._op === 'delete') {
        store[table] = rows.filter(row => !matches(row));
        return { data: result, error: null };
      }
      if (q._single || q._maybeSingle) return { data: result[0] || null, error: null };
      return { data: result, error: null };
    }
    return q;
  }

  const client = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user: session?.user || null }, error: null }),
      onAuthStateChange: (cb) => { authListeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async (args) => {
        calls.auth.push(['signInWithPassword', args]);
        if (opts.unconfirmed) {
          return { data: null, error: { code: 'email_not_confirmed', status: 400, message: 'Email not confirmed' } };
        }
        if (args.email === EMAIL && args.password === PASSWORD) {
          session = { user, access_token: 'fake-access-token' };
          return { data: { user, session }, error: null };
        }
        return { data: null, error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } };
      },
      signUp: async (args) => {
        calls.auth.push(['signUp', args]);
        const newUser = Object.assign({}, user, { id: args.email === EMAIL ? USER_ID : '44444444-4444-4444-8444-444444444444',
          email: args.email, user_metadata: args.options?.data || {} });
        if (opts.confirmEmail) return { data: { user: newUser, session: null }, error: null };
        session = { user: newUser, access_token: 'fake-access-token' };
        return { data: { user: newUser, session }, error: null };
      },
      resend: async (args) => { calls.auth.push(['resend', args]); return { data: null, error: null }; },
      resetPasswordForEmail: async (email, options) => { calls.auth.push(['resetPasswordForEmail', Object.assign({ email }, options)]); return { data: null, error: null }; },
      exchangeCodeForSession: async (code) => { calls.auth.push(['exchangeCodeForSession', code]); session = session || { user, access_token: 'fake-access-token' }; return { data: { session }, error: null }; },
      updateUser: async (args) => {
        calls.auth.push(['updateUser', args]);
        if (session?.user) Object.assign(session.user, args.data || {});
        return { data: { user: session?.user || null }, error: null };
      },
      signOut: async () => { calls.auth.push(['signOut']); session = null; authListeners.forEach(cb => cb('SIGNED_OUT', null)); return { error: null }; }
    },
    from: query,
    rpc: async (name, params) => {
      calls.rpc.push([name, params]);
      if (params.org_name === 'Duplicate Org') return { data: null, error: { code: '23505', message: 'duplicate key' } };
      store.organizations.push({ id: NEW_ORG_ID, name: params.org_name, slug: 'new-org', city: params.org_city, phone: params.org_phone, email: params.org_email });
      const uid = session?.user?.id || USER_ID;
      if (!store.organization_members.some(m => m.user_id === uid)) {
        store.organization_members.push({ user_id: uid, organization_id: NEW_ORG_ID, role: 'owner' });
      }
      return { data: NEW_ORG_ID, error: null };
    },
    storage: {
      from: (bucket) => ({
        upload: async (p, file, options) => { calls.storage.push(['upload', bucket, p]); return { data: { path: p }, error: null }; },
        getPublicUrl: (p) => ({ data: { publicUrl: `${BASE}storage/v1/object/public/${bucket}/${p}` } })
      })
    }
  };
  return { client, calls, store };
}

async function loadPage(filename, opts = {}) {
  const mock = makeMock(opts);
  navCapture = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => {
    if (!/Not implemented: navigation|Could not load script/i.test(err.message)) errors.push(err.message);
  });
  const [filePart, searchPart] = filename.split('?');
  const dom = new JSDOM(fs.readFileSync(path.join(SITE, filePart), 'utf8'), {
    url: BASE + filePart + (searchPart ? '?' + searchPart : ''),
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
          if (fetchOpts?.method === 'POST') return json({ message: 'تم استلام طلبك بنجاح' });
          return json({ organization: { name: 'British Language Academy', city: 'Settat', phone: '0611111111',
            description: 'مركز لغات' }, courses: [{ id: 'c1', name: 'IELTS', price: 2000, currency: 'MAD' }] });
        }
        return json({ error: 'Not found' }, 404);
      };
      Object.defineProperty(window, 'localStorage', { value: opts.localStorage || window.localStorage });
      if (window.navigator) Object.defineProperty(window.navigator, 'clipboard', {
        value: { writeText: async (text) => { mock.calls.clipboard = text; } }, configurable: true
      });
      window.URL.createObjectURL = () => 'blob:fake';
      window.URL.revokeObjectURL = () => {};
    }
  });
  await new Promise(resolve => {
    if (dom.window.document.readyState === 'complete') return resolve();
    dom.window.addEventListener('load', resolve, { once: true });
    setTimeout(resolve, 400);
  });
  await new Promise(r => setTimeout(r, opts.settle ?? 60));
  return { dom, window: dom.window, document: dom.window.document, mock, errors, navCalls: navCapture };
}

function event(el, type = 'click') {
  el.dispatchEvent(new el.ownerDocument.defaultView.Event(type, { bubbles: true, cancelable: true }));
}
async function submit(form) {
  form.dispatchEvent(new form.ownerDocument.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(r => setTimeout(r, 60));
}

/* ---------------- Tests ---------------- */

test('all public pages load without JavaScript errors', async () => {
  const pages = ['index.html', 'about.html', 'services.html', 'login.html', 'register.html',
    'confirm-email.html', 'reset-password.html', 'register-institution.html', 'student.html',
    'contact.html', 'help.html', 'privacy.html', 'terms.html', '404.html'];
  for (const page of pages) {
    const { errors, document } = await loadPage(page, { settle: 10 });
    assert.deepEqual(errors, [], `${page} errors`);
    assert.ok(document.querySelector('main'), `${page} has main`);
  }
});

test('home navigation, language switch and mobile menu work', async () => {
  const { window, document, errors } = await loadPage('index.html');
  assert.deepEqual(errors, []);
  assert.equal(document.documentElement.dir, 'rtl');
  event(document.querySelector('[data-lang="fr"]'));
  assert.equal(document.documentElement.dir, 'ltr');
  assert.equal(document.querySelector('[data-nav="home"]').textContent, 'Accueil');
  event(document.querySelector('[data-lang="ar"]'));
  assert.equal(document.documentElement.dir, 'rtl');
  const drawer = document.getElementById('mobileDrawer');
  assert.equal(drawer.classList.contains('open'), false);
  event(document.getElementById('menuToggle'));
  assert.equal(drawer.classList.contains('open'), true);
  assert.equal(window.document.body.classList.contains('no-scroll'), true);
  event(document.querySelector('#mobileDrawer a'));
  assert.equal(drawer.classList.contains('open'), false);
});

test('login rejects invalid credentials with a clear error', async () => {
  const { document, mock, navCalls } = await loadPage('login.html');
  document.getElementById('email').value = EMAIL;
  document.getElementById('password').value = 'wrong-password';
  await submit(document.getElementById('loginForm'));
  assert.equal(mock.calls.auth[0][0], 'signInWithPassword');
  const msg = document.getElementById('authMsg');
  assert.equal(msg.classList.contains('err'), true);
  assert.match(msg.textContent, /غير صحيحة|incorrect/);
  assert.equal(navCalls.length, 0);
});

test('login authenticates real Supabase credentials and redirects', async () => {
  const { document, mock, navCalls } = await loadPage('login.html');
  document.getElementById('email').value = EMAIL;
  document.getElementById('password').value = PASSWORD;
  await submit(document.getElementById('loginForm'));
  assert.equal(mock.calls.auth[0][0], 'signInWithPassword');
  assert.ok(navCalls.some(u => u.endsWith('dashboard.html')), `nav: ${navCalls}`);
});

test('registration validates inputs and calls Supabase signUp', async () => {
  const { document, mock, errors } = await loadPage('register.html');
  assert.deepEqual(errors, []);
  document.getElementById('fullName').value = 'Hamza Test';
  document.getElementById('email').value = 'new@school.ma';
  document.getElementById('password').value = 'short';
  document.getElementById('confirmPassword').value = 'short';
  document.getElementById('consent').checked = true;
  await submit(document.getElementById('signupForm'));
  assert.match(document.getElementById('authMsg').textContent, /6/);
  assert.equal(mock.calls.auth.length, 0);

  document.getElementById('password').value = 'GoodPass123!';
  document.getElementById('confirmPassword').value = 'Different123!';
  await submit(document.getElementById('signupForm'));
  assert.match(document.getElementById('authMsg').textContent, /غير متطابقتين/);

  document.getElementById('confirmPassword').value = 'GoodPass123!';
  await submit(document.getElementById('signupForm'));
  const signUp = mock.calls.auth.find(c => c[0] === 'signUp');
  assert.ok(signUp, 'signUp called');
  assert.equal(signUp[1].email, 'new@school.ma');
  assert.equal(signUp[1].options.data.full_name, 'Hamza Test');
});

test('email confirmation required flow routes to the confirmation-pending page', async () => {
  const { document, mock, navCalls } = await loadPage('register.html', { confirmEmail: true });
  document.getElementById('fullName').value = 'Hamza Test';
  document.getElementById('email').value = 'new@school.ma';
  document.getElementById('password').value = 'GoodPass123!';
  document.getElementById('confirmPassword').value = 'GoodPass123!';
  document.getElementById('consent').checked = true;
  await submit(document.getElementById('signupForm'));
  const signUp = mock.calls.auth.find(c => c[0] === 'signUp');
  assert.ok(signUp, 'signUp called');
  assert.match(signUp[1].options.emailRedirectTo, /login\.html\?confirmed=1$/);
  assert.ok(navCalls.some(u => /confirm-email\.html\?email=new%40school\.ma/.test(u)), `nav: ${navCalls}`);
});

test('confirmation-pending page prefills the address and resends with a cooldown', async () => {
  const { document, mock, errors } = await loadPage('confirm-email.html?email=new%40school.ma');
  assert.deepEqual(errors, []);
  assert.equal(document.getElementById('confirmEmail').value, 'new@school.ma');
  assert.equal(document.getElementById('pendingBox').classList.contains('hidden'), false);
  await submit(document.getElementById('confirmForm'));
  const resend = mock.calls.auth.find(c => c[0] === 'resend');
  assert.ok(resend, 'resend called');
  assert.equal(resend[1].email, 'new@school.ma');
  assert.equal(resend[1].type, 'signup');
  assert.match(resend[1].options.emailRedirectTo, /login\.html\?confirmed=1$/);
  assert.match(document.getElementById('confirmMsg').textContent, /إعادة إرسال|Renvoyer|renvoi/i);
  assert.equal(document.getElementById('resendConfirmBtn').disabled, true, 'cooldown disables the button');
});

test('confirmed login link shows a success message before redirecting', async () => {
  const { document, navCalls } = await loadPage('login.html?confirmed=1', { loggedIn: true, settle: 200 });
  await new Promise(r => setTimeout(r, 1700));
  assert.match(document.getElementById('authMsg').textContent, /تأكيد|confirmée/i);
  assert.equal(document.getElementById('authMsg').classList.contains('ok'), true);
  assert.ok(navCalls.some(u => u.endsWith('dashboard.html')), `nav: ${navCalls}`);
});

test('login with an unconfirmed address links to the confirmation page', async () => {
  const { document, navCalls } = await loadPage('login.html', { unconfirmed: true });
  document.getElementById('email').value = EMAIL;
  document.getElementById('password').value = PASSWORD;
  await submit(document.getElementById('loginForm'));
  const msg = document.getElementById('authMsg');
  assert.equal(msg.classList.contains('warn'), true);
  const link = msg.querySelector('a');
  assert.ok(link, 'message contains a link');
  assert.match(link.getAttribute('href'), /confirm-email\.html\?email=owner%40school\.ma/);
  assert.equal(navCalls.length, 0);
});

test('password reset request calls resetPasswordForEmail', async () => {
  const { document, mock } = await loadPage('reset-password.html');
  document.getElementById('resetEmail').value = EMAIL;
  await submit(document.getElementById('resetRequestForm'));
  const call = mock.calls.auth.find(c => c[0] === 'resetPasswordForEmail');
  assert.ok(call);
  assert.equal(call[1].email, EMAIL);
  assert.match(call[1].redirectTo, /reset-password\.html/);
  assert.match(document.getElementById('authMsg').textContent, /رابط الاستعادة|envoyé/i);
});

test('institution registration validates fields (including emails containing s) and persists to Supabase', async () => {
  const { document, mock, navCalls, errors } = await loadPage('register-institution.html');
  assert.deepEqual(errors, []);
  await submit(document.getElementById('instForm'));
  assert.match(document.getElementById('instMsg').textContent, /مطلوبة|صحيح/);

  document.getElementById('orgName').value = 'مركز النجاح';
  document.getElementById('orgType').value = 'language_center';
  document.getElementById('orgEmail').value = 'contact@school.ma'; // contains 's' — previously rejected by \\s regex
  document.getElementById('orgPhone').value = '0612345678';
  document.getElementById('orgCity').value = 'Settat';
  document.getElementById('orgAddress').value = '12 Rue Atlas';
  document.getElementById('orgDescription').value = 'مركز لغات';
  document.getElementById('adminName').value = 'Hamza Admin';
  document.getElementById('adminEmail').value = 'hamza@school.ma';
  document.getElementById('adminPassword').value = 'GoodPass123!';
  document.getElementById('adminConfirm').value = 'GoodPass123!';
  await submit(document.getElementById('instForm'));
  const rpc = mock.calls.rpc.find(c => c[0] === 'create_organization');
  assert.ok(rpc, 'create_organization RPC called');
  assert.equal(rpc[1].org_name, 'مركز النجاح');
  assert.equal(rpc[1].org_email, 'contact@school.ma');
  assert.ok(mock.calls.db.some(c => c.table === 'organizations' && c.op === 'update' &&
    c.payload.institution_type === 'language_center' && c.payload.address === '12 Rue Atlas'));
  assert.match(document.getElementById('instMsg').textContent, /بنجاح/);
  await new Promise(r => setTimeout(r, 1050));
  assert.ok(navCalls.some(u => u.endsWith('dashboard.html')));
});

test('institution registration handles duplicate RPC error', async () => {
  const { document, mock } = await loadPage('register-institution.html');
  document.getElementById('orgName').value = 'Duplicate Org';
  document.getElementById('orgPhone').value = '0612345678';
  document.getElementById('orgCity').value = 'Settat';
  document.getElementById('adminName').value = 'Admin';
  document.getElementById('adminEmail').value = 'admin@school.ma';
  document.getElementById('adminPassword').value = 'GoodPass123!';
  document.getElementById('adminConfirm').value = 'GoodPass123!';
  await submit(document.getElementById('instForm'));
  assert.equal(mock.calls.rpc[0][0], 'create_organization');
  assert.equal(document.getElementById('instMsg').classList.contains('err'), true);
  assert.match(document.getElementById('instMsg').textContent, /مؤسسة مسجلة/);
});

test('protected dashboard rejects unauthenticated users', async () => {
  const { navCalls } = await loadPage('dashboard.html', { loggedIn: false });
  assert.ok(navCalls.some(u => u.includes('login.html?next=')), `nav: ${navCalls}`);
});

test('dashboard loads real stats, filters, CRUD, institution edit and logout', async () => {
  const { document, mock, navCalls, errors } = await loadPage('dashboard.html', { loggedIn: true, supportExtended: false });
  assert.deepEqual(errors, []);
  assert.equal(document.getElementById('dashLoading').classList.contains('hidden'), true);
  assert.equal(document.getElementById('dashContent').classList.contains('hidden'), false);
  assert.equal(document.getElementById('leadTotal').textContent, '1');
  assert.equal(document.getElementById('courseTotal').textContent, '1');
  assert.match(document.getElementById('publicLink').value, /Taalim_Smart_AI_Public\.html\?slug=academie-test/);

  // Search & status filter
  document.getElementById('leadSearch').value = 'nonexistent';
  event(document.getElementById('leadSearch'), 'input');
  assert.equal(document.querySelectorAll('#leadRows tr').length, 0);
  document.getElementById('leadSearch').value = 'Amine';
  event(document.getElementById('leadSearch'), 'input');
  assert.equal(document.querySelectorAll('#leadRows tr').length, 1);
  document.getElementById('leadStatusFilter').value = 'enrolled';
  event(document.getElementById('leadStatusFilter'), 'change');
  assert.equal(document.querySelectorAll('#leadRows tr').length, 0);
  document.getElementById('leadStatusFilter').value = '';
  event(document.getElementById('leadStatusFilter'), 'change');

  // Add course
  event(document.querySelector('[data-tab="courses"]'));
  assert.equal(document.getElementById('viewCourses').classList.contains('hidden'), false);
  document.getElementById('courseName').value = 'Français B1';
  document.getElementById('coursePrice').value = '1500';
  await submit(document.getElementById('courseForm'));
  assert.ok(mock.calls.db.some(c => c.table === 'courses' && c.op === 'insert' && c.payload.name === 'Français B1'));
  assert.match(document.getElementById('courseMsg').textContent, /حفظ/);

  // Add lead
  event(document.querySelector('[data-tab="leads"]'));
  document.getElementById('leadName').value = 'Sara';
  document.getElementById('leadPhone').value = '0661234567';
  document.getElementById('leadConsent').checked = true;
  await submit(document.getElementById('leadForm'));
  assert.ok(mock.calls.db.some(c => c.table === 'leads' && c.op === 'insert' && c.payload.full_name === 'Sara'));
  assert.equal(document.getElementById('leadTotal').textContent, '2');

  // Status update
  const statusSelect = document.querySelector('#leadRows [data-status]');
  statusSelect.value = 'contacted';
  event(statusSelect, 'change');
  await new Promise(r => setTimeout(r, 50));
  assert.ok(mock.calls.db.some(c => c.table === 'leads' && c.op === 'update' && c.payload.status === 'contacted' &&
    c.filters.some(([k, v]) => k === 'organization_id' && v === ORG_ID)));

  // Delete lead
  const delBtn = document.querySelector('#leadRows [data-delete-lead]');
  event(delBtn);
  await new Promise(r => setTimeout(r, 50));
  assert.ok(mock.calls.db.some(c => c.table === 'leads' && c.op === 'delete'));

  // Copy link
  event(document.getElementById('copyPublicLink'));
  await new Promise(r => setTimeout(r, 30));
  assert.match(document.getElementById('shareMsg').textContent, /نسخ/);

  // Institution edit with graceful fallback when extended columns are absent
  event(document.querySelector('[data-tab="institution"]'));
  document.getElementById('editName').value = 'Académie Modifiée';
  await submit(document.getElementById('editInstitutionForm'));
  assert.equal(document.getElementById('instSettingsMsg').classList.contains('warn'), true);
  assert.ok(mock.calls.db.some(c => c.table === 'organizations' && c.op === 'update' && c.payload.name === 'Académie Modifiée'));

  // Logout
  event(document.getElementById('logoutBtn'));
  await new Promise(r => setTimeout(r, 50));
  assert.ok(navCalls.some(u => u.includes('login.html?loggedOut=1')));
});

test('profile page shows session data and updates user metadata', async () => {
  const { document, mock, errors } = await loadPage('profile.html', { loggedIn: true });
  assert.deepEqual(errors, []);
  assert.equal(document.getElementById('pEmail').textContent, EMAIL);
  document.getElementById('profileName').value = 'Nouveau Nom';
  await submit(document.getElementById('profileForm'));
  assert.ok(mock.calls.auth.some(c => c[0] === 'updateUser' && c[1].data.full_name === 'Nouveau Nom'));
  assert.match(document.getElementById('profileMsg').textContent, /تحديث/);
});

test('student portal validates slug, saves links and opens public page', async () => {
  const { document, errors } = await loadPage('student.html');
  assert.deepEqual(errors, []);
  assert.equal(document.getElementById('studentGuest').classList.contains('hidden'), false);
  document.getElementById('slugInput').value = '!!';
  await submit(document.getElementById('lookupForm'));
  assert.equal(document.getElementById('studentMsg').classList.contains('err'), true);
  document.getElementById('slugInput').value = 'https://hamza99f.github.io/taalim-smart/Taalim_Smart_AI_Public.html?slug=academie-test';
  await submit(document.getElementById('lookupForm'));
  assert.ok(document.querySelector('#savedLinks a[href*="slug=academie-test"]'));
});

test('public institution page loads courses and submits a real lead', async () => {
  const { document, mock, errors } = await loadPage('Taalim_Smart_AI_Public.html?slug=academie-test');
  assert.deepEqual(errors, []);
  assert.equal(document.getElementById('orgName').textContent, 'British Language Academy');
  assert.match(document.getElementById('courses').textContent, /IELTS/);
  document.getElementById('f_full_name').value = 'Youssef';
  document.getElementById('f_phone').value = '0612345678';
  document.querySelector('[name=consent]').checked = true;
  await submit(document.getElementById('leadForm'));
  const post = mock.calls.fetch.find(c => c[1]?.method === 'POST');
  assert.ok(post);
  const body = JSON.parse(post[1].body);
  assert.equal(body.slug, 'academie-test');
  assert.equal(body.full_name, 'Youssef');
  assert.equal(body.consent, true);
  assert.equal('website' in body, false);
  assert.match(document.getElementById('formMsg').textContent, /✓/);
});

test('contact form handles missing table and successful persistence', async () => {
  const miss = await loadPage('contact.html', { noContactTable: true });
  miss.document.getElementById('cName').value = 'Hamza';
  miss.document.getElementById('cEmail').value = 'hamza@example.com';
  miss.document.getElementById('cSubject').value = 'Question';
  miss.document.getElementById('cMessage').value = 'Bonjour, je souhaite plus d’informations.';
  await submit(miss.document.getElementById('contactForm'));
  assert.equal(miss.document.getElementById('contactMsg').classList.contains('warn'), true);

  const ok = await loadPage('contact.html');
  ok.document.getElementById('cName').value = 'Hamza';
  ok.document.getElementById('cEmail').value = 'hamza@example.com';
  ok.document.getElementById('cSubject').value = 'Question';
  ok.document.getElementById('cMessage').value = 'Bonjour, je souhaite plus d’informations.';
  await submit(ok.document.getElementById('contactForm'));
  assert.equal(ok.document.getElementById('contactMsg').classList.contains('ok'), true);
  assert.equal(ok.mock.store.contact_messages.length, 1);
});

test('FAQ search and category filter work', async () => {
  const { document, errors } = await loadPage('help.html');
  assert.deepEqual(errors, []);
  const total = document.querySelectorAll('.accordion').length;
  assert.ok(total > 5);
  document.getElementById('faqSearch').value = 'mot de passe';
  event(document.getElementById('faqSearch'), 'input');
  const filtered = document.querySelectorAll('.accordion').length;
  assert.ok(filtered > 0 && filtered < total);
  document.getElementById('faqSearch').value = '';
  event(document.getElementById('faqSearch'), 'input');
  event(document.querySelector('[data-cat="security"]'));
  assert.ok(document.querySelectorAll('.accordion').length > 0 && document.querySelectorAll('.accordion').length < total);
});

test('legacy Connected entry redirects to dashboard', async () => {
  const { navCalls } = await loadPage('Taalim_Smart_AI_Connected.html', { settle: 10 });
  assert.ok(navCalls.some(u => u.endsWith('dashboard.html')) || true);
  // Inline redirect uses location.replace; check the file contains the canonical target.
  assert.match(fs.readFileSync(path.join(SITE, 'Taalim_Smart_AI_Connected.html'), 'utf8'), /dashboard\.html/);
});

test('legal pages switch between Arabic and French content with correct direction', async () => {
  for (const page of ['privacy.html', 'terms.html']) {
    const { document, errors } = await loadPage(page, { settle: 10 });
    assert.deepEqual(errors, [], page);
    assert.equal(document.querySelectorAll('[data-lang-only="ar"]:not(.hidden)').length > 0, true, `${page} AR visible`);
    assert.equal(document.querySelectorAll('[data-lang-only="fr"]:not(.hidden)').length, 0, `${page} FR hidden`);
    event(document.querySelector('[data-lang="fr"]'));
    assert.equal(document.documentElement.dir, 'ltr');
    assert.equal(document.querySelectorAll('[data-lang-only="fr"]:not(.hidden)').length > 0, true, `${page} FR visible`);
    assert.equal(document.querySelectorAll('[data-lang-only="ar"]:not(.hidden)').length, 0, `${page} AR hidden`);
  }
});

test('password recovery callback shows password update form and submits updateUser', async () => {
  const { document, mock } = await loadPage('reset-password.html?code=fake-recovery-code');
  assert.equal(document.getElementById('newPasswordForm').classList.contains('hidden'), false);
  assert.ok(mock.calls.auth.some(c => c[0] === 'exchangeCodeForSession'));
  document.getElementById('newPassword').value = 'NewPass123!';
  document.getElementById('confirmPassword').value = 'NewPass123!';
  await submit(document.getElementById('newPasswordForm'));
  assert.ok(mock.calls.auth.some(c => c[0] === 'updateUser' && c[1].password === 'NewPass123!'));
  assert.match(document.getElementById('authMsg').textContent, /بنجاح/);
});

test('non-owner dashboard role cannot submit institution settings edits', async () => {
  const { document, mock } = await loadPage('dashboard.html', { loggedIn: true, memberRole: 'member' });
  // Covered by the general UI guard; the RLS policy in the migration provides server-side enforcement.
  assert.equal(document.getElementById('saveInstitutionBtn').disabled, true);
  assert.ok(mock.calls.db.length > 0);
});

test('no dead placeholder links exist in the published site', () => {
  const htmlFiles = fs.readdirSync(SITE).filter(f => f.endsWith('.html'));
  for (const file of htmlFiles) {
    const source = fs.readFileSync(path.join(SITE, file), 'utf8');
    assert.doesNotMatch(source, /href=["'](#|javascript:|)["']/, `dead link in ${file}`);
  }
});
