/**
 * item-manager/order.js
 * ---------------------------------------------------------------------------
 * دوال خالصة لحساب ترتيب معرّفات العناصر داخل تصنيف؛ لا تلمس DOM ولا التخزين.
 */

/**
 * ينقل عنصرًا إلى موضع رقمي (1 = الأول). الرقم خارج المدى يُقصّ لأقرب حد.
 * @param {string[]} ids @param {string} itemId @param {number} position
 * @returns {string[]}
 */
export function moveToPosition(ids, itemId, position) {
  if (!ids.includes(itemId) || !Number.isFinite(position)) return ids.slice();
  const index = Math.max(1, Math.min(Math.trunc(position), ids.length)) - 1;
  const next = ids.filter((id) => id !== itemId);
  next.splice(index, 0, itemId);
  return next;
}

/**
 * يضع العنصر المسحوب قبل العنصر الهدف أو بعده. الوضع «بعد» ضروري للسحب لأسفل
 * ولنقل عنصر إلى آخر القائمة، وهو ما كان مستحيلًا حين كان الإدراج «قبل» فقط.
 * @param {string[]} ids @param {string} draggedId @param {string} targetId @param {boolean} [placeAfter]
 * @returns {string[]}
 */
export function reorderByDrag(ids, draggedId, targetId, placeAfter = false) {
  if (draggedId === targetId || !ids.includes(draggedId) || !ids.includes(targetId)) return ids.slice();
  const next = ids.filter((id) => id !== draggedId);
  const targetIndex = next.indexOf(targetId);
  next.splice(placeAfter ? targetIndex + 1 : targetIndex, 0, draggedId);
  return next;
}
