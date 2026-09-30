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

describe("collection-reorder.js — زرا النقل (▲/▼) كبديل أسهل من السحب", () => {
  it("يُنشئ زرَي نقل بجانب كل صف، مع تعطيل الطرفين المناسبين فقط", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"));
    installStorage({ collections: [collection("1", "A"), collection("2", "B"), collection("3", "C")], sortMode: "manual" });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?move-buttons-1");
      await new Promise((resolve) => setTimeout(resolve, 20));

      const rows = Array.from(list.querySelectorAll(".collection-row"));
      const [up0, down0] = rows[0].querySelectorAll(".keepit-collection-move-buttons__btn");
      const [up1, down1] = rows[1].querySelectorAll(".keepit-collection-move-buttons__btn");
      const [up2, down2] = rows[2].querySelectorAll(".keepit-collection-move-buttons__btn");

      expect(up0.disabled).toBe(true); // الصف الأول: لا "أعلى"
      expect(down0.disabled).toBe(false);
      expect(up1.disabled).toBe(false); // الصف الأوسط: كلاهما متاح
      expect(down1.disabled).toBe(false);
      expect(up2.disabled).toBe(false);
      expect(down2.disabled).toBe(true); // الصف الأخير: لا "أسفل"
    });
  });

  it("النقر على «لأسفل» في نمط يدوي ينقل الصف ويحفظ الترتيب الجديد فعليًا", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"), makeRow("C"));
    const store = installStorage({
      collections: [collection("1", "A"), collection("2", "B"), collection("3", "C")],
      sortMode: "manual",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?move-buttons-2");
      await new Promise((resolve) => setTimeout(resolve, 20));

      const firstRowDown = list.querySelector(".collection-row .keepit-collection-move-buttons__btn:last-child");
      firstRowDown.click();
      await new Promise((resolve) => setTimeout(resolve, 20));

      const names = Array.from(list.querySelectorAll(".collection-row__name")).map((el) => el.textContent);
      expect(names).toEqual(["B", "A", "C"]); // DOM تغيّر فورًا
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["B", "A", "C"]); // وحُفظ فعليًا
    });
  });

  it("يعمل حتى خارج النمط اليدوي: يبدّل النمط تلقائيًا ويعتمد الترتيب المعروض حاليًا لا المخزَّن القديم", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    // العرض الحالي (بعد فرز collection-view-ui.js أبجديًا مثلًا) يخالف ترتيب المصفوفة الخام
    list.append(makeRow("Apple"), makeRow("Mango"), makeRow("Zebra"));
    const store = installStorage({
      collections: [collection("z", "Zebra"), collection("m", "Mango"), collection("a", "Apple")],
      sortMode: "alpha",
    });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?move-buttons-3");
      await new Promise((resolve) => setTimeout(resolve, 20));

      const firstRowDown = list.querySelector(".collection-row .keepit-collection-move-buttons__btn:last-child");
      firstRowDown.click();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(store[COLLECTION_VIEW_KEY].sortMode).toBe("manual"); // بُدِّل تلقائيًا
      // الأبجدي كان Apple, Mango, Zebra؛ بعد "لأسفل" على Apple: Mango, Apple, Zebra
      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["Mango", "Apple", "Zebra"]);
    });
  });

  it("النقر على زر مُعطَّل عند الطرف لا يفعل شيئًا (لا كتابة، لا تبديل نمط)", async () => {
    document.body.innerHTML = `<div class="collection-list"></div>`;
    const list = document.querySelector(".collection-list");
    list.append(makeRow("A"), makeRow("B"));
    const store = installStorage({ collections: [collection("1", "A"), collection("2", "B")], sortMode: "manual" });

    await withCapturedObservers(async () => {
      await import("./collection-reorder.js?move-buttons-4");
      await new Promise((resolve) => setTimeout(resolve, 20));

      const firstRowUp = list.querySelector(".collection-row .keepit-collection-move-buttons__btn:first-child");
      expect(firstRowUp.disabled).toBe(true);
      firstRowUp.click(); // النقر على زر disabled لا يُطلق حدث click أصلًا في jsdom (يطابق سلوك المتصفح الحقيقي)
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(store[KEEPIT_STATE_KEY].collections.map((c) => c.name)).toEqual(["A", "B"]); // لم يتغيّر
    });
  });
});
