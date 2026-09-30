/**
 * local-sync/merge-pull.js
 * ---------------------------------------------------------------------------
 * الجزء المقابل لـ writer.js لكن بالاتجاه المعاكس: "اسحب أي تغييرات في
 * الملف المحلي لم تصل بعد إلى هذا المتصفح، وادمجها في keepit:state."
 *
 * لماذا هذا الملف تحديدًا يحتاج DOM (وبالتالي offscreen أو صفحة حقيقية)؟
 * لقراءة الملف عبر File System Access API فقط (نفس سبب writer.js). أما
 * الدمج نفسه فمنطق JS عادي، لكنه يعتمد على globalThis.KeepitDedup (من
 * shared/dedup.js) — لذلك أي مستند يستدعي هذه الدالة يجب أن يكون قد حمّل
 * shared/dedup.js أولًا كسكربت كلاسيكي (راجع offscreen.html وoptions/index.html
 * وpopup/index.html، وكلاهما يحمّله فعلًا).
 *
 * سياسة الدمج (mode):
 *   - "merge" (افتراضي): يُضيف فقط ما هو جديد في الملف؛ لا يحذف شيئًا محليًا
 *     أبدًا. آمن دائمًا، لكنه لا ينقل عمليات الحذف من متصفح آخر.
 *   - "replace": يجعل محتوى الملف هو الحقيقة الكاملة ويستبدل به مجموعات هذا
 *     المتصفح، بما يشمل نقل الحذف. يُستخدَم فقط إن اختاره المستخدم صراحةً.
 *
 * لا حلقة تغذية راجعة لا نهائية: بعد كتابة keepit:state هنا، سيُشغّل ذلك
 * مستمع الكتابة التلقائية (background/local-sync-sw/controller.js) فيعيد
 * كتابة الملف — لكن المحتوى الجديد سيطابق (من ناحية بنيوية) ما سحبناه للتو،
 * فلن يكتشف فحص السحب التالي أي اختلاف، ويتوقف الدوران.
 */
import { readStateFromLocalFolder } from "./reader.js";
import { toInternalCollections } from "./import-schema.js";
import { buildExportPayload } from "./export-schema.js";
import { exportCollectionsEqual } from "./compare.js";
import { KEEPIT_STATE_KEY, PULL_MODE, SYNC_ERRORS } from "./constants.js";
import { COLLECTION_VIEW_KEY, normalizeCollectionView, setCollectionSortMode } from "../shared/collection-view.js";

/** أقصى عدد محاولات عند اكتشاف تغيّر متزامن في الحالة أثناء الحساب (راجع
 *  الشرح المطوَّل داخل pullFromLocalFolder) — رقم سخي مقابل عملية رخيصة
 *  جدًا (قراءة محلية + دمج في الذاكرة)، فلا كلفة حقيقية للسخاء هنا. */
const MAX_WRITE_ATTEMPTS = 5;

/**
 * @param {{ fileName?: string, mode?: string }} params
 * @returns {Promise<
 *   | { ok: true, changed: false }
 *   | { ok: true, changed: true, addedCollections: number, addedItems: number }
 *   | { ok: false, error: string }
 * >}
 */
export async function pullFromLocalFolder({ fileName, mode }) {
  const readResult = await readStateFromLocalFolder({ fileName });
  if (!readResult.ok) return readResult;
  if (readResult.collections === null) return { ok: true, changed: false }; // لا ملف بعد، لا شيء لسحبه

  // تفضيل "نمط عرض" المجموعات (يدوي/المثبّتة أولًا/الأبجدي...) قيمة عرض
  // بسيطة لا تتعارض أبدًا (بخلاف مصفوفة المجموعات)، فلا حاجة لحلقة إعادة
  // المحاولة أدناه — فقط اعتماد ما في الملف إن اختلف، لتطابق كل المتصفحات
  // بصريًا لا بنيويًا فقط.
  await syncCollectionViewFromFile(readResult.collectionView);

  if (typeof globalThis.KeepitDedup?.mergeCollections !== "function") {
    // احترازي بحت: يعني أن shared/dedup.js لم يُحمَّل في هذا المستند، وهو
    // خطأ في الإعداد وليس حالة متوقعة أثناء التشغيل الطبيعي.
    console.error("[Keepit local sync] KeepitDedup unavailable in this document");
    return { ok: false, error: SYNC_ERRORS.INTERNAL_ERROR };
  }

  const useReplace = mode === PULL_MODE.REPLACE;
  const { collections: importedInternal } = toInternalCollections(readResult.collections);

  // ## لماذا حلقة محاولات، لا قراءة واحدة ثم كتابة مباشرة كما كان سابقًا
  //
  // هذه الدالة تعمل تلقائيًا كل دقيقتين بلا أي تدخل من المستخدم (راجع
  // background/local-sync-sw/controller.js#runPull)، بالتوازي التام مع أي
  // كتابة أخرى قد تحصل من سياق مختلف تمامًا (popup أو options) في نفس
  // اللحظة — إضافة موقع، حذف تصنيف، استعادة من السلة... إلخ. كل هذه
  // السياقات مستقلة تمامًا، ولا توجد "معاملة ذرّية" (transaction) في
  // chrome.storage.local تمنع تداخلها.
  //
  // النمط القديم (قراءة الحالة مرة واحدة، حساب الدمج، ثم الكتابة) كان
  // عرضة لسباق حقيقي: لو وصلت كتابة من سياق آخر بعد قراءتنا وقبل كتابتنا،
  // كانت كتابتنا (المبنية على حالة قديمة لا تعرف بتلك الكتابة) تستبدلها
  // بالكامل — فتُفقَد تلك الإضافة/التعديل صامتًا. والأسوأ: فحص سلة
  // المحذوفات (الذي يقارن كل قيمة قديمة/جديدة لـ keepit:state) كان يرى
  // ذلك الفقدان كـ"حذف تصنيف/موقع" حقيقي ويُسجّله في السلة، رغم أن
  // المستخدم لم يحذف شيئًا إطلاقًا — وهذا بالضبط العرض الذي كان يظهر
  // كـ"مجلدات محذوفة في السلة بلا حذف فعلي".
  //
  // الحل هنا تحقّق تفاؤلي (optimistic concurrency) بلا حاجة لإضافة رقم
  // إصدار للمخطط: نقرأ الحالة، نحسب الدمج، ثم *قبل الكتابة مباشرة* نعيد
  // القراءة؛ إن تطابقت مع ما استخدمناه للحساب (لا كتابة متزامنة حصلت)
  // نكتب بأمان. إن اختلفت، نعيد الحساب بأكمله من الحالة الجديدة بدل
  // الكتابة فوق تلك الكتابة المتزامنة.
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const localState = await getLocalState();
    const localExportCollections = buildExportPayload(localState).collections;

    // فحص سريع ورخيص: إن كان محتوى الملف مطابقًا تمامًا لما لدينا محليًا
    // (سواء لأننا نحن من كتبه، أو لأن متصفحًا آخر توافق مسبقًا)، لا داعي
    // لأي عمل إضافي (لا توليد معرّفات جديدة، لا كتابة إلى chrome.storage).
    if (exportCollectionsEqual(readResult.collections, localExportCollections)) {
      return { ok: true, changed: false };
    }

    const mergeResult = globalThis.KeepitDedup.mergeCollections(
      useReplace ? [] : (localState.collections ?? []),
      importedInternal,
    );

    // ملف المزامنة هو المرجع الموحَّد للترتيب بين كل المتصفحات — تثبيت
    // مجموعة وسحبها-وإفلاتها كلاهما مجرد تغيير في موضعها ضمن المصفوفة
    // (راجع options/main.js وshared/collection-order-store.js)، وهذا
    // التغيير يصل الملف عبر buildExportPayload تمامًا مثل أي تعديل آخر.
    // بدون هذه الخطوة، كان mergeCollections يُبقي كل مجموعة موجودة مسبقًا
    // في مكانها المحلي القديم (فقط يُلحق الجديد كليًا في الآخِر)، فيظل كل
    // متصفح على ترتيبه/تثبيته الخاص إلى الأبد بدل التقارب. المطابقة هنا
    // بالاسم المطوَّع لأن المعرّف تشغيلي بحت ولا يُزامَن عمدًا (راجع تعليق
    // export-schema.js).
    const orderedMerged = reorderToMatchFile(mergeResult.merged, readResult.collections);

    // فحص أمان: قد يُنتج الدمج نفس المحتوى الحالي فعليًا (مثلًا كان كل ما
    // في الملف موجودًا محليًا أصلًا تحت ترتيب/تنسيق مختلف قليلًا). لا نكتب
    // في هذه الحالة لتفادي دورة كتابة/سحب لا طائل منها.
    const mergedExportShape = buildExportPayload({ collections: orderedMerged }).collections;
    if (exportCollectionsEqual(mergedExportShape, localExportCollections)) {
      return { ok: true, changed: false };
    }

    const newState = {
      schemaVersion: localState.schemaVersion ?? 1,
      collections: orderedMerged,
      lastUsedCollectionId: useReplace
        ? (orderedMerged[0]?.id ?? null)
        : (localState.lastUsedCollectionId ?? orderedMerged[0]?.id ?? null),
    };

    // التحقق التفاؤلي: أعد القراءة الآن، مباشرة قبل الكتابة (بلا أي await
    // آخر بينهما وبين setLocalState أسفل هذا الشرط)، لتضييق نافذة السباق
    // لأقصى حد عملي ممكن بلا دعم معاملات حقيقي من المنصة.
    const freshState = await getLocalState();
    const freshExportShape = buildExportPayload(freshState).collections;
    if (!exportCollectionsEqual(freshExportShape, localExportCollections)) {
      continue; // تغيّرت الحالة أثناء حسابنا — أعد المحاولة كاملة من الحالة الجديدة
    }

    await setLocalState(newState);

    const addedCollections = countNewCollections(localExportCollections, mergedExportShape);
    const addedItems = countNewItems(localState.collections ?? [], orderedMerged);

    return { ok: true, changed: true, addedCollections, addedItems };
  }

  // استُنفدت كل المحاولات — تزامن كثيف جدًا وغير متوقَّع عمليًا (يتطلّب
  // كتابات متلاحقة على keepit:state كل جزء من الثانية باستمرار). لا نكتب
  // شيئًا بدل المخاطرة بفقدان بيانات؛ ليست حالة خطأ فعلية تستحق إزعاج
  // المستخدم — الدورة الدورية التالية (خلال دقيقتين) ستنجح بمجرد هدوء
  // الكتابات المتزامنة.
  console.warn("[Keepit local sync] pull skipped after repeated concurrent writes; will retry next cycle");
  return { ok: true, changed: false };
}

/** @returns {Promise<KeepitState>} */
async function getLocalState() {
  const data = /** @type {{[k: string]: KeepitState | undefined}} */ (await chrome.storage.local.get(KEEPIT_STATE_KEY));
  return data[KEEPIT_STATE_KEY] ?? { schemaVersion: 1, collections: [], lastUsedCollectionId: null };
}

/** @param {any} state */
async function setLocalState(state) {
  await chrome.storage.local.set({ [KEEPIT_STATE_KEY]: state });
}

/**
 * يعتمد نمط عرض المجموعات (يدوي/المثبّتة أولًا/الأبجدي...) من ملف
 * المزامنة إن اختلف عن القيمة المحلية، حتى تتطابق كل المتصفحات بصريًا لا
 * بنيويًا فقط. قيمة عرض بسيطة مستقلة عن keepit:state، فلا حاجة لأي تحقّق
 * تفاؤلي هنا كما في حلقة دمج المجموعات أعلاه.
 * @param {unknown} fileSortMode - readResult.collectionView (قد لا يوجد
 *   إطلاقًا في ملف كتبه إصدار أقدم من الإضافة قبل هذه الميزة)
 */
async function syncCollectionViewFromFile(fileSortMode) {
  if (typeof fileSortMode !== "string") return;
  const normalized = normalizeCollectionView({ sortMode: fileSortMode });
  const current = /** @type {{[k: string]: {sortMode?: string} | undefined}} */ (
    await chrome.storage.local.get(COLLECTION_VIEW_KEY)
  );
  if (current[COLLECTION_VIEW_KEY]?.sortMode !== normalized.sortMode) {
    await setCollectionSortMode(normalized.sortMode);
  }
}

/**
 * يعيد ترتيب نتيجة الدمج لتطابق ترتيب ملف المزامنة — المرجع الموحَّد بين
 * كل المتصفحات لكل من الترتيب اليدوي والتثبيت (كلاهما مجرد موضع في
 * المصفوفة). المطابقة بالاسم المطوَّع لأن المعرّف تشغيلي بحت ولا يُزامَن
 * (راجع تعليق export-schema.js). أي مجموعة محلية لم تصل الملف بعد (تغيير
 * محلي لم يُدفَع بعد — نادر عمليًا لأن الدفع يسبق كل سحب) تبقى في آخر
 * القائمة بترتيبها النسبي بدل فقدانها من العرض.
 * @param {any[]} merged - نتيجة globalThis.KeepitDedup.mergeCollections
 * @param {any[]} fileCollectionsInOrder - readResult.collections الخام
 * @returns {any[]}
 */
function reorderToMatchFile(merged, fileCollectionsInOrder) {
  const fileIndexByName = new Map();
  fileCollectionsInOrder.forEach((c, index) => {
    const key = globalThis.KeepitDedup.normalizeName(c?.name);
    if (key && !fileIndexByName.has(key)) fileIndexByName.set(key, index);
  });

  return merged
    .map((collection, originalIndex) => ({ collection, originalIndex }))
    .sort((a, b) => {
      const fileIndexA = fileIndexByName.get(globalThis.KeepitDedup.normalizeName(a.collection.name)) ?? Infinity;
      const fileIndexB = fileIndexByName.get(globalThis.KeepitDedup.normalizeName(b.collection.name)) ?? Infinity;
      return fileIndexA - fileIndexB || a.originalIndex - b.originalIndex;
    })
    .map((entry) => entry.collection);
}

/**
 * عدّ تقريبي (لغرض رسالة نجاح فقط، ليس منطقًا حرجًا) لعدد التصنيفات
 * الجديدة التي ظهرت بعد الدمج ولم تكن موجودة قبله.
 */
function countNewCollections(before, after) {
  const beforeNames = new Set(before.map((c) => normalizeForCount(c.name)));
  return after.filter((c) => !beforeNames.has(normalizeForCount(c.name))).length;
}

/** نفس الفكرة لكن على مستوى إجمالي عدد المواقع داخل كل التصنيفات. */
function countNewItems(beforeInternalCollections, afterInternalCollections) {
  const before = beforeInternalCollections.reduce((n, c) => n + (c.items?.length ?? 0), 0);
  const after = afterInternalCollections.reduce((n, c) => n + (c.items?.length ?? 0), 0);
  return Math.max(0, after - before);
}

function normalizeForCount(name) {
  return String(name ?? "").trim().toLowerCase();
}
