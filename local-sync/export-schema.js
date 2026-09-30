/**
 * local-sync/export-schema.js
 * ---------------------------------------------------------------------------
 * يبني نفس صيغة JSON التي تنتجها ميزة "تصدير" المدمجة في Keepit تمامًا
 * (راجع options/main.js: الدوال المسؤولة عن exportAllAction). الالتزام
 * بنفس الصيغة قرار مقصود:
 *
 *   1) الملف الناتج هنا صالح لإعادة الاستيراد داخل Keepit مباشرة (زر
 *      "استيراد" في صفحة الإعدادات يقبله كما هو) أو أي أداة متوافقة.
 *   2) مصدر حقيقة واحد لتعريف "ما الذي يعنيه تصدير بيانات Keepit"، بدل
 *      نسخة موازية قد تنحرف عنها بمرور الوقت.
 *
 * ملاحظة: نتجاهل عمدًا id وupdatedAt (بيانات تشغيلية بحتة لا معنى لمزامنتها
 * بين متصفحات). أما pinned وcreatedAt فنُدرجهما هنا خلافًا لميزة "تصدير"
 * اليدوية الأصلية (التي لا تزال تتجاهلهما) — لأن هدف local-sync تحديدًا هو
 * تطابق كامل بين المتصفحات: أي مجموعة مثبَّتة يجب أن تبقى مثبَّتة في كل
 * مكان، وترتيب عرض "الأحدث/الأقدم أولًا" (shared/collection-view.js)
 * يعتمد createdAt فيحتاج نفس تاريخ الإنشاء أينما ظهر.
 */

/**
 * @param {{ collections?: Array<any> }} state - القيمة الخام لمفتاح keepit:state
 */
export function buildExportPayload(state) {
  const collections = Array.isArray(state?.collections) ? state.collections : [];
  return {
    app: "keepit",
    formatVersion: 1,
    exportedAt: Date.now(),
    collections: collections.map(mapCollection),
  };
}

function mapCollection(collection) {
  const items = Array.isArray(collection?.items) ? collection.items : [];
  return {
    name: collection?.name ?? "",
    color: collection?.color ?? "indigo",
    pinned: Boolean(collection?.pinned),
    // منذ 1.15.0: نمطا الفرز "الأحدث/الأقدم أولًا" (shared/collection-view.js)
    // يعتمدان createdAt، فبقاؤه خارج التصدير كان يعني ترتيب عرض مختلف بين
    // المتصفحات لتلك الأنماط تحديدًا رغم تطابق كل شيء آخر — بخلاف id
    // وupdatedAt، فهذا الحقل له أثر مرئي فعلي يستحق المزامنة.
    createdAt: Number.isFinite(collection?.createdAt) ? collection.createdAt : Date.now(),
    items: [...items]
      .sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
      .map(mapItem),
  };
}

function mapItem(item) {
  return {
    url: item?.url ?? "",
    title: item?.title ?? "",
    ...(item?.faviconUrl ? { faviconUrl: item.faviconUrl } : {}),
    ...(item?.note ? { note: item.note } : {}),
    createdAt: item?.createdAt ?? Date.now(),
  };
}
