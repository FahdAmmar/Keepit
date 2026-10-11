import { isSafeFaviconUrl } from "./safe-favicon.js";

/**
 * Image source for a saved page's icon. Prefers Chrome's local favicon cache
 * (needs the "favicon" permission): no network request, and no third-party
 * site learns the extension was opened. Falls back to the stored URL only
 * when that API is unavailable.
 * @param {string} pageUrl
 * @param {string} [storedFaviconUrl]
 * @returns {string | null}
 */
export function faviconSrc(pageUrl, storedFaviconUrl) {
  try {
    const { protocol } = new URL(pageUrl);
    const canUseBrowserCache = protocol === "http:" || protocol === "https:";
    if (canUseBrowserCache && typeof chrome !== "undefined" && chrome.runtime?.getURL) {
      const url = new URL(chrome.runtime.getURL("/_favicon/"));
      url.searchParams.set("pageUrl", pageUrl);
      url.searchParams.set("size", "32");
      return url.toString();
    }
  } catch {
    // Invalid page URL: use the stored icon below.
  }
  return isSafeFaviconUrl(storedFaviconUrl) ? /** @type {string} */ (storedFaviconUrl) : null;
}
