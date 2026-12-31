/* Taalim Smart — Android (Capacitor) integration.
   Works as a no-op in a normal browser: every native call is feature-detected.
   Responsibilities:
     - status bar + splash screen branding
     - hardware back button (drawer → history → minimise)
     - e-mail confirmation / password recovery deep links
       (com.hamza99f.taalimsmart://auth-callback#access_token=...&type=signup)
     - offline detection banner
     - external links opened in the system/in-app browser instead of breaking the WebView */
(function () {
  'use strict';

  var T = window.Taalim || {};
  var cap = window.Capacitor;
  var isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  var plugins = (cap && cap.Plugins) || {};
  var App = plugins.App;
  var SplashScreen = plugins.SplashScreen;
  var StatusBar = plugins.StatusBar;
  var Network = plugins.Network;
  var Browser = plugins.Browser;

  function t(key, fallback) {
    if (T.t) {
      var value = T.t(key);
      if (value && value !== key) return value;
    }
    return fallback;
  }

  function toast(message, type) {
    if (T.toast) T.toast(message, type);
  }

  /* ---------- Offline banner ---------- */
  var banner = null;
  function ensureBanner() {
    if (banner) return banner;
    banner = document.createElement('div');
    banner.id = 'nativeOffline';
    banner.className = 'native-offline hidden';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.innerHTML = '<span class="native-offline-dot" aria-hidden="true"></span><span></span>';
    document.body.appendChild(banner);
    return banner;
  }
  function setOffline(offline) {
    var el = ensureBanner();
    el.querySelector('span:last-child').textContent = t('native.offline', 'لا يوجد اتصال بالإنترنت — تحقق من الشبكة');
    el.classList.toggle('hidden', !offline);
    document.documentElement.classList.toggle('is-offline', !!offline);
  }
  window.addEventListener('online', function () { setOffline(false); });
  window.addEventListener('offline', function () { setOffline(true); });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) setOffline(true);

  /* ---------- Deep links (email confirmation / recovery) ---------- */
  function splitParams(raw) {
    var params = {};
    String(raw || '').replace(/^[?#]/, '').split('&').forEach(function (pair) {
      if (!pair) return;
      var parts = pair.split('=');
      params[decodeURIComponent(parts[0])] = decodeURIComponent((parts[1] || '').replace(/\+/g, ' '));
    });
    return params;
  }

  async function handleDeepLink(rawUrl) {
    var url;
    try { url = new URL(String(rawUrl)); } catch (e) { return; }
    var hash = splitParams(url.hash);
    var query = splitParams(url.search);
    var get = function (key) { return hash[key] || query[key] || ''; };

    var errorDescription = get('error_description');
    if (errorDescription) {
      toast(errorDescription, 'err');
      return;
    }

    var accessToken = get('access_token');
    var refreshToken = get('refresh_token');
    var code = get('code');
    var type = get('type') || 'signup';

    if (!accessToken && !code) {
      // Plain link without tokens (e.g. web fallback): just open the login page.
      location.replace(T.config ? T.config.page('login.html?confirmed=1') : 'login.html?confirmed=1');
      return;
    }

    try {
      await T.ready();
      var db = T.supabase();
      if (accessToken && refreshToken) {
        var res = await db.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (res && res.error) throw res.error;
      } else if (code) {
        var exchanged = await db.auth.exchangeCodeForSession(code);
        if (exchanged && exchanged.error) throw exchanged.error;
      }
      try { document.documentElement.classList.remove('is-offline'); } catch (e) {}
      if (type === 'recovery') {
        location.replace((T.config ? T.config.page('reset-password.html') : 'reset-password.html') + '?recovery=1');
      } else {
        location.replace((T.config ? T.config.page('login.html') : 'login.html') + '?confirmed=1');
      }
    } catch (err) {
      toast(T.errText ? T.errText(err) : String(err && err.message ? err.message : err), 'err');
    }
  }

  /* ---------- External links ---------- */
  function isExternal(href) {
    try {
      var url = new URL(href, location.href);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
      return url.host !== location.host;
    } catch (e) { return false; }
  }
  document.addEventListener('click', function (e) {
    var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link) return;
    var href = link.getAttribute('href');
    if (!href || href.charAt(0) === '#' || !isExternal(href)) return;
    if (!Browser || !Browser.open) return;
    e.preventDefault();
    Browser.open({ url: new URL(href, location.href).href, presentationStyle: 'popover' }).catch(function () {
      window.open(href, '_blank', 'noopener');
    });
  }, true);

  /* ---------- Hardware back button ---------- */
  function closeDrawer() {
    var drawer = document.getElementById('mobileDrawer');
    if (drawer && drawer.classList.contains('open')) {
      drawer.classList.remove('open');
      document.body.classList.remove('no-scroll');
      var toggle = document.getElementById('menuToggle');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
      return true;
    }
    return false;
  }
  async function handleBack() {
    if (closeDrawer()) return;
    try {
      if (App && App.canGoBack) {
        var state = await App.canGoBack();
        if (state && state.canGoBack) { window.history.back(); return; }
      } else if (window.history.length > 1) {
        window.history.back();
        return;
      }
    } catch (e) { /* fall through to minimise */ }
    if (App && App.minimizeApp) App.minimizeApp();
  }

  /* ---------- Boot ---------- */
  function boot() {
    document.documentElement.classList.add(isNative ? 'native-app' : 'web-app');
    if (!isNative) return;

    if (StatusBar && StatusBar.setStyle) {
      // LIGHT = light content (white icons) on our navy header.
      StatusBar.setStyle({ style: 'LIGHT' }).catch(function () {});
      if (StatusBar.setBackgroundColor) StatusBar.setBackgroundColor({ color: '#14213D' }).catch(function () {});
      if (StatusBar.setOverlaysWebView) StatusBar.setOverlaysWebView({ overlay: false }).catch(function () {});
    }

    if (SplashScreen && SplashScreen.hide) {
      setTimeout(function () { SplashScreen.hide().catch(function () {}); }, 350);
    }

    if (App && App.addListener) {
      App.addListener('backButton', handleBack);
      App.addListener('appUrlOpen', function (event) {
        if (event && event.url) handleDeepLink(event.url);
      });
      if (App.getLaunchUrl) {
        App.getLaunchUrl().then(function (result) {
          if (result && result.url) handleDeepLink(result.url);
        }).catch(function () {});
      }
    }

    if (Network && Network.addListener) {
      Network.getStatus().then(function (status) { setOffline(!status.connected); }).catch(function () {});
      Network.addListener('networkStatusChange', function (status) { setOffline(!status.connected); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Exposed for diagnostics and automated tests.
  window.TaalimNative = {
    isNative: isNative,
    handleDeepLink: handleDeepLink,
    handleBack: handleBack,
    setOffline: setOffline,
    reloadTranslations: function () { if (T.applyTranslations) T.applyTranslations(); }
  };
  document.addEventListener('taalim:lang', function () {
    if (banner && !banner.classList.contains('hidden')) setOffline(true);
  });
})();
