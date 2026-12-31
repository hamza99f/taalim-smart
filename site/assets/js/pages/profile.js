/* Profile page — authenticated account details, name/password update, secure logout */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var msg = T.$('profileMsg');
  if (!msg) return;

  T.ready().then(async function () {
    var user = await T.requireAuth();
    if (!user) return;
    T.$('pEmail').textContent = user.email || '—';
    T.$('pId').textContent = user.id || '—';
    T.$('pCreated').textContent = T.formatDate(user.created_at);
    T.$('pVerified').textContent = T.t(user.email_confirmed_at ? 'profile.verified' : 'profile.unverified');
    if (!user.email_confirmed_at) T.$('verifyActions').classList.remove('hidden');
    var fullName = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || '';
    T.$('profileName').value = fullName;
  });

  T.$('profileResend').addEventListener('click', async function () {
    T.clearMsg(msg);
    var user = await T.getUser().catch(function () { return null; });
    if (!user || !user.email) return T.showMsg(msg, T.t('auth.networkError'), 'err');
    T.setBusy(T.$('profileResend'), true);
    try {
      var res = await T.resendConfirmation(user.email);
      if (res && res.error) T.showMsg(msg, T.isRateLimitError(res.error) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
      else T.showMsg(msg, T.t('profile.verificationSent'), 'ok');
    } catch (err) { T.showMsg(msg, T.errText(err), 'err'); }
    finally { T.setBusy(T.$('profileResend'), false); }
  });

  T.$('profileForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var name = T.$('profileName').value.trim();
    if (name.length < 2) return T.showMsg(msg, T.t('auth.nameShort'), 'err');
    var btn = T.$('saveProfileBtn');
    T.setBusy(btn, true);
    try {
      var res = await T.supabase().auth.updateUser({ data: { full_name: name } });
      if (res.error) return T.showMsg(msg, T.errText(res.error), 'err');
      T.showMsg(msg, T.t('profile.saved'), 'ok');
      T.toast(T.t('profile.saved'), 'ok');
    } catch (err) { T.showMsg(msg, T.errText(err), 'err'); }
    finally { T.setBusy(btn, false); }
  });

  T.$('passwordForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var pw = T.$('profileNewPassword').value;
    var confirm = T.$('profileConfirmPassword').value;
    if (pw.length < 6) return T.showMsg(msg, T.t('auth.passwordShort'), 'err');
    if (pw !== confirm) return T.showMsg(msg, T.t('auth.passwordMismatch'), 'err');
    var btn = T.$('savePasswordBtn');
    T.setBusy(btn, true);
    try {
      var res = await T.supabase().auth.updateUser({ password: pw });
      if (res.error) return T.showMsg(msg, T.errText(res.error), 'err');
      T.showMsg(msg, T.t('auth.passwordUpdated'), 'ok');
      e.currentTarget.reset();
    } catch (err) { T.showMsg(msg, T.errText(err), 'err'); }
    finally { T.setBusy(btn, false); }
  });

  T.$('profileLogoutBtn').addEventListener('click', async function () {
    await T.signOut();
    location.replace(T.config.page('login.html') + '?loggedOut=1');
  });
});
