/* Login page — real Supabase email/password authentication */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('loginForm');
  if (!form) return;

  var msg = T.$('authMsg');
  var btn = T.$('loginBtn');

  T.ready().then(async function () {
    var user = await T.getUser().catch(function () { return null; });
    if (user) return T.redirectAfterLogin();
    var params = new URLSearchParams(location.search);
    if (params.get('loggedOut') === '1') T.toast(T.t('auth.signOutDone'), 'ok');
    if (params.get('reset') === '1') T.showMsg(msg, T.t('auth.passwordUpdated'), 'ok');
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
        var code = res.error.code || res.error.status || '';
        if (code === 'invalid_credentials' || res.error.status === 400 || /Invalid login credentials/i.test(res.error.message)) {
          T.showMsg(msg, T.t('auth.invalidCredentials'), 'err');
        } else if (/Email not confirmed/i.test(res.error.message)) {
          T.showMsg(msg, T.t('auth.invalidCredentials') + ' (' + T.t('auth.resendBtn') + ')', 'err');
        } else if (/rate limit|429/i.test(String(code) + res.error.message)) {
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
