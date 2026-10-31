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
})();
