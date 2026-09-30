import { afterEach, describe, expect, it } from "vitest";
import { keepAttached, openAccessibleDialog } from "./dom-utils.js";

// انتكاسة سابقة: كان الإصلاح الأول يعتمد على معالج chrome.storage.onChanged
// لإعادة إلحاق زر اللوحة بعد إعادة بناء شريط الأدوات. تحقّقنا في متصفح
// Chromium حقيقي أن هذا الافتراض خاطئ: حدث storage.onChanged يصل إلى نفس
// الصفحة التي كتبت القيمة *قبل* أن تنتهي إعادة بناء الشريط، لا بعده — فلا
// يجد المعالج شيئًا يُصلحه، ثم يُعاد بناء الشريط لاحقًا بلا أي حدث يُصلحه.
// keepAttached() تحل هذا جذريًا بمراقبة DOM نفسه، لا حدثًا يُفترض تزامنه.

/** يحاكي بالضبط ما تفعله options/main.js عند تبديل الثيم أو اللغة: تبني
 *  عنصر حاوية جديدًا بالكامل بنفس الصنف وتستبدل القديم به. */
function rebuildContainer(oldContainer, className) {
  const fresh = document.createElement("div");
  fresh.className = className;
  oldContainer.replaceWith(fresh);
  return fresh;
}

// keepAttached تستخدم مراقبًا مشتركًا واحدًا على مستوى الوحدة، يبقى نشطًا
// طوال حياة العملية. لتفادي تسرّب مراقبين بين الاختبارات (يتفاعل أحدها مع
// طفرات اختبار آخر)، نُوقف كل مراقب أنشأه الاختبار الحالي فور انتهائه.
let activeStops = [];
function trackedKeepAttached(...args) {
  const stop = keepAttached(...args);
  activeStops.push(stop);
  return stop;
}

describe("keepAttached", () => {
  afterEach(() => {
    activeStops.forEach((stop) => stop());
    activeStops = [];
  });

  it("يعيد إلحاق العنصر بعد إعادة بناء الحاوية بالكامل (بلا أي حدث تخزين)", async () => {
    document.body.innerHTML = `<div class="topbar"></div>`;
    let container = document.querySelector(".topbar");
    const button = document.createElement("button");
    button.textContent = "Trash";
    container.append(button);

    trackedKeepAttached(".topbar", button);

    container = rebuildContainer(container, "topbar");
    expect(button.isConnected).toBe(false); // فُقد مؤقتًا، كما في التطبيق الحقيقي

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(button.isConnected).toBe(true);
    expect(container.contains(button)).toBe(true);
  });

  it("يعمل عبر عدة دورات إعادة بناء متتالية، لا مرة واحدة فقط", async () => {
    document.body.innerHTML = `<div class="topbar"></div>`;
    let container = document.querySelector(".topbar");
    const button = document.createElement("button");
    container.append(button);
    trackedKeepAttached(".topbar", button);

    for (let i = 0; i < 3; i++) {
      container = rebuildContainer(container, "topbar");
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(container.contains(button)).toBe(true);
    }
  });

  it("يحترم استراتيجية الإلحاق المخصَّصة (prepend بدل append الافتراضية)", async () => {
    document.body.innerHTML = `<div class="topbar"></div>`;
    let container = document.querySelector(".topbar");
    const button = document.createElement("button");
    button.id = "sync-btn";
    container.append(button);
    trackedKeepAttached(".topbar", button, (c, el) => c.prepend(el));

    container = rebuildContainer(container, "topbar");
    container.append(document.createElement("span")); // تُنشأ الحاوية الجديدة بمحتوى آخر أولًا، كالتطبيق الحقيقي
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.firstElementChild.id).toBe("sync-btn");
  });

  it("لا يفعل شيئًا إذا كان العنصر متصلًا بالفعل (لا إعادة إلحاق غير ضرورية)", async () => {
    document.body.innerHTML = `<div class="topbar"></div>`;
    const container = document.querySelector(".topbar");
    const button = document.createElement("button");
    container.append(button);
    trackedKeepAttached(".topbar", button);

    // تحريك عنصر آخر في المستند (طفرة DOM غير متعلقة) يجب ألا يزعزع الزر
    const other = document.createElement("div");
    document.body.append(other);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.children[0]).toBe(button);
    expect(container.children.length).toBe(1);
  });

  it("توقف المراقبة لعنصر مُعيَّن عبر دالة الإلغاء المُعادة دون التأثير على غيره", async () => {
    document.body.innerHTML = `<div class="topbar"></div>`;
    let container = document.querySelector(".topbar");
    const buttonA = document.createElement("button");
    const buttonB = document.createElement("button");
    container.append(buttonA, buttonB);

    const stopA = trackedKeepAttached(".topbar", buttonA);
    trackedKeepAttached(".topbar", buttonB);
    stopA();

    container = rebuildContainer(container, "topbar");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.contains(buttonA)).toBe(false);
    expect(container.contains(buttonB)).toBe(true);
  });
});

describe("openAccessibleDialog", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function open(onClose) {
    return openAccessibleDialog({
      titleId: `t-${Math.random()}`,
      titleText: "عنوان",
      bodyEl: document.createElement("div"),
      closeLabel: "إغلاق",
      onClose,
    });
  }

  function pressEscape() {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  }

  it("Escape يُغلق حوارًا واحدًا ويستدعي onClose", () => {
    let closed = false;
    open(() => (closed = true));
    pressEscape();
    expect(closed).toBe(true);
  });

  it(
    "حوار متداخل فوق حوار آخر مفتوح (مثل تأكيد فوق لوحة): Escape يُغلق العلوي فقط، لا كليهما معًا " +
      "(انتكاسة سابقة فعلية — راجع تعليق dialogKeydownStack في dom-utils.js)",
    () => {
      let outerClosed = false;
      let innerClosed = false;
      open(() => (outerClosed = true));
      open(() => (innerClosed = true));

      pressEscape();
      expect(innerClosed).toBe(true);
      expect(outerClosed).toBe(false);

      pressEscape(); // الآن الحوار الخارجي هو الوحيد المتبقي، فيُغلَق هو
      expect(outerClosed).toBe(true);
    },
  );

  it("إغلاق حوار داخلي بطريقة أخرى (لا Escape) لا يُفسد ترتيب مكدّس الحوارات المتبقية", () => {
    let outerClosed = false;
    let innerClosed = false;
    open(() => (outerClosed = true));
    const { close: closeInner } = open(() => (innerClosed = true));

    closeInner(); // إغلاق مباشر (مثلًا بزر الإغلاق)، لا عبر لوحة المفاتيح
    expect(innerClosed).toBe(true);
    expect(outerClosed).toBe(false);

    pressEscape(); // يجب أن يصل الآن للحوار الخارجي المتبقي فعليًا
    expect(outerClosed).toBe(true);
  });

  it("Tab من آخر عنصر قابل للتركيز يلف إلى أول عنصر داخل الحوار (حبس التركيز)", () => {
    const bodyEl = document.createElement("div");
    const first = document.createElement("button");
    const last = document.createElement("button");
    bodyEl.append(first, last);
    openAccessibleDialog({ titleId: "t", titleText: "عنوان", bodyEl, closeLabel: "إغلاق" });

    // jsdom لا يحسب تخطيطًا فعليًا فيبقي offsetParent null دائمًا؛ الكود
    // الحقيقي يستخدمه لتصفية العناصر المخفية (display:none) عن حبس التركيز
    // — قيمة وهمية هنا لمحاكاة "مرئي" فقط، لا تغيير في السلوك المُختبَر.
    Object.defineProperty(first, "offsetParent", { value: bodyEl, configurable: true });
    Object.defineProperty(last, "offsetParent", { value: bodyEl, configurable: true });

    last.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(event);

    expect(document.activeElement).toBe(first);
  });
});
