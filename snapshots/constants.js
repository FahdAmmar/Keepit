/**
 * snapshots/constants.js
 * ---------------------------------------------------------------------------
 * ES-module constants for the "automatic backups" feature (options page).
 * Values MUST stay identical to background/snapshots-sw/constants.js, the
 * classic-script twin used inside the service worker (no bundler, so the
 * small duplication is deliberate; see snapshots/constants.test.js).
 */
export const KEEPIT_STATE_KEY = "keepit:state";
export const KEEPIT_LOCALE_KEY = "keepit:locale";
export const SNAPSHOTS_KEY = "keepit:snapshots";

/** Always keep the newest N snapshots regardless of age. */
export const KEEP_RECENT_COUNT = 10;

/** Older snapshots are thinned to one per calendar day for this many days. */
export const KEEP_DAILY_DAYS = 20;

/** Absolute maximum age (days) of any snapshot. */
export const MAX_AGE_DAYS = 45;

/** Absolute cap on stored snapshots, applied after every other rule. */
export const MAX_SNAPSHOTS = 40;

// نفس القيمتين في background/snapshots-sw/constants.js (تُستخدمان لمؤشر الاستخدام).
export const STORAGE_BUDGET_RATIO = 0.8;
export const DEFAULT_QUOTA_BYTES = 10 * 1024 * 1024;
