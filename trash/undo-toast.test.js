import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TRASH_KEY } from "./constants.js";

// undo-toast.js attaches a storage listener on import. We capture it and feed it
// trash changes, to check which deletions produce the "deleted - undo" toast.

/** @type {(changes: any, area: string) => void} */
let listener;

const entry = (id, itemId) => ({
  id,
  kind: "item",
  deletedAt: Date.now(),
  item: { id: itemId, title: `Site ${itemId}`, url: `https://example.com/${itemId}` },
  sourceCollection: { id: "c1", name: "Alpha", color: "indigo" },
});
const emit = (...entries) =>
  listener({ [TRASH_KEY]: { oldValue: { entries: [] }, newValue: { entries } } }, "local");
const toasts = () => document.querySelectorAll(".keepit-trash-toast");

beforeAll(async () => {
  globalThis.chrome = /** @type {any} */ ({
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener: (fn) => (listener = fn) },
    },
  });
  await import("./undo-toast.js");
  await new Promise((resolve) => setTimeout(resolve, 0));
});

beforeEach(() => {
  document.body.innerHTML = "";
  delete (/** @type {any} */ (window).KeepitSuppressTrashToast);
});

describe("undo toast for deletions", () => {
  it("shows a toast with an undo action for a fresh deletion", () => {
    emit(entry("t1", "i1"));
    expect(toasts()).toHaveLength(1);
    expect(document.querySelector(".keepit-trash-toast__action")).not.toBeNull();
  });

  it("stays silent for a deletion the popup registered as an undo of a just-added site", () => {
    const suppressed = new Set(["i2"]);
    /** @type {any} */ (window).KeepitSuppressTrashToast = suppressed;
    emit(entry("t2", "i2"));
    expect(toasts()).toHaveLength(0);
    expect(suppressed.has("i2")).toBe(false); // consumed, so a later real deletion still notifies
  });

  it("still notifies for other deletions in the same batch", () => {
    /** @type {any} */ (window).KeepitSuppressTrashToast = new Set(["i3"]);
    emit(entry("t3", "i3"), entry("t4", "i4"));
    expect(toasts()).toHaveLength(1);
    expect(document.querySelector(".keepit-trash-toast__text")?.textContent).toContain("i4");
  });
});
