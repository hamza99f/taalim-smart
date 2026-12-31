/* Registration page — real Supabase signUp with confirmation-pending and duplicate-account handling */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('signupForm');
  if (!form) return;
  var msg = T.$('authMsg');
  var btn = T.$('signupBtn');
  var resend = T.$('resendBtn');

  T.ready().then(async function () {
    var user = await T.getUser().catch(function () { return null; });
    if (user) T.redirectAfterLogin();
    var pending = T.getPendingEmail();
    if (pending && !T.$('email').value) T.$('email').value = pending;
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var name = T.$('fullName').value.trim();
    var email = T.$('email').value.trim();
    var password = T.$('password').value;
    var confirm = T.$('confirmPassword').value;
    var accountType = T.$('accountType') ? T.$('accountType').value : 'student';
    if (name.length < 2) return T.showMsg(msg, T.t('auth.nameShort'), 'err');
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    if (password.length < 6) return T.showMsg(msg, T.t('auth.passwordShort'), 'err');
    if (password !== confirm) return T.showMsg(msg, T.t('auth.passwordMismatch'), 'err');
    if (!T.$('consent').checked) return T.showMsg(msg, T.t('auth.consentRequired'), 'err');

    T.setBusy(btn, true);
    try {
      var res = await T.supabase().auth.signUp({
        email: email,
        password: password,
        options: {
          data: { full_name: name, account_type: accountType },
          emailRedirectTo: T.confirmationRedirect()
        }
      });
      if (res.error) {
        var text = String(res.error.message || '');
        if (/already registered|user already/i.test(text)) {
          T.setPendingEmail(email);
          T.showMsgWithLink(msg, T.t('auth.emailExists'), T.t('auth.goConfirm'),
            T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(email), 'warn');
          return;
        }
        T.showMsg(msg, T.isRateLimitError(res.error) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
        return;
      }
      if (T.isAlreadyRegistered(res.data)) {
        T.setPendingEmail(email);
        return T.showMsgWithLink(msg, T.t('auth.emailExists'), T.t('auth.goConfirm'),
          T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(email), 'warn');
      }
      if (res.data && res.data.session) {
        T.showMsg(msg, T.t('auth.registerBtn') + ' ✓', 'ok');
        await T.redirectAfterLogin();
      } else {
        T.setPendingEmail(email);
        T.toast(T.t('auth.confirmRequired'), 'ok');
        location.replace(T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(email));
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
      var res = await T.resendConfirmation(email);
      if (res.error) {
        T.showMsg(msg, T.isRateLimitError(res.error) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
      } else {
        T.setPendingEmail(email);
        T.toast(T.t('confirm.sent'), 'ok');
        T.showMsgWithLink(msg, T.t('confirm.sent'), T.t('auth.goConfirm'),
          T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(email), 'ok');
      }
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(resend, false);
    }
  });
});
