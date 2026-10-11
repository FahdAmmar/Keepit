import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const load = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

/** chrome.storage fake: `set` fires onChanged like the real API. */
function createChromeFake() {
  const store = new Map();
  const fake = { store, onChanged: null, snapshotReads: 0, bytesInUse: 1000 };
  globalThis.chrome = {
    storage: {
      local: {
        QUOTA_BYTES: 10 * 1024 * 1024,
        getBytesInUse: vi.fn(async () => fake.bytesInUse),
        get: vi.fn(async (key) => {
          if (key === "keepit:snapshots") fake.snapshotReads += 1;
          return store.has(key) ? { [key]: store.get(key) } : {};
        }),
        set: async (items) => {
          for (const [key, newValue] of Object.entries(items)) {
            const oldValue = store.get(key);
            store.set(key, newValue);
            fake.onChanged?.({ [key]: { oldValue, newValue } }, "local");
          }
        },
      },
      onChanged: { addListener: (fn) => (fake.onChanged = fn) },
    },
  };
  return fake;
}

const stateWith = (name) => ({
  collections: [
    {
      id: "c1",
      name,
      color: "indigo",
      createdAt: 1,
      updatedAt: 1,
      items: [{ id: "i1", url: "https://a.test", title: "A", createdAt: 1, order: 0 }],
    },
  ],
});

describe("snapshots service worker controller", () => {
  let fake;
  let C;

  /** Simulates a user edit and lets the debounce window pass. */
  const editState = async (name) => {
    fake.onChanged({ [C.KEEPIT_STATE_KEY]: { newValue: stateWith(name) } }, "local");
    await vi.advanceTimersByTimeAsync(C.DEBOUNCE_MS + 10);
  };
  const savedSnapshots = () => fake.store.get(C.SNAPSHOTS_KEY)?.snapshots ?? [];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
    fake = createChromeFake();
    globalThis.self = globalThis;
    new Function(load("./constants.js"))();
    C = globalThis.KeepitSnapshotsConstants;
    new Function(load("./controller.js"))();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete globalThis.chrome;
    delete globalThis.KeepitSnapshotsConstants;
  });

  it("takes an automatic snapshot on the first change", async () => {
    await editState("One");

    expect(savedSnapshots()).toHaveLength(1);
    expect(savedSnapshots()[0].trigger).toBe("auto");
  });

  it("skips the storage read for edits inside the minimum interval", async () => {
    await editState("One");
    const readsAfterFirst = fake.snapshotReads;

    await editState("Two");
    await editState("Three");

    expect(fake.snapshotReads).toBe(readsAfterFirst);
    expect(savedSnapshots()).toHaveLength(1);
  });

  it("takes a new snapshot once the interval has passed and data changed", async () => {
    await editState("One");
    await vi.advanceTimersByTimeAsync(C.MIN_AUTO_INTERVAL_MS + 1000);

    await editState("Two");

    expect(savedSnapshots()).toHaveLength(2);
  });

  it("skips the automatic snapshot, without retrying on every edit, when storage is nearly full", async () => {
    fake.bytesInUse = 9 * 1024 * 1024; // 90% of the 10 MB quota
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await editState("One");
    await editState("Two");

    expect(savedSnapshots()).toHaveLength(0);
    expect(chrome.storage.local.getBytesInUse).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("takes snapshots again once there is room and the interval has passed", async () => {
    fake.bytesInUse = 9 * 1024 * 1024;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await editState("One");

    fake.bytesInUse = 1000;
    await vi.advanceTimersByTimeAsync(C.MIN_AUTO_INTERVAL_MS + 1000);
    await editState("Two");

    expect(savedSnapshots()).toHaveLength(1);
  });

  it("notices snapshots deleted manually and does not wait out the interval", async () => {
    await editState("One");
    // User clears the history from the options page.
    await chrome.storage.local.set({ [C.SNAPSHOTS_KEY]: { snapshots: [] } });

    await editState("Two");

    expect(savedSnapshots()).toHaveLength(1);
    expect(savedSnapshots()[0].collections[0].name).toBe("Two");
  });
});
