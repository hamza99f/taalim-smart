/* Registration page — real Supabase signUp + confirmation resend */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('signupForm');
  if (!form) return;
  var msg = T.$('authMsg');
  var btn = T.$('signupBtn');
  var resend = T.$('resendBtn');

  T.ready().then(async function () {
    var user = await T.getUser().catch(function () { return null; });
    if (user) T.toast(T.t('auth.loginBtn') + ' ✓', 'ok');
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var name = T.$('fullName').value.trim();
    var email = T.$('email').value.trim();
    var password = T.$('password').value;
    var confirm = T.$('confirmPassword').value;
    if (name.length < 2) return T.showMsg(msg, T.t('auth.nameShort'), 'err');
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    if (password.length < 6) return T.showMsg(msg, T.t('auth.passwordShort'), 'err');
    if (password !== confirm) return T.showMsg(msg, T.t('auth.passwordMismatch'), 'err');
    if (!T.$('consent').checked) return T.showMsg(msg, T.t('auth.consentRequired'), 'err');

    T.setBusy(btn, true);
    try {
      var db = T.supabase();
      var res = await db.auth.signUp({
        email: email,
        password: password,
        options: {
          data: { full_name: name },
          emailRedirectTo: T.config.page('login.html')
        }
      });
      if (res.error) {
        var code = res.error.code || res.error.status || '';
        T.showMsg(msg, /rate limit|429/i.test(String(code) + res.error.message) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
        return;
      }
      if (res.data && res.data.session) {
        T.showMsg(msg, T.t('auth.registerBtn') + ' ✓', 'ok');
        await T.redirectAfterLogin();
      } else {
        T.showMsg(msg, T.t('auth.confirmRequired'), 'ok');
      }
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(btn, false);
    }
  });

  resend.addEventListener('click', async function () {
    T.clearMsg(msg);
    var email = T.$('email').value.trim();
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    T.setBusy(resend, true);
    try {
      var res = await T.supabase().auth.resend({
        type: 'signup',
        email: email,
        options: { emailRedirectTo: T.config.page('login.html') }
      });
      if (res.error) {
        T.showMsg(msg, /rate limit|429/i.test(String(res.error.code || '') + res.error.message) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
      } else {
        T.showMsg(msg, T.t('auth.confirmRequired'), 'ok');
      }
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(resend, false);
    }
  });
});
