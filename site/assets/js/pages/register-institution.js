/* Institution registration — creates auth account (if needed), calls create_organization RPC,
   associates the owner, and saves optional extended fields when the migration is applied. */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var form = T.$('instForm');
  if (!form) return;
  var msg = T.$('instMsg');
  var btn = T.$('instBtn');
  var adminFields = T.$('adminFields');
  var sessionInfo = T.$('sessionInfo');
  var logoInput = T.$('orgLogo');
  var logoPreview = T.$('logoPreview');
  var resendBtn = T.$('instResend');
  var DRAFT_KEY = 'taalim.instDraft';
  var DRAFT_FIELDS = ['orgName', 'orgType', 'orgEmail', 'orgPhone', 'orgCity', 'orgAddress', 'orgDescription'];

  function saveDraft() {
    var draft = {};
    DRAFT_FIELDS.forEach(function (id) { if (T.$(id)) draft[id] = T.$(id).value; });
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) {}
  }
  function clearDraft() {
    try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }
  function restoreDraft() {
    var draft;
    try { draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { draft = null; }
    if (!draft) return false;
    var restored = false;
    DRAFT_FIELDS.forEach(function (id) {
      if (T.$(id) && draft[id]) { T.$(id).value = draft[id]; restored = true; }
    });
    if (restored) T.toast(T.t('inst.draftRestored'), 'ok');
    return restored;
  }

  if (resendBtn) {
    resendBtn.addEventListener('click', async function () {
      var email = T.getPendingEmail() || T.$('adminEmail').value.trim();
      if (!T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
      T.setBusy(resendBtn, true);
      try {
        var res = await T.resendConfirmation(email);
        if (res && res.error) T.showMsg(msg, T.isRateLimitError(res.error) ? T.t('auth.rateLimit') : T.errText(res.error), 'err');
        else T.showMsg(msg, T.t('confirm.sent'), 'ok');
      } catch (err) { T.showMsg(msg, T.errText(err), 'err'); }
      finally { T.setBusy(resendBtn, false); }
    });
  }

  logoInput.addEventListener('change', function () {
    var file = logoInput.files && logoInput.files[0];
    if (!file) return logoPreview.classList.add('hidden');
    if (file.size > 2 * 1024 * 1024) {
      T.showMsg(msg, T.t('inst.logoHint'), 'err');
      logoInput.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () { logoPreview.src = reader.result; logoPreview.classList.remove('hidden'); };
    reader.readAsDataURL(file);
  });

  T.ready().then(async function () {
    var user = await T.getUser().catch(function () { return null; });
    if (user) {
      adminFields.classList.add('hidden');
      sessionInfo.textContent = T.t('inst.loggedInAs') + ': ' + (user.email || user.id);
      sessionInfo.classList.remove('hidden');
      T.$('adminEmail').value = user.email || '';
      restoreDraft();
    }
  });

  async function uploadLogo(db, orgId) {
    var file = logoInput.files && logoInput.files[0];
    if (!file) return null;
    var ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    var path = orgId + '/logo-' + Date.now() + '.' + ext;
    var res = await db.storage.from(T.config.STORAGE_LOGO_BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    if (res.error) throw res.error;
    var pub = db.storage.from(T.config.STORAGE_LOGO_BUCKET).getPublicUrl(path);
    return pub && pub.data && pub.data.publicUrl ? pub.data.publicUrl : null;
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    T.clearMsg(msg);
    var name = T.$('orgName').value.trim();
    var type = T.$('orgType').value;
    var email = T.$('orgEmail').value.trim();
    var phone = T.$('orgPhone').value.trim();
    var city = T.$('orgCity').value.trim();
    var address = T.$('orgAddress').value.trim();
    var description = T.$('orgDescription').value.trim();

    if (name.length < 2) return T.showMsg(msg, T.t('inst.name') + ' — ' + T.t('inst.validation'), 'err');
    if (!T.isPhone(phone)) return T.showMsg(msg, T.t('inst.phone') + ' — ' + T.t('inst.validation'), 'err');
    if (city.length < 2) return T.showMsg(msg, T.t('inst.city') + ' — ' + T.t('inst.validation'), 'err');
    if (email && !T.isEmail(email)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');

    T.setBusy(btn, true, T.t('inst.submitting'));
    try {
      var db = T.supabase();
      var session = await T.getSession();
      var user = session && session.user;

      if (!user) {
        var adminName = T.$('adminName').value.trim();
        var adminEmail = T.$('adminEmail').value.trim();
        var adminPassword = T.$('adminPassword').value;
        var adminConfirm = T.$('adminConfirm').value;
        if (adminName.length < 2) return T.showMsg(msg, T.t('auth.nameShort'), 'err');
        if (!T.isEmail(adminEmail)) return T.showMsg(msg, T.t('auth.emailInvalid'), 'err');
        if (adminPassword.length < 6) return T.showMsg(msg, T.t('auth.passwordShort'), 'err');
        if (adminPassword !== adminConfirm) return T.showMsg(msg, T.t('auth.passwordMismatch'), 'err');

        var signUp = await db.auth.signUp({
          email: adminEmail,
          password: adminPassword,
          options: {
            data: { full_name: adminName, account_type: 'institution' },
            emailRedirectTo: T.confirmationRedirect()
          }
        });
        if (signUp.error) {
          return T.showMsg(msg, /rate limit|429/i.test(String(signUp.error.code || '') + signUp.error.message) ? T.t('auth.rateLimit') : T.errText(signUp.error), 'err');
        }
        if (T.isAlreadyRegistered(signUp.data)) {
          T.setPendingEmail(adminEmail);
          return T.showMsgWithLink(msg, T.t('auth.emailExists'), T.t('auth.goConfirm'),
            T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(adminEmail), 'warn');
        }
        if (!signUp.data || !signUp.data.session) {
          T.setPendingEmail(adminEmail);
          saveDraft();
          if (resendBtn) resendBtn.classList.remove('hidden');
          return T.showMsgWithLink(msg, T.t('inst.pendingTitle') + ' — ' + T.t('auth.confirmRequired'),
            T.t('auth.goConfirm'),
            T.config.page('confirm-email.html') + '?email=' + encodeURIComponent(adminEmail), 'ok');
        }
        user = signUp.data.session.user;
        await db.auth.updateUser({ data: { full_name: adminName } }).catch(function () {});
      }

      // Prevent duplicate institution creation for an account that already owns one.
      var existing = await T.getMembership(user.id).catch(function () { return null; });
      if (existing) {
        T.showMsg(msg, T.t('inst.duplicate'), 'warn');
        setTimeout(function () { location.replace(T.config.page('dashboard.html')); }, 900);
        return;
      }

      var rpc = await db.rpc('create_organization', {
        org_name: name,
        org_city: city,
        org_phone: phone,
        org_email: email || null
      });
      if (rpc.error) {
        var rpcMsg = T.errText(rpc.error);
        if (/duplicate|unique|already exists|23505/i.test(rpcMsg)) rpcMsg = T.t('inst.duplicate');
        return T.showMsg(msg, rpcMsg, 'err');
      }
      var result = rpc.data;
      var orgId = typeof result === 'string' ? result : (result && (result.id || result.create_organization || result[0] && result[0].create_organization));
      if (!orgId) throw new Error(T.t('dash.loadError'));
      window.__taalimLastCreatedOrgId = orgId;
      // The organization now exists: the temporary draft is no longer needed.
      clearDraft();
      if (resendBtn) resendBtn.classList.add('hidden');

      // Optional fields are persisted when the documented migration is applied.
      var updates = { institution_type: type, address: address || null, description: description || null };
      try {
        var logoUrl = await uploadLogo(db, orgId);
        if (logoUrl) updates.logo_url = logoUrl;
      } catch (logoErr) {
        T.toast(T.t('inst.logoHint'), 'warn');
      }
      var extended = await db.from('organizations').update(updates).eq('id', orgId);
      if (extended.error) {
        var minimal = await db.from('organizations').update({ name: name, city: city, phone: phone, email: email || null }).eq('id', orgId);
        if (minimal.error) {
          T.showMsg(msg, T.t('inst.success') + '\n' + T.errText(minimal.error), 'warn');
          setTimeout(function () { location.replace(T.config.page('dashboard.html')); }, 1200);
          return;
        }
        T.showMsg(msg, T.t('inst.success') + '\n(' + T.t('inst.logoHint') + ')', 'warn');
        setTimeout(function () { location.replace(T.config.page('dashboard.html')); }, 1200);
        return;
      }

      clearDraft();
      if (resendBtn) resendBtn.classList.add('hidden');
      T.showMsg(msg, T.t('inst.success'), 'ok');
      T.toast(T.t('inst.success'), 'ok');
      setTimeout(function () { location.replace(T.config.page('dashboard.html')); }, 900);
    } catch (err) {
      T.showMsg(msg, T.errText(err), 'err');
    } finally {
      T.setBusy(btn, false);
    }
  });
});
