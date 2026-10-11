import { describe, expect, it, vi } from "vitest";
import { KEEPIT_STATE_KEY } from "./collection-order-store.js";
import { COLLECTION_VIEW_KEY } from "./collection-view.js";

// انتكاسة سابقة: كان collection-reorder.js يفرض ترتيب المصفوفة الخام دائمًا،
// بلا أي وعي بنمط الفرز المختار في collection-view-ui.js. عند اختيار أي نمط
// غير "يدوي" كانت الوحدتان تتصارعان على ترتيب الصفوف: كل مرة تعيد إحداهما
// الترتيب لطريقتها، تُعيد الأخرى ترتيبه لطريقتها هي — حلقة لا نهائية من
// إعادة الترتيب تظهر للمستخدم كوميض مستمر في قائمة المجموعات.

function collection(id, name) {
  return { id, name, color: "indigo", pinned: false, createdAt: 1, updatedAt: 1, items: [] };
}

function installStorage({ collections, sortMode }) {
  const store = {
    [KEEPIT_STATE_KEY]: { schemaVersion: 1, collections, lastUsedCollectionId: null },
    [COLLECTION_VIEW_KEY]: { sortMode },
  };
  const listeners = [];
  globalThis.chrome = /** @type {any} */ ({
    storage: {
      local: {
        get: vi.fn(async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(list.map((k) => [k, structuredClone(store[k])]));
        }),
        set: vi.fn(async (patch) => {
          Object.assign(store, structuredClone(patch));
          for (const key of Object.keys(patch)) {
            for (const fn of listeners) fn({ [key]: { newValue: store[key] } }, "local");
          }
        }),
      },
      onChanged: { addListener: (fn) => listeners.push(fn), removeListener: () => {} },
    },
  });
  return store;
}

function makeRow(name) {
  const row = document.createElement("div");
  row.className = "collection-row";
  const label = document.createElement("span");
  label.className = "collection-row__name";
  label.textContent = name;
  row.append(label);
  return row;
}

async function withCapturedObservers(run) {
  const RealMutationObserver = globalThis.MutationObserver;
  const created = [];
  globalThis.MutationObserver = class extends RealMutationObserver {
    constructor(callback) {
      super(callback);
      created.push(this);
    }
  };
  try {
    await run();
  } finally {
    for (const observer of created) observer.disconnect();
    globalThis.MutationObserver = RealMutationObserver;
  }
}

describe("collection-reorder.js يحترم نمط الفرز المختار", () => {
  it("لا يعيد ترتيب الصفوف عندما يكون نمط الفرز غير يدوي", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    // ترتيب الصفوف في DOM يخالف عمدًا ترتيب المصفوفة الخام، تمامًا كما
    // يفعل collection-view-ui.js بعد تطبيق نمط فرز غير يدوي.
    list.append(makeRow("Mango"), makeRow("Apple"), makeRow("Zebra"));

    installStorage({
      collections: [collection("z", "Zebra"), collection("a", "Apple"), collection("m", "Mango")],
      sortMode: "newest",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js");
      await new Promise((resolve) => setTimeout(resolve, 20));
      const names = Array.from(list.querySelectorAll(".collection-row__name")).map((el) => el.textContent);
      // يجب أن يبقى ترتيب "الأحدث أولًا" كما هو، لا أن يُعاد للترتيب الخام
      expect(names).toEqual(["Mango", "Apple", "Zebra"]);
    });
  });

  it("يعيد ترتيب الصفوف للترتيب اليدوي عندما يكون هو النمط المختار", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("Mango"), makeRow("Apple"), makeRow("Zebra"));

    installStorage({
      collections: [collection("z", "Zebra"), collection("a", "Apple"), collection("m", "Mango")],
      sortMode: "manual",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?manual"); // معامل وهمي لتفادي ذاكرة استيراد الوحدة من الاختبار الأول
      await new Promise((resolve) => setTimeout(resolve, 20));
      const names = Array.from(list.querySelectorAll(".collection-row__name")).map((el) => el.textContent);
      expect(names).toEqual(["Zebra", "Apple", "Mango"]);
    });
  });
});

function positionInputs(list) {
  return Array.from(list.querySelectorAll(".keepit-collection-position"));
}

function rowNames(list) {
  return Array.from(list.querySelectorAll(".collection-row__name")).map((el) => el.textContent);
}

async function typePosition(input, value) {
  input.value = String(value);
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 30));
}

function pointer(type, init) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
  Object.defineProperty(event, "pointerId", { value: 1 });
  return event;
}

describe("collection-reorder.js — حقل رقم الترتيب", () => {
  it("يعرض موضع كل مجموعة (1..N) ولا يضيف أزرار ▲/▼", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"));
    installStorage({ collections: [collection("1", "A"), collection("2", "B"), collection("3", "C")], sortMode: "manual" });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?position-1");
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(positionInputs(list).map((input) => input.value)).toEqual(["1", "2", "3"]);
      expect(positionInputs(list).every((input) => input.max === "3")).toBe(true);
      expect(list.querySelector(".keepit-collection-move-buttons")).toBeNull();
    });
  });

  it("كتابة رقم جديد تنقل المجموعة وتزيح البقية وتحفظ الترتيب فعليًا", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"), makeRow("D"));
    const store = installStorage({
      collections: [collection("1", "A"), collection("2", "B"), collection("3", "C"), collection("4", "D")],
      sortMode: "manual",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?position-2");
      await new Promise((resolve) => setTimeout(resolve, 20));

      await typePosition(positionInputs(list)[3], 2); // D إلى الموضع 2

      expect(rowNames(list)).toEqual(["A", "D", "B", "C"]);
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["A", "D", "B", "C"]);
      expect(positionInputs(list).map((input) => input.value)).toEqual(["1", "2", "3", "4"]);
    });
  });

  it("رقم خارج المدى يُقصّ لأقرب حد (0 ← الأول، 99 ← الأخير)", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"));
    const store = installStorage({
      collections: [collection("1", "A"), collection("2", "B"), collection("3", "C")],
      sortMode: "manual",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?position-3");
      await new Promise((resolve) => setTimeout(resolve, 20));

      await typePosition(positionInputs(list)[2], 0); // C ← الأول
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["C", "A", "B"]);

      await typePosition(positionInputs(list)[0], 99); // C ← الأخير
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["A", "B", "C"]);
    });
  });

  it("قيمة غير صالحة (فارغة أو عشرية) تُلغى بلا كتابة وتعود للرقم الحالي", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"));
    const store = installStorage({
      collections: [collection("1", "A"), collection("2", "B"), collection("3", "C")],
      sortMode: "manual",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?position-4");
      await new Promise((resolve) => setTimeout(resolve, 20));
      const before = chrome.storage.local.set.mock.calls.length;

      const second = positionInputs(list)[1];
      await typePosition(second, "");
      expect(second.value).toBe("2");
      await typePosition(second, 1.5);
      expect(second.value).toBe("2");

      expect(rowNames(list)).toEqual(["A", "B", "C"]);
      expect(chrome.storage.local.set.mock.calls.length).toBe(before);
    });
  });

  it("يعمل خارج النمط اليدوي: يبدّل النمط ويعتمد الترتيب المعروض لا المخزَّن القديم", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("Apple"), makeRow("Mango"), makeRow("Zebra"));
    const store = installStorage({
      collections: [collection("z", "Zebra"), collection("m", "Mango"), collection("a", "Apple")],
      sortMode: "alpha",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?position-5");
      await new Promise((resolve) => setTimeout(resolve, 20));

      await typePosition(positionInputs(list)[0], 2); // Apple إلى الموضع 2

      expect(store[COLLECTION_VIEW_KEY].sortMode).toBe("manual");
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["Mango", "Apple", "Zebra"]);
    });
  });
});

describe("collection-reorder.js — السحب بالمؤشر", () => {
  it("لا يُلغى السحب عند نقل الصف في DOM، ويحفظ الترتيب عند الإفلات", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"));
    const store = installStorage({
      collections: [collection("1", "A"), collection("2", "B"), collection("3", "C")],
      sortMode: "manual",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?drag-1");
      await new Promise((resolve) => setTimeout(resolve, 20));

      const rows = Array.from(list.querySelectorAll(".collection-row"));
      // jsdom لا يحسب تخطيطًا: نحدد مواضع الصفوف يدويًا (A=0..10، B=10..20، C=20..30)
      rows.forEach((row, i) => {
        row.getBoundingClientRect = () => ({ top: i * 10, height: 10, left: 0, width: 100, bottom: i * 10 + 10, right: 100, x: 0, y: i * 10, toJSON() {} });
      });
      const handle = rows[2].querySelector(".keepit-collection-drag-handle");

      handle.dispatchEvent(pointer("pointerdown", { clientX: 5, clientY: 25 }));
      document.dispatchEvent(pointer("pointermove", { clientX: 5, clientY: 2 })); // فوق منتصف A
      // محاكاة ما يفعله Chromium فعليًا عند نقل العقدة الملتقَطة
      handle.dispatchEvent(new Event("lostpointercapture"));
      expect(rowNames(list)).toEqual(["C", "A", "B"]);
      document.dispatchEvent(pointer("pointerup", { clientX: 5, clientY: 2 }));
      await new Promise((resolve) => setTimeout(resolve, 30));

      expect(rowNames(list)).toEqual(["C", "A", "B"]);
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["C", "A", "B"]);
      expect(list.dataset.keepitReordering).toBeUndefined();
    });
  });

  it("السحب يعمل في نمط فرز غير يدوي ويبدّله إلى يدوي بالترتيب المعروض", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("Apple"), makeRow("Mango"), makeRow("Zebra"));
    const store = installStorage({
      collections: [collection("z", "Zebra"), collection("m", "Mango"), collection("a", "Apple")],
      sortMode: "alpha",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?drag-2");
      await new Promise((resolve) => setTimeout(resolve, 20));

      const rows = Array.from(list.querySelectorAll(".collection-row"));
      rows.forEach((row, i) => {
        row.getBoundingClientRect = () => ({ top: i * 10, height: 10, left: 0, width: 100, bottom: i * 10 + 10, right: 100, x: 0, y: i * 10, toJSON() {} });
      });
      const handle = rows[2].querySelector(".keepit-collection-drag-handle");
      expect(handle.disabled).toBe(false);

      handle.dispatchEvent(pointer("pointerdown", { clientX: 5, clientY: 25 }));
      document.dispatchEvent(pointer("pointermove", { clientX: 5, clientY: 2 }));
      document.dispatchEvent(pointer("pointerup", { clientX: 5, clientY: 2 }));
      await new Promise((resolve) => setTimeout(resolve, 30));

      expect(store[COLLECTION_VIEW_KEY].sortMode).toBe("manual");
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["Zebra", "Apple", "Mango"]);
    });
  });

  it("النقر على المقبض دون تحريك لا يكتب شيئًا ولا يترك القائمة في حالة ترتيب", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"));
    installStorage({ collections: [collection("1", "A"), collection("2", "B")], sortMode: "manual" });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?drag-3");
      await new Promise((resolve) => setTimeout(resolve, 20));
      const before = chrome.storage.local.set.mock.calls.length;

      const handle = list.querySelector(".keepit-collection-drag-handle");
      handle.dispatchEvent(pointer("pointerdown", { clientX: 5, clientY: 5 }));
      document.dispatchEvent(pointer("pointerup", { clientX: 5, clientY: 5 }));
      await new Promise((resolve) => setTimeout(resolve, 30));

      expect(chrome.storage.local.set.mock.calls.length).toBe(before);
      expect(list.dataset.keepitReordering).toBeUndefined();
    });
  });
});

describe("collection-reorder.js — تجاهل تغييرات DOM غير المرتبطة بالقائمة", () => {
  it("لا يقرأ التخزين عند إعادة رسم منطقة أخرى، ويحدّث عند تغيير القائمة", async () => {
    document.body.innerHTML = `<div class="collection-list"></div><div id="sites"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"));
    installStorage({ collections: [collection("1", "A"), collection("2", "B")], sortMode: "manual" });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?mutation-filter");
      await settle();
      const reads = /** @type {any} */ (chrome.storage.local.get);
      reads.mockClear();

      document.getElementById("sites").append(document.createElement("article"));
      await settle();
      expect(reads).not.toHaveBeenCalled();

      list.append(makeRow("C"));
      await settle();
      expect(reads).toHaveBeenCalled();
    });
  });
});
