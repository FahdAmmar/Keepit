"use strict";
/**
 * background/service-worker.js
 * ---------------------------------------------------------------------------
 * Service worker entry point (classic script, loaded via importScripts).
 *
 * Load order matters only inside each feature (constants -> helpers ->
 * controller). The core bundle loads first; every additive feature is
 * isolated in its own try/catch so one broken feature can never stop the
 * core save/context-menu/shortcut logic from running.
 *
 * importScripts() is synchronous, so every chrome.* listener is still
 * registered during the worker's first turn (an MV3 requirement).
 * Paths are relative to THIS file, not to the extension root.
 */

/** @type {(...urls: string[]) => void} */
const loadScripts = /** @type {any} */ (globalThis).importScripts;

/**
 * @param {string} label
 * @param {string[]} urls
 * @param {{ critical?: boolean }} [options]
 */
function loadFeature(label, urls, { critical = false } = {}) {
  try {
    loadScripts(...urls);
  } catch (error) {
    console.error(`[Keepit] Failed to load "${label}":`, error);
    // A broken core must fail loudly; optional features degrade silently.
    if (critical) throw error;
  }
}

loadFeature("toolbar popup guard", ["./action-popup-sw.js"]);
loadFeature("core", ["./index.js"], { critical: true });
loadFeature("local sync", ["./local-sync-sw/constants.js", "./local-sync-sw/controller.js"]);
loadFeature("trash", ["./trash-sw/constants.js", "./trash-sw/diff.js", "./trash-sw/controller.js"]);
loadFeature("snapshots", ["./snapshots-sw/constants.js", "./snapshots-sw/controller.js"]);
