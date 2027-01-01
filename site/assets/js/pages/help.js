/* Interactive FAQ with search and category filtering */
document.addEventListener('DOMContentLoaded', function () {
  var T = window.Taalim;
  var search = T.$('faqSearch');
  var list = T.$('faqList');
  if (!search || !list) return;
  var activeCat = 'all';

  var faqs = [
    { cat: 'account', ar: ['كيف أنشئ حساباً جديداً؟', 'اضغط «إنشاء حساب»، أدخل اسمك وبريدك الإلكتروني وكلمة مرور من 6 أحرف على الأقل، ثم أكّد الحساب من رسالة البريد إذا كان التأكيد مفعّلاً في إعدادات Supabase.'], fr: ['Comment créer un compte ?', 'Cliquez sur « Créer un compte », saisissez votre nom, e-mail et un mot de passe d’au moins 6 caractères, puis confirmez par e-mail si cette option est activée.'] },
    { cat: 'account', ar: ['نسيت كلمة المرور، ماذا أفعل؟', 'استعمل رابط «نسيت كلمة المرور؟» في صفحة الدخول؛ سنرسل رابطاً آمناً لتعيين كلمة مرور جديدة إلى بريدك الإلكتروني.'], fr: ['J’ai oublié mon mot de passe ?', 'Utilisez « Mot de passe oublié ? » sur la page de connexion pour recevoir un lien sécurisé de réinitialisation.'] },
    { cat: 'account', ar: ['لماذا لا أستطيع تسجيل الدخول؟', 'تحقق من البريد وكلمة المرور، ومن تأكيد البريد الإلكتروني (افتح رسالة التأكيد أو اطلب إعادة إرسالها)، ثم أعد المحاولة.'], fr: ['Pourquoi la connexion échoue-t-elle ?', 'Vérifiez vos identifiants et la confirmation de votre adresse e-mail (renvoyez le message si nécessaire).'] },
    { cat: 'account', ar: ['لماذا لا تصل رسالة تأكيد البريد الإلكتروني؟', 'افحص البريد الوارد وSpam وPromotions وكل الرسائل في Gmail، وتأكد من كتابة البريد بشكل صحيح. من صفحة «تأكيد البريد الإلكتروني» (confirm-email.html) يمكنك إعادة إرسال الرسالة بعد انتهاء العدّ التنازلي، أو تسجيل الدخول إذا كان الحساب مؤكداً. إذا تكرر غياب الرسالة فالمشكل في إعدادات SMTP لدى إدارة المنصة.'], fr: ['Pourquoi l’e-mail de confirmation n’arrive-t-il pas ?', 'Vérifiez Boîte de réception, Spam, Promotions et « Tous les messages », et l’orthographe de l’adresse. Depuis la page « Confirmer votre adresse e-mail » (confirm-email.html), renvoyez le message après le décompte ou connectez-vous si le compte est déjà confirmé. Si le problème persiste, la configuration SMTP de la plateforme est en cause.'] },
    { cat: 'institution', ar: ['كيف أسجّل مؤسستي التعليمية؟', 'افتح «تسجيل مؤسسة»، املأ بيانات المؤسسة ومعلومات المسؤول، وسيتم ربط المؤسسة بحسابك كمالك ثم توجيهك إلى لوحة التحكم.'], fr: ['Comment inscrire mon établissement ?', 'Ouvrez « Inscrire un établissement », complétez les informations et le compte administrateur ; l’établissement sera lié à votre compte.'] },
    { cat: 'institution', ar: ['هل يمكنني تعديل معلومات مؤسستي؟', 'نعم، من تبويب «إعدادات المؤسسة» في لوحة التحكم. يمكن للمالك والمسؤول فقط التعديل، وتُفرض الصلاحيات أيضاً على مستوى قاعدة البيانات.'], fr: ['Puis-je modifier les informations de mon établissement ?', 'Oui, depuis l’onglet « Établissement » du tableau de bord. Seuls le propriétaire et les administrateurs peuvent modifier.'] },
    { cat: 'institution', ar: ['كيف أحصل على رابط التسجيل للطلاب؟', 'يظهر الرابط الخاص بمؤسستك في تبويب «نظرة عامة» داخل لوحة التحكم مع زر نسخ؛ شاركه مباشرة مع الطلاب.'], fr: ['Où trouver le lien d’inscription public ?', 'Il s’affiche dans l’onglet « Aperçu » du tableau de bord avec un bouton de copie à partager avec les apprenants.'] },
    { cat: 'institution', ar: ['كيف أعدّل دورة موجودة؟', 'من تبويب «الدورات» في لوحة التحكم اضغط «تعديل» بجانب الدورة، عدّل الاسم أو الثمن أو الوصف ثم احفظ التعديل. لإلغاء التعديل اضغط «إلغاء» قبل الحفظ.'], fr: ['Comment modifier un cours existant ?', 'Dans l’onglet « Cours » du tableau de bord, cliquez sur « Modifier » à côté du cours, ajustez le nom, le prix ou la description, puis enregistrez. Annulez avant d’enregistrer pour abandonner.'] },
    { cat: 'leads', ar: ['كيف أتابع طلبات الطلاب؟', 'من تبويب «طلبات التسجيل» يمكنك البحث بالاسم أو الهاتف، التصفية حسب الحالة، تحديث حالة كل طلب، حذفه أو تصدير القائمة إلى CSV.'], fr: ['Comment suivre les demandes ?', 'Dans l’onglet « Demandes », recherchez, filtrez par statut, mettez à jour chaque demande, supprimez-la ou exportez en CSV.'] },
    { cat: 'leads', ar: ['هل إرسال الطلب يعني تأكيد التسجيل؟', 'لا، الطلب هو تعبير عن الاهتمام؛ يتواصل فريق المؤسسة مع الطالب لتأكيد التفاصيل والتسجيل النهائي.'], fr: ['Une demande vaut-elle inscription confirmée ?', 'Non : c’est une manifestation d’intérêt. L’établissement contacte le candidat pour confirmer les détails.' ] },
    { cat: 'security', ar: ['هل بياناتي آمنة؟', 'تُحفظ البيانات في Supabase مع سياسات RLS التي تمنع الوصول إلى بيانات مؤسسة أخرى، ولا تُعرض أي مفاتيح سرية في الواجهة.'], fr: ['Mes données sont-elles sécurisées ?', 'Les données sont hébergées dans Supabase avec des politiques RLS isolant chaque établissement ; aucune clé secrète n’est exposée côté client.'] },
    { cat: 'security', ar: ['ما هي اللغات المدعومة؟', 'المنصة تدعم العربية مع اتجاه RTL والفرنسية مع اتجاه LTR، ويمكن التبديل من أعلى الصفحة.'], fr: ['Quelles langues sont prises en charge ?', 'L’arabe (RTL) et le français (LTR) sont pris en charge via le sélecteur en haut de page.'] }
  ];

  function render() {
    var q = search.value.trim().toLocaleLowerCase();
    var items = faqs.filter(function (f) {
      if (activeCat !== 'all' && f.cat !== activeCat) return false;
      if (!q) return true;
      return (f.ar[0] + ' ' + f.ar[1] + ' ' + f.fr[0] + ' ' + f.fr[1]).toLocaleLowerCase().includes(q);
    });
    T.$('faqEmpty').classList.toggle('hidden', items.length > 0);
    list.innerHTML = items.map(function (f) {
      var lang = T.lang === 'fr' ? 'fr' : 'ar';
      return '<details class="accordion"><summary>' + T.esc(f[lang][0]) + '</summary><div class="acc-body">' + T.esc(f[lang][1]) + '</div></details>';
    }).join('');
  }

  search.addEventListener('input', render);
  T.$$('.faq-filter').forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeCat = btn.getAttribute('data-cat');
      T.$$('.faq-filter').forEach(function (b) { b.classList.toggle('active', b === btn); });
      render();
    });
  });
  window.TaalimRenderPage = render;
  render();
});
