import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const load = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

/** Minimal chrome.* fake: just enough surface for the controller. */
function createChromeFake() {
  const store = new Map();
  const alarms = new Map();
  const listeners = { storage: null, installed: null, startup: null };
  const fake = {
    log: [],
    offscreenOpen: false,
    sendMessage: vi.fn(async () => ({ ok: true, syncedAt: 1 })),
    store,
    alarms,
    listeners,
  };

  globalThis.chrome = {
    storage: {
      local: {
        get: async (key) => (store.has(key) ? { [key]: store.get(key) } : {}),
        set: async (items) => {
          for (const [key, value] of Object.entries(items)) store.set(key, value);
        },
      },
      onChanged: { addListener: (fn) => (listeners.storage = fn) },
    },
    runtime: {
      onInstalled: { addListener: (fn) => (listeners.installed = fn) },
      onStartup: { addListener: (fn) => (listeners.startup = fn) },
      getContexts: async () => (fake.offscreenOpen ? [{}] : []),
      sendMessage: (...args) => fake.sendMessage(...args),
    },
    alarms: {
      create: async (name, info) => {
        fake.log.push(`alarm:create:${info.periodInMinutes}`);
        alarms.set(name, info);
      },
      get: async (name) => alarms.get(name),
      clear: async (name) => {
        fake.log.push("alarm:clear");
        return alarms.delete(name);
      },
      onAlarm: { addListener: () => {} },
    },
    offscreen: {
      createDocument: async () => {
        fake.log.push("offscreen:create");
        fake.offscreenOpen = true;
      },
      closeDocument: async () => {
        if (!fake.offscreenOpen) throw new Error("No current offscreen document");
        fake.log.push("offscreen:close");
        fake.offscreenOpen = false;
      },
    },
  };
  return fake;
}

/** @param {string} key @param {*} value */
const fireStatusChange = (fake, key, oldValue, newValue) => {
  fake.store.set(key, newValue);
  fake.listeners.storage({ [key]: { oldValue, newValue } }, "local");
};

describe("local-sync service worker controller", () => {
  let fake;
  let C;

  beforeEach(() => {
    vi.useFakeTimers();
    fake = createChromeFake();
    globalThis.self = globalThis;
    new Function(load("./constants.js"))();
    C = globalThis.KeepitLocalSyncConstants;
    new Function(load("./controller.js"))();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete globalThis.chrome;
    delete globalThis.KeepitLocalSyncConstants;
  });

  it("does not create a pull alarm at startup while sync is disabled", async () => {
    await fake.listeners.startup();
    await vi.runAllTimersAsync();

    expect(fake.alarms.size).toBe(0);
    expect(fake.log).not.toContain(`alarm:create:${C.PULL_INTERVAL_MINUTES}`);
    expect(fake.sendMessage).not.toHaveBeenCalled();
  });

  it("creates the alarm once when sync is enabled, and clears it when disabled", async () => {
    fireStatusChange(fake, C.STATUS_KEY, { enabled: false }, { enabled: true, folderName: "f" });
    await vi.runAllTimersAsync();
    expect(fake.alarms.get(C.PULL_ALARM_NAME)).toEqual({ periodInMinutes: C.PULL_INTERVAL_MINUTES });

    fireStatusChange(fake, C.STATUS_KEY, { enabled: true, folderName: "f" }, { enabled: false, folderName: "f" });
    await vi.runAllTimersAsync();
    expect(fake.alarms.has(C.PULL_ALARM_NAME)).toBe(false);
  });

  it("ignores status updates that do not flip `enabled`", async () => {
    fireStatusChange(fake, C.STATUS_KEY, { enabled: true, lastSyncedAt: 1 }, { enabled: true, lastSyncedAt: 2 });
    await vi.runAllTimersAsync();

    expect(fake.log).toEqual([]);
  });

  it("closes the offscreen document after a write finishes", async () => {
    fake.store.set(C.STATUS_KEY, { enabled: true, fileName: "keepit-data.json", folderName: "f" });

    fake.listeners.storage({ [C.KEEPIT_STATE_KEY]: { newValue: { collections: [] } } }, "local");
    await vi.advanceTimersByTimeAsync(C.DEBOUNCE_MS + 10);
    await vi.runAllTimersAsync();

    expect(fake.sendMessage).toHaveBeenCalledTimes(1);
    expect(fake.log).toEqual(["offscreen:create", "offscreen:close"]);
    expect(fake.offscreenOpen).toBe(false);
  });

  it("keeps the offscreen document open while another request is still running", async () => {
    fake.store.set(C.STATUS_KEY, { enabled: true, fileName: "keepit-data.json", folderName: "f" });
    /** @type {Array<() => void>} */
    const releases = [];
    fake.sendMessage.mockImplementation(
      () => new Promise((resolve) => releases.push(() => resolve({ ok: true, syncedAt: 1 }))),
    );

    // Write starts, then a pull flushes it and starts its own request.
    fake.listeners.storage({ [C.KEEPIT_STATE_KEY]: { newValue: { collections: [] } } }, "local");
    await vi.advanceTimersByTimeAsync(C.DEBOUNCE_MS + 10);
    await fake.listeners.startup(); // triggers runPull() while the write is in flight
    await vi.advanceTimersByTimeAsync(0);

    releases.shift()?.(); // first request completes
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.log).not.toContain("offscreen:close");

    while (releases.length) {
      releases.shift()?.();
      await vi.advanceTimersByTimeAsync(0);
    }
    await vi.runAllTimersAsync();

    expect(fake.log.filter((entry) => entry === "offscreen:close")).toHaveLength(1);
    expect(fake.offscreenOpen).toBe(false);
  });
});
