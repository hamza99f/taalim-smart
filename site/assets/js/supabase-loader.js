/* Loads the Supabase browser SDK with a CDN fallback. Exposes window.__supabaseReady. */
(function () {
  if (window.__supabaseReady) return;
  var sources = [
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
    'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
  ];
  window.__supabaseReady = new Promise(function (resolve, reject) {
    var load = function (index) {
      if (window.supabase && window.supabase.createClient) return resolve(window.supabase);
      if (index >= sources.length) return reject(new Error('Supabase SDK unavailable'));
      var script = document.createElement('script');
      script.src = sources[index];
      script.async = true;
      script.onload = function () {
        if (window.supabase && window.supabase.createClient) resolve(window.supabase);
        else load(index + 1);
      };
      script.onerror = function () { load(index + 1); };
      document.head.appendChild(script);
    };
    load(0);
  });
})();
