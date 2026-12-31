/* Password reset request + password update after recovery callback */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var requestForm = T.$('resetRequestForm');
  var updateForm = T.$('newPasswordForm');
  if (!requestForm || !updateForm) return;
  var msg = T.$('authMsg');
  var btn = T.$('resetBtn');
  var updateBtn = T.$('updateBtn');
  var hadCode = new URLSearchParams(location.search).has('code');

  function showUpdate() {
    requestForm.classList.add('hidden');
    updateForm.classList.remove('hidden');
  }

  T.ready().then(async function () {
    var db = T.supabase();
    db.auth.onAuthStateChange(function (event) {
      if (event === 'PASSWORD_RECOVERY') showUpdate();
    });
    if (hadCode) {
      var session = await T.getSession().catch(function () { return null; });
      if (session) showUpdate();
    }
    if (location.hash.indexOf('access_token=') >= 0 || location.hash.indexOf('type=recovery') >= 0) showUpdate();
  });

  requestForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var email = T.$('resetEmail').value.trim();
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    T.setBusy(btn, true);
    try {
      var res = await T.supabase().auth.resetPasswordForEmail(email, {
        redirectTo: T.config.page('reset-password.html')
      });
      if (res.error) {
        T.showMsg(msg, /rate limit|429/i.test(String(res.error.code || '') + res.error.message) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
      } else {
        T.showMsg(msg, T.t('auth.resetSent'), 'ok');
      }
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(btn, false);
    }
  });

  updateForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var pw = T.$('newPassword').value;
    var confirm = T.$('confirmPassword').value;
    if (pw.length < 6) return T.showMsg(msg, T.t('auth.passwordShort'), 'err');
    if (pw !== confirm) return T.showMsg(msg, T.t('auth.passwordMismatch'), 'err');
    T.setBusy(updateBtn, true);
    try {
      var res = await T.supabase().auth.updateUser({ password: pw });
      if (res.error) return T.showMsg(msg, T.errText(res.error), 'err');
      T.showMsg(msg, T.t('auth.passwordUpdated'), 'ok');
      updateForm.reset();
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(updateBtn, false);
    }
  });
});
