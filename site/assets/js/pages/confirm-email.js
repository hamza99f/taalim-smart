/* Confirmation-pending page — resend the Supabase confirmation email with a safe cooldown.
   Honest messaging: the request is accepted by Supabase; delivery depends on the owner's SMTP setup. */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('confirmForm');
  if (!form) return;
  var msg = T.$('confirmMsg');
  var btn = T.$('resendConfirmBtn');
  var input = T.$('confirmEmail');
  var note = T.$('cooldownNote');
  var COOLDOWN = 60;

  function readLast() {
    try { return Number(localStorage.getItem(T.RESEND_AT_KEY) || 0); } catch (e) { return 0; }
  }
  function writeLast(ts) {
    try { localStorage.setItem(T.RESEND_AT_KEY, String(ts)); } catch (e) {}
  }
  function remaining() {
    var left = Math.ceil((readLast() + COOLDOWN * 1000 - Date.now()) / 1000);
    return left > 0 ? left : 0;
  }
  function tick() {
    var left = remaining();
    if (left > 0) {
      btn.disabled = true;
      note.textContent = T.t('confirm.cooldown', { seconds: left });
      setTimeout(tick, 1000);
    } else {
      btn.disabled = false;
      note.textContent = '';
    }
  }

  var initial = new URLSearchParams(location.search).get('email') || T.getPendingEmail();
  if (initial) input.value = initial;
  function paintPending() {
    var email = input.value.trim() || T.getPendingEmail();
    var box = T.$('pendingBox');
    if (!box) return;
    if (email) {
      T.$('pendingEmail').textContent = email;
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }
  paintPending();
  tick();

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var email = input.value.trim();
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    if (remaining() > 0) return T.showMsg(msg, T.t('confirm.cooldown', { seconds: remaining() }), 'warn');
    T.setBusy(btn, true);
    try {
      await T.ready();
      var res = await T.resendConfirmation(email);
      if (res && res.error) {
        T.showMsg(msg, T.isRateLimitError(res.error) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
      } else {
        T.setPendingEmail(email);
        writeLast(Date.now());
        paintPending();
        T.showMsg(msg, T.t('confirm.sent'), 'ok');
        tick();
      }
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(btn, false);
      if (remaining() > 0) btn.disabled = true;
    }
  });
});
