import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// UI behaviour of the redesigned popup (header menu, save chips, collection
// rows, All/Pinned filter). popup/main.js is a classic bundled script that
// boots on import, so the whole file shares one booted instance.

const NOW = Date.UTC(2026, 9, 1);
const item = (id, createdAt) => ({ id, url: `https://example.com/${id}`, title: `Site ${id}`, faviconUrl: "", order: 0, createdAt });
const collection = (id, name, color, order, pinned, items) => ({ id, name, color, order, pinned, createdAt: NOW, items });

const COLLECTIONS = [
  collection("c1", "Alpha", "indigo", 0, true, [item("a1", NOW + 10)]),
  collection("c2", "Beta", "rose", 1, false, [item("b1", NOW + 50), item("b2", NOW + 60)]),
  collection("c3", "Gamma", "emerald", 2, false, [item("g1", NOW + 30), { ...item("g2", NOW + 31), url: "https://web.dev/inp", title: "INP — web.dev" }]),
  collection("c4", "Delta", "amber", 3, false, []),
  collection("c5", "Épsilon", "violet", 4, true, [item("e1", NOW + 5)]),
];

const listeners = [];
function installChrome() {
  const store = {
    "keepit:state": { schemaVersion: 1, collections: structuredClone(COLLECTIONS) },
    "keepit:theme": "dark",
    "keepit:locale": "ar",
  };
  const pick = (keys) => {
    if (keys == null) return { ...store };
    const list = typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    return Object.fromEntries(list.map((k) => [k, k in store ? store[k] : keys[k]]).filter(([, v]) => v !== undefined));
  };
  globalThis.chrome = /** @type {any} */ ({
    storage: {
      local: {
        get: async (keys) => structuredClone(pick(keys)),
        set: async (values) => {
          const changes = {};
          for (const [key, value] of Object.entries(values)) changes[key] = { oldValue: store[key], newValue: structuredClone(value) };
          Object.assign(store, structuredClone(values));
          listeners.forEach((fn) => fn(changes, "local"));
        },
        remove: async () => {},
      },
      onChanged: { addListener: (fn) => listeners.push(fn), removeListener: () => {} },
    },
    runtime: { openOptionsPage: async () => {}, getURL: (path) => path, lastError: null },
    tabs: { query: async () => [{ id: 1, url: "https://web.dev/inp", title: "INP — web.dev", favIconUrl: "" }] },
    commands: { getAll: async () => [{ name: "save-current-tab", shortcut: "Ctrl+Shift+S" }] },
  });
}

const text = (el) => el?.textContent?.replace(/\s+/g, " ").trim();
const rows = () => [...document.querySelectorAll(".collection-row")];

beforeAll(async () => {
  document.body.innerHTML = '<div id="app"></div>';
  installChrome();
  window.matchMedia = /** @type {any} */ (() => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  await import("../shared/dedup.js");
  await import("./main.js");
  await vi.waitFor(() => expect(rows().length).toBe(COLLECTIONS.length));
});

afterAll(() => {
  document.body.innerHTML = "";
});

describe("popup redesign", () => {
  it("puts search above the save card", () => {
    const screen = document.querySelector(".screen--list");
    expect(screen?.firstElementChild?.classList.contains("popup__search")).toBe(true);
    expect(screen?.querySelector(".quick-add")).not.toBeNull();
  });

  it("renders two-line collection rows with an Arabic-aware count, accent colour and pin", () => {
    const [alpha, beta, , delta] = rows();
    expect(text(alpha.querySelector(".collection-row__name"))).toBe("Alpha");
    expect(text(alpha.querySelector(".collection-row__meta"))).toBe("موقع واحد");
    expect(text(beta.querySelector(".collection-row__meta"))).toBe("موقعان");
    expect(text(delta.querySelector(".collection-row__meta"))).toBe("فارغة");
    expect(beta.dataset.tabColor).toBe("rose");
    expect(alpha.querySelector(".collection-row__pin")).not.toBeNull();
    expect(beta.querySelector(".collection-row__pin")).toBeNull();
    expect(alpha.querySelector(".collection-row__tile .color-dot[data-color='indigo']")).not.toBeNull();
  });

  it("keeps the header lean: manager button plus a menu that opens and closes", () => {
    const toggle = /** @type {HTMLButtonElement} */ (document.querySelector(".popup__menu-btn"));
    const menu = /** @type {HTMLElement} */ (document.querySelector(".popup__menu"));
    expect(document.querySelectorAll(".popup__header-actions > .btn, .popup__header-actions .popup__menu-btn")).toHaveLength(2);
    expect(menu.hidden).toBe(true);

    toggle.click();
    expect(menu.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(menu.querySelectorAll("[role='menuitem']")).toHaveLength(3);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(menu.hidden).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the two most recently used collections as chips, and always keeps the selected one visible", () => {
    const chips = () => [...document.querySelectorAll(".quick-add__chips .chip:not(.chip--more)")];
    // Nothing was used before, so the first collection (Alpha) is selected. It is not among the
    // two most recently added-to collections (Beta, Gamma), so it takes the last chip's place.
    expect(chips().map((chip) => text(chip))).toEqual(["Beta", "Alpha"]);
    expect(chips().filter((chip) => chip.getAttribute("aria-pressed") === "true").map((chip) => text(chip))).toEqual(["Alpha"]);
    expect(document.querySelector(".chip--more")).not.toBeNull();
  });

  it("selecting a chip moves the pressed state and restores the recency order", async () => {
    const beta = [...document.querySelectorAll(".chip")].find((chip) => text(chip) === "Beta");
    /** @type {HTMLButtonElement} */ (beta).click();
    await vi.waitFor(() => {
      expect(text(document.querySelector(".chip[aria-pressed='true']"))).toBe("Beta");
    });
    const labels = [...document.querySelectorAll(".quick-add__chips .chip:not(.chip--more)")].map((chip) => text(chip));
    expect(labels).toEqual(["Beta", "Gamma"]);
  });

  it("filters to pinned collections without using the reorderable list class", async () => {
    const segments = [...document.querySelectorAll(".segmented__btn")];
    expect(segments.map((s) => s.querySelector(".segmented__count")?.textContent)).toEqual(["5", "2"]);

    /** @type {HTMLButtonElement} */ (segments[1]).click();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => text(row.querySelector(".collection-row__name")))).toEqual(["Alpha", "Épsilon"]);
    // Partial lists must never be reorderable: collection-reorder.js only hooks ".collection-list".
    expect(document.querySelector(".collection-list")).toBeNull();
    expect(document.querySelector(".collection-subset")).not.toBeNull();

    /** @type {HTMLButtonElement} */ (document.querySelectorAll(".segmented__btn")[0]).click();
    await vi.waitFor(() => expect(rows()).toHaveLength(COLLECTIONS.length));
    expect(document.querySelector(".collection-list")).not.toBeNull();
  });
  it("shows where an already-saved page lives, with move and remove actions", async () => {
    const gamma = [...document.querySelectorAll(".chip")].find((chip) => text(chip) === "Gamma");
    /** @type {HTMLButtonElement} */ (gamma).click();
    await vi.waitFor(() => expect(document.querySelector(".quick-add__saved-state")).not.toBeNull());
    expect(text(document.querySelector(".quick-add__saved-text"))).toBe("محفوظة في «Gamma»");
    expect([...document.querySelectorAll(".quick-add__saved-actions .chip")].map((chip) => text(chip))).toEqual(["نقل", "إزالة"]);
    expect(document.querySelector(".quick-add__save")).toBeNull();
  });

  it("removing the saved page brings the Save button back", async () => {
    /** @type {HTMLButtonElement} */ (document.querySelector(".chip--danger")).click();
    await vi.waitFor(() => expect(document.querySelector(".quick-add__save")).not.toBeNull());
    expect(document.querySelector(".quick-add__saved-state")).toBeNull();
  });

  it("offers undo after saving, and undo removes the page again without a second toast", async () => {
    /** @type {HTMLButtonElement} */ (document.querySelector(".quick-add__save")).click();
    await vi.waitFor(() => expect(document.querySelector(".toast__action")).not.toBeNull());
    expect(text(document.querySelector(".toast--has-action span"))).toBe("تمت الإضافة إلى «Gamma»");
    await vi.waitFor(() => expect(document.querySelector(".quick-add__saved-state")).not.toBeNull());

    const suppressed = () => /** @type {any} */ (globalThis).KeepitSuppressTrashToast;
    /** @type {HTMLButtonElement} */ (document.querySelector(".toast__action")).click();
    await vi.waitFor(() => expect(document.querySelector(".quick-add__save")).not.toBeNull());
    expect(suppressed()?.size).toBe(1); // the redundant "deleted - undo" toast is suppressed for this item
    expect(text(document.querySelector(".toast--info span"))).toBe("أُلغيت الإضافة");
  });

  it("reflects local-sync health on the menu button", async () => {
    const toggle = /** @type {HTMLElement} */ (document.querySelector(".popup__menu-btn"));
    expect(toggle.dataset.sync).toBeUndefined();

    await globalThis.chrome.storage.local.set({ "keepit:fsSync": { enabled: true, folderName: "Keepit", fileName: "k.json", pullMode: "merge" } });
    await vi.waitFor(() => expect(document.querySelector(".popup__menu-btn")?.getAttribute("data-sync")).toBe("ok"));
    expect(text(document.querySelector(".popup__menu-status"))).toBe("المزامنة المحلية تعمل");

    await globalThis.chrome.storage.local.set({ "keepit:fsSync": { enabled: true, folderName: "Keepit", fileName: "k.json", pullMode: "merge", lastError: "boom" } });
    await vi.waitFor(() => expect(document.querySelector(".popup__menu-btn")?.getAttribute("data-sync")).toBe("error"));
  });
});
