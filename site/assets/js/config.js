/* Public runtime configuration. Only the Supabase PUBLISHABLE key is used here.
   Server-side credentials must stay exclusively inside Supabase/Edge Functions. */
window.TaalimConfig = {
  SUPABASE_URL: 'https://joixktocuvosaophirnw.supabase.co',
  SUPABASE_KEY: 'sb_publishable_Y077fWMObr3Q3X1mSI5fIA_dH1YX0kq',
  PUBLIC_FUNCTION: 'public-school',
  STORAGE_LOGO_BUCKET: 'institution-logos',
  get baseUrl() {
    return new URL('./', window.location.href).href;
  },
  page(name) {
    return new URL(name, this.baseUrl).href;
  }
};
