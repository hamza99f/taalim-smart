/* Contact form — persists to contact_messages after the documented migration is applied */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('contactForm');
  if (!form) return;
  var msg = T.$('contactMsg');
  var btn = T.$('contactBtn');

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    if (T.$('c_website') && T.$('c_website').value.trim()) return; // honeypot: silently ignore bots
    var name = T.$('cName').value.trim();
    var email = T.$('cEmail').value.trim();
    var subject = T.$('cSubject').value.trim();
    var message = T.$('cMessage').value.trim();
    if (name.length < 2) return T.showMsg(msg, T.t('auth.nameShort'), 'err');
    if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
    if (subject.length < 3) return T.showMsg(msg, T.t('contact.subject'), 'err');
    if (message.length < 10) return T.showMsg(msg, T.t('contact.message'), 'err');

    T.setBusy(btn, true, T.t('contact.sending'));
    try {
      await T.ready();
      var res = await T.supabase().from('contact_messages').insert({
        name: name, email: email, subject: subject, message: message
      });
      if (res.error) {
        var code = res.error.code || '';
        if (code === '42P01' || code === 'PGRST205' || /relation|table|schema cache/i.test(res.error.message)) {
          return T.showMsg(msg, T.t('contact.notConfigured'), 'warn');
        }
        return T.showMsg(msg, T.errText(res.error), 'err');
      }
      T.showMsg(msg, T.t('contact.success'), 'ok');
      form.reset();
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally { T.setBusy(btn, false); }
  });
});
