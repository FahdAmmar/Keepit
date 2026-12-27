// Per-browser preferences (theme, language, recently used collections).
// Your collections and sites are NOT stored here: they only live in the JSON file.

const PREFS_KEY = 'prefs';
const RECENT_KEY = 'recent';
const MIRROR_KEY = 'keepit-prefs'; // localStorage copy so boot.js can theme the page before first paint

// Persistent file access is opt-in so a closed extension has no hidden page by default.
export const DEFAULT_PREFS = Object.freeze({ theme: 'system', palette: 'graphite', locale: 'system', keepAccess: false });

function mirror(prefs) {
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify(prefs));
  } catch {
    /* service worker or blocked storage: the mirror is only an optimisation */
  }
}

export async function loadPrefs() {
  const stored = (await chrome.storage.local.get(PREFS_KEY))[PREFS_KEY];
  const prefs = { ...DEFAULT_PREFS, ...stored };
  mirror(prefs);
  return prefs;
}

export async function savePrefs(patch) {
  const prefs = { ...(await loadPrefs()), ...patch };
  await chrome.storage.local.set({ [PREFS_KEY]: prefs });
  mirror(prefs);
  return prefs;
}

export const PREFS_STORAGE_KEY = PREFS_KEY;

export async function loadRecent() {
  const list = (await chrome.storage.local.get(RECENT_KEY))[RECENT_KEY];
  return Array.isArray(list) ? list : [];
}

export async function pushRecent(collectionId) {
  const list = (await loadRecent()).filter((id) => id !== collectionId);
  await chrome.storage.local.set({ [RECENT_KEY]: [collectionId, ...list].slice(0, 8) });
}
