// Optional permissions. Keepit installs with only `storage`, `contextMenus` and `activeTab` (none of them shows a
// warning). The two extras are asked for at the moment the person turns the matching feature on, and can be taken
// back at any time:
//
//   favicon   -> "Show site icons"          (the browser's own icon cache; without it sites get a coloured letter)
//   offscreen -> "Keep file access"          (a hidden page that holds the file handle; costs a little memory)
//
// `request` must run inside a click handler: the browser refuses it otherwise.

export const OPTIONAL = Object.freeze({ icons: 'favicon', keepAccess: 'offscreen' });
export const REQUIRED = Object.freeze(['storage', 'contextMenus', 'activeTab', 'sidePanel']);

/** `api` is injectable for tests. Every function resolves to a boolean and never throws. */
export async function hasPermission(name, api = globalThis.chrome) {
  try {
    return Boolean(await api.permissions.contains({ permissions: [name] }));
  } catch {
    return false;
  }
}

export async function requestPermission(name, api = globalThis.chrome) {
  try {
    return Boolean(await api.permissions.request({ permissions: [name] }));
  } catch {
    return false; // not from a click, or the browser refused
  }
}

export async function dropPermission(name, api = globalThis.chrome) {
  try {
    return Boolean(await api.permissions.remove({ permissions: [name] }));
  } catch {
    return false;
  }
}

/** Calls `listener` when a permission is granted or taken back (also from the browser's extensions page). */
export function watchPermissions(listener, api = globalThis.chrome) {
  api.permissions.onAdded.addListener(listener);
  api.permissions.onRemoved.addListener(listener);
  return () => {
    api.permissions.onAdded.removeListener(listener);
    api.permissions.onRemoved.removeListener(listener);
  };
}
