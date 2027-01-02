/**
 * Android (Capacitor) audit suite.
 *
 * Verifies the committed native project, the generated store assets, the signing/CI configuration
 * (no secrets committed) and the behaviour of site/assets/js/native.js in a real DOM with mocked
 * Capacitor plugins: back button, deep links, offline banner, external links, splash/status bar.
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
const ANDROID = path.join(ROOT, 'android');
const BASE = 'https://hamza99f.github.io/taalim-smart/';
const APP_ID = 'com.hamza99f.taalimsmart';

const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');
const exists = (...parts) => fs.existsSync(path.join(...parts));
const pngSize = (file) => {
  const buf = fs.readFileSync(file);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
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

function makeSupabase() {
  const calls = [];
  const session = { user: { id: 'u1', email: 'owner@school.ma', user_metadata: {} }, access_token: 'x' };
  const handler = {
    getSession: async () => ({ data: { session: null } }),
    getUser: async () => ({ data: { user: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    setSession: async (args) => { calls.push(['setSession', args]); return { data: { session }, error: null }; },
    exchangeCodeForSession: async (code) => { calls.push(['exchangeCodeForSession', code]); return { data: { session }, error: null }; },
    signInWithPassword: async () => ({ data: null, error: { message: 'no' } }),
    signUp: async () => ({ data: null, error: { message: 'no' } }),
    resend: async () => ({ data: {}, error: null }),
    resetPasswordForEmail: async () => ({ data: {}, error: null }),
    updateUser: async () => ({ data: {}, error: null }),
    signOut: async () => ({ error: null })
  };
  const table = () => {
    const q = {
      select() { return q; }, eq() { return q; }, limit() { return q; }, order() { return q; },
      single() { return q; }, maybeSingle() { return q; },
      then(resolve) { return Promise.resolve({ data: null, error: null }).then(resolve); }
    };
    return q;
  };
  return {
    calls,
    client: {
      auth: handler,
      from: table,
      rpc: async () => ({ data: null, error: null }),
      storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) }
    }
  };
}

function nativePlugins(overrides = {}) {
  const calls = [];
  const listeners = {};
  const netListeners = [];
  const record = (name) => (...args) => { calls.push([name, ...args]); return Promise.resolve({}); };
  const plugins = {
    App: {
      addListener: (event, cb) => { calls.push(['App.addListener', event]); (listeners[event] = listeners[event] || []).push(cb); return Promise.resolve(); },
      canGoBack: async () => ({ canGoBack: overrides.canGoBack === true }),
      minimizeApp: async () => { calls.push(['App.minimizeApp']); },
      exitApp: async () => { calls.push(['App.exitApp']); },
      getLaunchUrl: async () => ({ url: overrides.launchUrl || null })
    },
    SplashScreen: { hide: record('SplashScreen.hide'), show: record('SplashScreen.show') },
    StatusBar: { setStyle: record('StatusBar.setStyle'), setBackgroundColor: record('StatusBar.setBackgroundColor'), setOverlaysWebView: record('StatusBar.setOverlaysWebView') },
    Network: { getStatus: async () => ({ connected: overrides.connected !== false }), addListener: (event, cb) => { calls.push(['Network.addListener', event]); netListeners.push(cb); return Promise.resolve(); } },
    Browser: { open: record('Browser.open'), close: record('Browser.close') }
  };
  return { plugins, calls, listeners, netListeners };
}

async function loadNativePage(opts = {}) {
  navCapture = [];
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => {
    if (!/Not implemented: navigation|Could not load script|Not implemented: HTMLFormElement/i.test(err.message)) errors.push(err.message);
  });
  const supabase = makeSupabase();
  const native = nativePlugins(opts);
  const page = opts.page || 'login.html';
  const html = read(SITE, page);
  const dom = new JSDOM(html, {
    url: BASE + page,
    runScripts: 'dangerously',
    resources: new SiteLoader(),
    virtualConsole,
    beforeParse(window) {
      window.supabase = { createClient: () => supabase.client };
      window.__supabaseReady = Promise.resolve(window.supabase);
      if (opts.native !== false) {
        window.Capacitor = {
          isNativePlatform: () => true,
          getPlatform: () => 'android',
          Plugins: native.plugins
        };
      }
      window.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
      window.URL.createObjectURL = () => 'blob:x';
      window.URL.revokeObjectURL = () => {};
    }
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') return resolve();
    dom.window.addEventListener('load', resolve, { once: true });
    setTimeout(resolve, 500);
  });
  await new Promise((r) => setTimeout(r, opts.settle ?? 150));
  return { dom, window: dom.window, document: dom.window.document, supabase, native, errors, nav: () => [...navCapture] };
}

/* ------------------------------- Project files ------------------------------- */

test('Capacitor configuration matches the published app identity', () => {
  const cfg = JSON.parse(read(ROOT, 'capacitor.config.json'));
  assert.equal(cfg.appId, APP_ID);
  assert.equal(cfg.appName, 'Taalim Smart');
  assert.equal(cfg.webDir, 'site');
  assert.equal(cfg.android.allowMixedContent, false);
  assert.equal(cfg.plugins.SplashScreen.launchAutoHide, true);
  assert.equal(cfg.plugins.SplashScreen.backgroundColor, '#14213D');
  assert.equal(cfg.plugins.StatusBar.style, 'LIGHT');
  assert.equal(cfg.server.androidScheme, 'https');
});

test('Android manifest is secure, RTL aware and registers the auth deep link', () => {
  const manifest = read(ANDROID, 'app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:label="@string\/app_name"/);
  assert.match(manifest, /android:supportsRtl="true"/);
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(manifest, /android\.permission\.ACCESS_NETWORK_STATE/);
  assert.match(manifest, /android:name="\.MainActivity"[\s\S]*android:exported="true"/);
  assert.match(manifest, /android:launchMode="singleTask"/);
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
  assert.match(manifest, /android:scheme="@string\/custom_url_scheme"/);
  assert.match(manifest, /android:host="auth-callback"/);
  assert.match(manifest, /android.intent.category.BROWSABLE/);
  // No dangerous permissions are requested.
  for (const permission of ['CAMERA', 'ACCESS_FINE_LOCATION', 'READ_CONTACTS', 'READ_EXTERNAL_STORAGE', 'RECORD_AUDIO']) {
    assert.doesNotMatch(manifest, new RegExp(`android.permission.${permission}`), `${permission} must not be requested`);
  }
});

test('Android resources use the Taalim Smart brand and a valid splash theme', () => {
  const strings = read(ANDROID, 'app/src/main/res/values/strings.xml');
  assert.match(strings, /<string name="app_name">Taalim Smart<\/string>/);
  assert.match(strings, /<string name="custom_url_scheme">com\.hamza99f\.taalimsmart<\/string>/);
  const styles = read(ANDROID, 'app/src/main/res/values/styles.xml');
  assert.match(styles, /windowSplashScreenBackground/);
  assert.match(styles, /postSplashScreenTheme/);
  const colors = read(ANDROID, 'app/src/main/res/values/colors.xml');
  assert.match(colors, /colorPrimary">#14213D</);
  const security = read(ANDROID, 'app/src/main/res/xml/network_security_config.xml');
  assert.match(security, /cleartextTrafficPermitted="false"/);
  const main = read(ANDROID, 'app/src/main/java/com/hamza99f/taalimsmart/MainActivity.java');
  assert.match(main, new RegExp(`package ${APP_ID};`));
  assert.match(main, /extends BridgeActivity/);
});

test('Gradle project pins the app id, versioning and secret-only signing', () => {
  const gradle = read(ANDROID, 'app/build.gradle');
  assert.match(gradle, new RegExp(`applicationId "${APP_ID}"`));
  assert.match(gradle, /versionCode taalimVersionCode/);
  assert.match(gradle, /versionName taalimVersionName/);
  assert.match(gradle, /System\.getenv\("ANDROID_VERSION_CODE"\)/);
  assert.match(gradle, /System\.getenv\("ANDROID_KEYSTORE_PATH"\)/);
  assert.match(gradle, /System\.getenv\("ANDROID_KEYSTORE_PASSWORD"\)/);
  assert.doesNotMatch(gradle, /storePassword\s+["'][^"']+["']/, 'no keystore password may be hard-coded');
  assert.doesNotMatch(gradle, /keyPassword\s+["'][^"']+["']/, 'no key password may be hard-coded');
  const variables = read(ANDROID, 'variables.gradle');
  assert.match(variables, /compileSdkVersion = 36/);
  assert.match(variables, /targetSdkVersion = 36/);
  assert.match(variables, /minSdkVersion = 24/);
  assert.ok(exists(ANDROID, 'gradlew'), 'gradle wrapper script');
  assert.ok(exists(ANDROID, 'gradle/wrapper/gradle-wrapper.jar'), 'gradle wrapper jar');
  assert.ok(exists(ANDROID, 'gradle/wrapper/gradle-wrapper.properties'), 'gradle wrapper properties');
});

test('no signing material or secret is committed to the repository', () => {
  const forbidden = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', 'build', '.gradle'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(jks|keystore|p12|pepk)$/i.test(entry.name) || /^keystore\.properties$/i.test(entry.name)) forbidden.push(full);
    }
  };
  walk(ROOT);
  assert.deepEqual(forbidden, [], 'keystore files must never be committed');
  const ignore = read(ROOT, '.gitignore');
  for (const pattern of ['*.jks', '*.keystore', 'android/keystore.properties', 'android/app/src/main/assets/public/']) {
    assert.ok(ignore.includes(pattern), `.gitignore must contain ${pattern}`);
  }
  const clientFiles = fs.readdirSync(path.join(SITE, 'assets/js'));
  for (const file of clientFiles.filter((f) => f.endsWith('.js'))) {
    const src = read(SITE, 'assets/js', file);
    assert.doesNotMatch(src, /service_role|sb_secret_[A-Za-z0-9]|ANDROID_KEYSTORE_PASSWORD/, `${file} must not contain secrets`);
  }
});

test('launcher icons, adaptive icons and splash screens exist at every density', () => {
  const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const [density, size] of Object.entries(densities)) {
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const target = path.join(ANDROID, 'app/src/main/res', `mipmap-${density}`, file);
      assert.ok(fs.existsSync(target), `${density}/${file} missing`);
      assert.deepEqual(pngSize(target), { width: size, height: size }, `${density}/${file} size`);
    }
    const fg = path.join(ANDROID, 'app/src/main/res', `mipmap-${density}`, 'ic_launcher_foreground.png');
    const expected = Math.round(108 * { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }[density]);
    assert.deepEqual(pngSize(fg), { width: expected, height: expected }, `${density} adaptive foreground`);
    for (const orientation of ['port', 'land']) {
      const splash = path.join(ANDROID, 'app/src/main/res', `drawable-${orientation}-${density}`, 'splash.png');
      assert.ok(fs.existsSync(splash), `${orientation}-${density} splash missing`);
      const size = pngSize(splash);
      assert.ok(size.width >= 300 && size.height >= 300, `${orientation}-${density} splash dimensions`);
    }
  }
  assert.deepEqual(pngSize(path.join(ROOT, 'store/play/icon-512.png')), { width: 512, height: 512 });
  assert.deepEqual(pngSize(path.join(ROOT, 'store/play/feature-graphic-1024x500.png')), { width: 1024, height: 500 });
});

test('release APK collection handles the unsigned Gradle output name', () => {
  const wf = read(ROOT, '.github/workflows/build-android.yml');
  assert.ok(wf.includes('apk/release/*.apk'), 'release apk located by glob');
  assert.ok(wf.includes('*unsigned*) SUFFIX="release-unsigned"'), 'unsigned apk named honestly');
  assert.ok(!wf.includes('cp android/app/build/outputs/apk/release/app-release.apk'), 'no hard-coded signed output path');
});

test('CI workflow builds, verifies and publishes signed-capable Android artifacts', () => {
  const workflow = read(ROOT, '.github/workflows/build-android.yml');
  assert.match(workflow, /npm ci/);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npx cap sync android/);
  assert.match(workflow, /assembleDebug assembleRelease bundleRelease/);
  assert.match(workflow, /apksigner["']?\s+verify/);
  assert.match(workflow, /secrets\.ANDROID_KEYSTORE_BASE64/);
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /permissions:\s*\n\s*contents: write/);
  assert.doesNotMatch(workflow, /ANDROID_KEYSTORE_BASE64:\s*[A-Za-z0-9+/=]{40,}/, 'keystore must not be inlined');
});

/* ------------------------------- Native runtime ------------------------------- */

test('native.js is a safe no-op in a normal browser', async () => {
  const page = await loadNativePage({ native: false });
  assert.deepEqual(page.errors, []);
  assert.equal(page.document.documentElement.classList.contains('web-app'), true);
  assert.equal(typeof page.window.TaalimNative.handleDeepLink, 'function');
  page.window.dispatchEvent(new page.window.Event('offline'));
  assert.equal(page.document.getElementById('nativeOffline').classList.contains('hidden'), false);
  page.window.dispatchEvent(new page.window.Event('online'));
  assert.equal(page.document.getElementById('nativeOffline').classList.contains('hidden'), true);
});

test('native boot stylises the status bar, hides the splash and subscribes to App/Network', async () => {
  const page = await loadNativePage();
  assert.deepEqual(page.errors, []);
  assert.equal(page.document.documentElement.classList.contains('native-app'), true);
  const called = (name) => page.native.calls.some((c) => c[0] === name);
  assert.ok(called('StatusBar.setStyle'), 'status bar style');
  assert.ok(called('StatusBar.setBackgroundColor'), 'status bar colour');
  await new Promise((r) => setTimeout(r, 600));
  assert.ok(called('SplashScreen.hide'), 'splash hidden');
  assert.ok(page.native.calls.some((c) => c[0] === 'App.addListener' && c[1] === 'backButton'), 'back button listener');
  assert.ok(page.native.calls.some((c) => c[0] === 'App.addListener' && c[1] === 'appUrlOpen'), 'deep link listener');
  assert.ok(page.native.calls.some((c) => c[0] === 'Network.addListener'), 'network listener');
});

test('hardware back closes the drawer first, then navigates, then minimises', async () => {
  const page = await loadNativePage();
  const drawer = page.document.getElementById('mobileDrawer');
  page.document.getElementById('menuToggle').dispatchEvent(new page.window.Event('click', { bubbles: true }));
  assert.equal(drawer.classList.contains('open'), true);
  await page.window.TaalimNative.handleBack();
  assert.equal(drawer.classList.contains('open'), false, 'drawer closed by back');
  assert.equal(page.native.calls.some((c) => c[0] === 'App.minimizeApp'), false, 'app not minimised while closing the drawer');

  await page.window.TaalimNative.handleBack(); // canGoBack = false in the mock
  assert.ok(page.native.calls.some((c) => c[0] === 'App.minimizeApp'), 'app minimised at the root screen');

  const withHistory = await loadNativePage({ canGoBack: true });
  let wentBack = false;
  withHistory.window.history.back = () => { wentBack = true; };
  await withHistory.window.TaalimNative.handleBack();
  assert.equal(wentBack, true, 'history.back used when the WebView can go back');
});

test('email confirmation deep link creates a session and lands on the login banner', async () => {
  const page = await loadNativePage();
  await page.window.TaalimNative.handleDeepLink(`${APP_ID}://auth-callback#access_token=tok&refresh_token=ref&expires_in=3600&token_type=bearer&type=signup`);
  const setSession = page.supabase.calls.find((c) => c[0] === 'setSession');
  assert.ok(setSession, 'setSession called with the deep link tokens');
  assert.equal(setSession[1].access_token, 'tok');
  assert.equal(setSession[1].refresh_token, 'ref');
  assert.ok(page.nav().some((u) => /login\.html\?confirmed=1$/.test(u)), `navigation: ${page.nav()}`);
});

test('password recovery deep link opens the password update screen', async () => {
  const page = await loadNativePage();
  await page.window.TaalimNative.handleDeepLink(`${APP_ID}://auth-callback#access_token=tok&refresh_token=ref&type=recovery`);
  assert.ok(page.nav().some((u) => /reset-password\.html\?recovery=1$/.test(u)), `navigation: ${page.nav()}`);
});

test('deep link errors and PKCE codes are handled without crashing', async () => {
  const errorPage = await loadNativePage();
  await errorPage.window.TaalimNative.handleDeepLink(`${APP_ID}://auth-callback#error_description=Email+link+is+invalid+or+has+expired`);
  assert.deepEqual(errorPage.errors, []);
  assert.ok(errorPage.document.getElementById('toastStack').textContent.includes('expired'), 'expired link surfaced to the user');

  const codePage = await loadNativePage();
  await codePage.window.TaalimNative.handleDeepLink(`${APP_ID}://auth-callback?code=abc123`);
  const exchange = codePage.supabase.calls.find((c) => c[0] === 'exchangeCodeForSession');
  assert.ok(exchange, 'PKCE code exchanged');
  assert.equal(exchange[1], 'abc123');
});

test('external links open in the in-app browser while internal links stay in the WebView', async () => {
  const page = await loadNativePage({ page: 'contact.html' });
  const external = page.document.querySelector('a[href^="https://"]');
  assert.ok(external, 'a page link with an absolute URL exists');
  external.dispatchEvent(new page.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const opened = page.native.calls.find((c) => c[0] === 'Browser.open');
  assert.ok(opened, 'Browser.open used for external link');
  assert.match(opened[1].url, /^https:\/\//);

  page.native.calls.length = 0;
  page.document.querySelector('.nav-links a[href="about.html"]').dispatchEvent(new page.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(page.native.calls.some((c) => c[0] === 'Browser.open'), false, 'internal navigation untouched');
});

test('release signing is env-only: decoded keystore is 0600, certificates are printed, secrets are never echoed', () => {
  const wf = read(ROOT, '.github', 'workflows', 'build-android.yml');
  assert.match(wf, /chmod 600/, 'decoded keystore file is owner-only');
  assert.match(wf, /apksigner" verify --print-certs/, 'release certificate fingerprints are printed for verification');
  assert.match(wf, /Release signing:/, 'the release notes always state signing on/off honestly');
  assert.doesNotMatch(wf, /set -x/, 'shell tracing (which would leak secret values) is never enabled');
  // Secret values may only be written into $GITHUB_ENV (masked by GitHub in logs) — never to stdout.
  const withoutEnvBlock = wf.replace(/\{[\s\S]*?\} >> "\$GITHUB_ENV"/, '');
  assert.doesNotMatch(withoutEnvBlock, /echo[^\n]*\$(KEYSTORE_PASSWORD|KEYSTORE_BASE64|KEY_PASSWORD)/, 'secret values are never echoed outside the GITHUB_ENV block');
  const gradle = read(ANDROID, 'app', 'build.gradle');
  assert.match(gradle, /storeFile file\(System\.getenv\("ANDROID_KEYSTORE_PATH"\)\)/, 'keystore path comes from the environment only');
  assert.doesNotMatch(gradle, /storePassword\s+"/, 'no hard-coded store password');
  assert.doesNotMatch(gradle, /keyPassword\s+"/, 'no hard-coded key password');
  assert.doesNotMatch(gradle, /storeFile\s+file\("[^"]*\.jks"\)/, 'no committed keystore path');
});

test('owner keystore script refuses overwrite, needs keytool and prints the secret commands', () => {
  const scriptPath = path.join(ROOT, 'scripts', 'generate-android-keystore.sh');
  const script = fs.readFileSync(scriptPath, 'utf8');
  assert.ok(fs.statSync(scriptPath).mode & 0o111, 'script is executable');
  assert.match(script, /Refusing to overwrite/, 'an existing keystore is never replaced');
  assert.match(script, /-genkeypair/, 'generates a key pair');
  assert.match(script, /keytool "\$\{KEYTOOL_ARGS\[@\]\}"/, 'invokes keytool with those arguments');
  assert.match(script, /-keysize 4096 -validity 10000/, 'matches the documented key strength/lifetime');
  assert.match(script, /gh secret set ANDROID_KEYSTORE_BASE64/, 'prints the exact secret-storage commands');
  assert.match(script, /touch|chmod 600/, 'keystore is created owner-only');
  const gitignore = read(ROOT, '.gitignore');
  assert.match(gitignore, /^\*\.jks$/m, '*.jks can never be committed');
  assert.match(gitignore, /android\/keystore\.properties/, 'local signing properties stay out of git');
});

test('offline banner reacts to Capacitor network events and language changes', async () => {
  const page = await loadNativePage();
  const networkListener = page.native.netListeners[0];
  networkListener({ connected: false });
  const banner = page.document.getElementById('nativeOffline');
  assert.equal(banner.classList.contains('hidden'), false);
  assert.match(banner.textContent, /اتصال|connexion/i);
  networkListener({ connected: true });
  assert.equal(banner.classList.contains('hidden'), true);
});
