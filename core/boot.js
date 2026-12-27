// Classic (non-module) script loaded first in every page: applies theme, language and direction
// before the first paint so there is no flash. It only reads a tiny localStorage copy of the prefs.
(() => {
  const root = document.documentElement;
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('keepit-prefs')) || {}; } catch { /* first run */ }
  const locale = prefs.locale === 'ar' || prefs.locale === 'en'
    ? prefs.locale
    : (navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  root.lang = locale;
  root.dir = locale === 'ar' ? 'rtl' : 'ltr';
  if (prefs.theme === 'light' || prefs.theme === 'dark') root.dataset.theme = prefs.theme;
  if (typeof prefs.palette === 'string') root.dataset.palette = prefs.palette;
})();

// A popup must never stay blank. A missing or mismatched file stops the module before its own error handling exists,
// so this classic script reports it while the placeholder is still on screen.
if (typeof addEventListener === 'function') {
  const report = (reason) => {
    const placeholder = document.querySelector('[data-loading]');
    if (placeholder) placeholder.textContent = `Keepit could not start: ${reason}. Extract the zip into an empty folder, then press Reload on the extensions page.`;
  };
  addEventListener('error', (event) => report(event.message || `${event.target?.src || 'a file'} or one of its imports did not load`), true);
}
