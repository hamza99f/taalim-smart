/* Login page — real Supabase email/password authentication */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('loginForm');
  if (!form) return;

  var msg = T.$('authMsg');
  var btn = T.$('loginBtn');
  var params = new URLSearchParams(location.search);
  var justConfirmed = params.get('confirmed') === '1';
  var pending = T.getPendingEmail();
  if (pending && !T.$('email').value) T.$('email').value = pending;

  function confirmationLink(email) {
    return T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(email || '');
  }

  T.ready().then(async function () {
    if (justConfirmed) {
      T.showMsg(msg, T.t('auth.confirmed'), 'ok');
      T.clearPendingEmail();
    }
    var user = await T.getUser().catch(function () { return null; });
    if (user) {
      if (!justConfirmed) return T.redirectAfterLogin();
      setTimeout(function () { T.redirectAfterLogin(); }, 1500);
      return;
    }
    if (params.get('loggedOut') === '1') T.toast(T.t('auth.signOutDone'), 'ok');
    if (params.get('reset') === '1') T.showMsg(msg, T.t('auth.passwordUpdated'), 'ok');
    if (params.get('error_description')) {
      T.showMsg(msg, decodeURIComponent(params.get('error_description').replace(/\+/g, ' ')), 'err');
    }
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var email = T.$('email').value.trim();
    var password = T.$('password').value;
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    if (password.length < 6) return T.showMsg(msg, T.t('auth.passwordShort'), 'err');

    T.setBusy(btn, true);
    try {
      var db = T.supabase();
      var res = await db.auth.signInWithPassword({ email: email, password: password });
      if (res.error) {
        var code = String(res.error.code || res.error.status || '');
        var text = String(res.error.message || '');
        if (/email_not_confirmed|Email not confirmed/i.test(code + ' ' + text)) {
          T.setPendingEmail(email);
          T.showMsgWithLink(msg, T.t('auth.emailNotConfirmed'), T.t('auth.goConfirm'), confirmationLink(email), 'warn');
        } else if (/invalid_credentials|400/.test(code) || /Invalid login credentials/i.test(text)) {
          T.showMsg(msg, T.t('auth.invalidCredentials'), 'err');
        } else if (T.isRateLimitError(res.error) || /429/.test(code)) {
          T.showMsg(msg, T.t('auth.rateLimit'), 'err');
        } else {
          T.showMsg(msg, T.errText(res.error), 'err');
        }
        return;
      }
      T.showMsg(msg, T.t('auth.loginBtn') + ' ✓', 'ok');
      await T.redirectAfterLogin();
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(btn, false);
    }
  });
});
