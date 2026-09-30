import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { KEEPIT_STATE_KEY } from "./constants.js";

// mountSearchEnhance() لا تُعيد دالة "إلغاء تثبيت" (تمامًا كواقعها الحقيقي:
// تُستدعى مرة واحدة فقط عند تحميل الصفحة، لا تُفكَّك أبدًا)، ومراقبها
// (MutationObserver) يبقى نشطًا طوال عمر الوحدة. لذا: استدعاء واحد فقط لكل
// هذا الملف بدل استيراد جديد لكل اختبار — تكرار vi.resetModules() هنا كان
// يُبقي مراقبات قديمة من اختبارات سابقة نشطة فوق DOM المُعاد تصفيره في كل
// beforeEach، فتُنشئ لوحات مكرَّرة زائفة لا علاقة لها بالسلوك الحقيقي.
let collections = [];

function installChromeMock() {
  globalThis.chrome = /** @type {any} */ ({
    storage: {
      local: {
        get: vi.fn(async (key) => (key === KEEPIT_STATE_KEY ? { [KEEPIT_STATE_KEY]: { collections } } : {})),
      },
      onChanged: { addListener: vi.fn() },
    },
  });
}

function col(id, name, items = []) {
  return { id, name, color: "indigo", pinned: false, items };
}

describe("search-enhance/mount.js — mountSearchEnhance", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  beforeAll(async () => {
    installChromeMock();
    document.body.innerHTML = `<div class="popup__search"><input type="search" /></div>`;
    const { mountSearchEnhance } = await import("./mount.js");
    mountSearchEnhance();
  });

  it("يُلحق لوحة مخفية بعد حقل البحث مباشرة عند التحميل، بلا استعلام", () => {
    const wrapper = document.querySelector(".popup__search");
    const panel = wrapper.nextElementSibling;
    expect(panel).not.toBeNull();
    expect(panel.className).toBe("keepit-search-enhance");
    expect(panel.hidden).toBe(true);
  });

  it("يعرض التصنيفات المطابقة بعد الكتابة (مع مهلة التجميع)، ويُخفي اللوحة عند مسح الحقل", async () => {
    collections = [col("1", "أدوات التطوير"), col("2", "وصفات الطعام")];
    const input = document.querySelector('input[type="search"]');
    input.value = "تطوير";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.advanceTimersByTimeAsync(150); // > DEBOUNCE_MS (120)

    const panel = document.querySelector(".keepit-search-enhance");
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain("أدوات التطوير");
    expect(panel.textContent).not.toContain("وصفات الطعام");

    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(150);
    expect(panel.hidden).toBe(true);
  });

  it("لا يُنشئ لوحة يتيمة مكرَّرة إذا أُعيد إنشاء حقل البحث داخل نفس الغلاف (كما يحدث فعليًا في popup)", async () => {
    const wrapper = document.querySelector(".popup__search");
    expect(document.querySelectorAll(".keepit-search-enhance")).toHaveLength(1);

    // يحاكي buildListScreen(): الغلاف نفسه يبقى، لكن حقل البحث يُستبدَل بعنصر جديد تمامًا
    const oldInput = wrapper.querySelector("input");
    const newInput = document.createElement("input");
    newInput.type = "search";
    oldInput.replaceWith(newInput);

    await vi.advanceTimersByTimeAsync(0); // يمنح MutationObserver فرصة لتشغيل معاودته

    expect(document.querySelectorAll(".keepit-search-enhance")).toHaveLength(1); // لا لوحتان
  });
});
