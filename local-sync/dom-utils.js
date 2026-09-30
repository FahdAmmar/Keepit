/**
 * local-sync/dom-utils.js
 * ---------------------------------------------------------------------------
 * أدوات DOM عامة قابلة لإعادة الاستخدام، منفصلة عمدًا عن منطق لوحة
 * المزامنة نفسها (فصل الاهتمامات — الواجهة العامة هنا لا تعرف شيئًا عن
 * Keepit تحديدًا).
 */

/**
 * ينتظر ظهور عنصر يطابق selector داخل root، ثم يُرجعه ويفصل المراقب
 * فورًا (لا نُبقي MutationObserver يعمل إلى الأبد — أداء ونظافة ذاكرة).
 * يُستخدَم لأن صفحة الخيارات تُبنى ديناميكيًا بواسطة main.js، وقد لا يكون
 * شريط الأدوات جاهزًا بعد وقت تحميل هذا السكربت.
 *
 * @param {string} selector
 * @param {{ root?: ParentNode, timeoutMs?: number }} [options]
 * @returns {Promise<Element | null>} null إن انتهت المهلة دون ظهور العنصر
 */
export function waitForElement(selector, { root = document, timeoutMs = 15000 } = {}) {
  const existing = root.querySelector(selector);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const el = root.querySelector(selector);
      if (!el) return;
      cleanup();
      resolve(el);
    });

    const timer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, timeoutMs);

    function cleanup() {
      observer.disconnect();
      clearTimeout(timer);
    }

    observer.observe(root === document ? document.documentElement : root, {
      childList: true,
      subtree: true,
    });
  });
}

/**
 * يُبقي عنصرًا (عادة زر تفعيل لوحة) مُلحَقًا بأول عنصر يطابق selector،
 * حتى لو انفصل عن المستند لاحقًا. صفحة الخيارات تُعيد بناء شريط الأدوات
 * (main.js، الحزمة الأصلية) عند تبديل اللغة **أو** الوضع الليلي/النهاري —
 * كلاهما يستدعي دالة عرض شريط الأدوات نفسها، فتُنشئ عنصر DOM **جديدًا
 * بالكامل** بنفس الصنف .options__topbar-actions بدل تعديل القديم في
 * مكانه. أي زر أُلحق يدويًا بالعنصر القديم يبقى موجودًا في الذاكرة لكن
 * يصبح غير متصل بالمستند، فيختفي بصريًا بصمت.
 *
 * **لماذا مراقب DOM دائم، لا معالج storage.onChanged**: المحاولة الأولى
 * كانت استدعاء إعادة الإلحاق من داخل معالج chrome.storage.onChanged
 * لمفتاحي keepit:locale وkeepit:theme (نفس اللحظة منطقيًا التي يُعاد فيها
 * بناء الشريط). تَحقّقنا عمليًا في متصفح Chromium حقيقي (لا محاكاة) أن
 * هذا الافتراض خاطئ: حدث storage.onChanged يصل إلى مستمعي نفس الصفحة
 * التي كتبت القيمة **قبل** أن ينتهي `.then(re)` من إعادة بناء الشريط، لا
 * بعده — فيجد المعالج الزر لا يزال متصلًا (لا شيء لإصلاحه)، ثم يُعاد بناء
 * الشريط بعد ذلك بلا أي حدث لاحق يُصلحه. النتيجة: الزر يختفي فعليًا رغم
 * وجود معالجة "صحيحة" ظاهريًا لكلا المفتاحين. الحل الوحيد الموثوق هو
 * مراقبة التغيير في DOM نفسه، لا حدث تخزين يُفترض أنه يتزامن معه.
 *
 * التكلفة محدودة عمدًا: مراقب واحد **مشترك** بين كل استدعاءات هذه الدالة
 * (بغض النظر عن عدد اللوحات)، لا مراقب منفصل لكل لوحة.
 *
 * @param {string} selector
 * @param {HTMLElement} el - نفس مرجع العنصر دائمًا؛ لا يُعاد بناؤه هنا، فقط
 *   يُعاد إلحاقه، فتبقى كل مستمعات الأحداث المُسجَّلة عليه سليمة.
 * @param {(container: Element, el: HTMLElement) => void} [insert] - استراتيجية
 *   الإلحاق (افتراضيًا append)؛ مرِّر (c, el) => c.prepend(el) للوحات التي
 *   تعتمد ترتيبًا محددًا لزرها ضمن الشريط.
 * @returns {() => void} دالة لإيقاف المراقبة لهذا العنصر تحديدًا (نادرًا ما
 *   تُستخدَم، لأن أزرار اللوحات تعيش طوال عمر الصفحة).
 */
/** @type {MutationObserver | null} */
let sharedTopbarObserver = null;
const topbarWatchers = new Set();

function ensureSharedTopbarObserver() {
  if (sharedTopbarObserver) return;
  sharedTopbarObserver = new MutationObserver(() => {
    for (const tryReattach of topbarWatchers) tryReattach();
  });
  sharedTopbarObserver.observe(document.body, { childList: true, subtree: true });
}

export function keepAttached(selector, el, insert = (container, element) => container.append(element)) {
  const tryReattach = () => {
    if (el.isConnected) return;
    const container = document.querySelector(selector);
    if (container && !container.contains(el)) insert(container, el);
  };
  topbarWatchers.add(tryReattach);
  ensureSharedTopbarObserver();
  return () => topbarWatchers.delete(tryReattach);
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// حوارات متداخلة أمر حقيقي وشائع هنا (مثلًا confirmDestructive يُفتَح فوق
// لوحة سلة المحذوفات/النسخ الاحتياطية نفسها، وكلتاهما openAccessibleDialog).
// معالج keydown مستقل لكل حوار على document كان يعني: عند فتح حوارين، كلا
// المعالجَين يُستدعيان لأي ضغطة — الأقدم (اللوحة) يُغلَق نفسه أيضًا فور
// Escape المقصود لإغلاق الحوار الأحدث فقط فوقه (تحقّقنا من هذا فعليًا عبر
// اختبار قبل هذا الإصلاح، لا افتراضًا). مكدّس + معالج واحد مشترك يوجّه كل
// حدث للحوار الأعلى فقط يحل هذا جذريًا — نفس فكرة sharedTopbarObserver
// أعلاه بالضبط، لمشكلة مماثلة (تنسيق حالة مشتركة بين استدعاءات متعددة).
/** @type {Array<(event: KeyboardEvent) => void>} */
const dialogKeydownStack = [];
let sharedDialogKeydownListenerAdded = false;

function ensureSharedDialogKeydownListener() {
  if (sharedDialogKeydownListenerAdded) return;
  sharedDialogKeydownListenerAdded = true;
  document.addEventListener(
    "keydown",
    (event) => {
      const top = dialogKeydownStack[dialogKeydownStack.length - 1];
      if (top) top(event);
    },
    true,
  );
}

/**
 * يبني نافذة حوار متاحة (overlay + dialog) مع حبس تركيز (focus trap)،
 * إغلاق بمفتاح Escape، إغلاق بالنقر على الخلفية، وإعادة التركيز إلى
 * العنصر الذي كان مُركَّزًا قبل الفتح عند الإغلاق. يُعيد استخدام أصناف
 * CSS الموجودة أصلاً في التطبيق (.overlay, .dialog, .dialog__header...)
 * للحفاظ على تطابق بصري كامل دون تكرار الأنماط.
 *
 * العنصر يُنشأ عند open() ويُزال بالكامل من DOM عند close() — لا نُبقي
 * عقدًا منفصلة (detached nodes) مرجعيتها حية بلا داعٍ بعد الإغلاق.
 *
 * @param {{
 *   titleId: string,
 *   titleText: string,
 *   bodyEl: HTMLElement,
 *   closeLabel: string,
 *   extraDialogClass?: string,
 *   onClose?: () => void,
 * }} config
 * @returns {{ overlayEl: HTMLDivElement, close: () => void }}
 */
export function openAccessibleDialog({ titleId, titleText, bodyEl, closeLabel, extraDialogClass, onClose }) {
  const previouslyFocused = /** @type {HTMLElement | null} */ (document.activeElement);

  const titleEl = document.createElement("h2");
  titleEl.className = "dialog__title";
  titleEl.id = titleId;
  titleEl.textContent = titleText;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn btn--icon";
  closeBtn.setAttribute("aria-label", closeLabel);
  closeBtn.title = closeLabel;
  closeBtn.append(buildCloseIcon());

  const headerEl = document.createElement("div");
  headerEl.className = "dialog__header";
  headerEl.append(titleEl, closeBtn);

  const dialogEl = document.createElement("div");
  dialogEl.className = extraDialogClass ? `dialog ${extraDialogClass}` : "dialog";
  dialogEl.setAttribute("role", "dialog");
  dialogEl.setAttribute("aria-modal", "true");
  dialogEl.setAttribute("aria-labelledby", titleId);
  dialogEl.append(headerEl, bodyEl);

  const overlayEl = document.createElement("div");
  overlayEl.className = "overlay";
  overlayEl.append(dialogEl);

  let closed = false;

  /** @param {KeyboardEvent} event */
  const handleKeydown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;

    // offsetParent === null filters out display:none elements.
    const focusable = /** @type {HTMLElement[]} */ (
      Array.from(dialogEl.querySelectorAll(FOCUSABLE_SELECTOR))
    ).filter((el) => el.offsetParent !== null);

    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  function close() {
    if (closed) return;
    closed = true;
    // Remove by identity: a dialog may close out of order (button click).
    const position = dialogKeydownStack.indexOf(handleKeydown);
    if (position !== -1) dialogKeydownStack.splice(position, 1);
    overlayEl.remove();
    onClose?.();
    previouslyFocused?.focus?.();
  }

  closeBtn.addEventListener("click", close);
  overlayEl.addEventListener("mousedown", (event) => {
    if (event.target === overlayEl) close();
  });

  dialogKeydownStack.push(handleKeydown);
  ensureSharedDialogKeydownListener();
  document.body.append(overlayEl);

  requestAnimationFrame(() => {
    if (closed) return;
    const firstFocusable = /** @type {HTMLElement | null} */ (dialogEl.querySelector(FOCUSABLE_SELECTOR));
    firstFocusable?.focus();
  });

  return { overlayEl, close };
}

/** Static "X" icon built with the DOM API (no innerHTML). */
function buildCloseIcon() {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("d", "M6 6l12 12M18 6L6 18");
  svg.append(path);
  return svg;
}

const TOAST_DURATION_MS = 2600;
const TOAST_STACK_ID = "keepit-toast-stack";

/**
 * Shows a short, non-blocking message. Text is set via textContent only.
 * @param {string} message
 * @param {"success" | "error" | "info"} [kind]
 */
export function showToast(message, kind = "success") {
  let stack = document.getElementById(TOAST_STACK_ID);
  if (!stack) {
    stack = document.createElement("div");
    stack.id = TOAST_STACK_ID;
    stack.className = "toast-stack";
    stack.setAttribute("role", "status");
    stack.setAttribute("aria-live", "polite");
    document.body.append(stack);
  }

  const toastEl = document.createElement("div");
  toastEl.className = `toast toast--${kind}`;
  const textEl = document.createElement("span");
  textEl.textContent = message;
  toastEl.append(textEl);
  stack.append(toastEl);

  const stackEl = stack;
  const dismiss = () => {
    clearTimeout(timer);
    toastEl.remove();
    if (!stackEl.hasChildNodes()) stackEl.remove();
  };
  const timer = setTimeout(dismiss, TOAST_DURATION_MS);
  toastEl.addEventListener("click", dismiss);
}

/**
 * Re-renders a container while keeping keyboard focus, caret position and
 * scroll offset. Rebuilding a panel body (replaceChildren) otherwise drops
 * focus to <body> and jumps the dialog back to the top (WCAG 2.4.3).
 *
 * Focus is restored by the element's `data-focus-key`. If that exact element
 * no longer exists (e.g. its row was deleted), focus goes to the element at
 * the same position, or to the last focusable one, so it stays in the panel.
 *
 * @param {HTMLElement} container
 * @param {() => void} render
 */
export function rerenderPreservingFocus(container, render) {
  const active = document.activeElement;
  const hadFocus = active instanceof HTMLElement && container.contains(active);
  const focusIndex = hadFocus ? listFocusable(container).indexOf(/** @type {HTMLElement} */ (active)) : -1;
  const focusKey = hadFocus ? (active.dataset.focusKey ?? "") : "";
  const selection =
    hadFocus && (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
      ? { start: active.selectionStart, end: active.selectionEnd }
      : null;

  const scroller = container.closest(".dialog");
  const scrollTop = scroller ? scroller.scrollTop : 0;

  render();

  if (scroller) scroller.scrollTop = scrollTop;
  if (!hadFocus) return;

  const focusable = listFocusable(container);
  const byKey = focusKey ? focusable.find((el) => el.dataset.focusKey === focusKey) : undefined;
  const target = byKey ?? focusable[Math.min(Math.max(focusIndex, 0), focusable.length - 1)];
  if (!target) return;

  target.focus({ preventScroll: true });
  if (byKey && selection && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
    try {
      target.setSelectionRange(selection.start, selection.end);
    } catch {
      // Some input types (e.g. number) do not support selection ranges.
    }
  }
}

/** @param {HTMLElement} container */
function listFocusable(container) {
  return /** @type {HTMLElement[]} */ (Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)));
}
