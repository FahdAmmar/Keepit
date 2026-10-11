/**
 * Inserts a toolbar button at a fixed position (`data-keepit-order`), so the
 * order no longer depends on which panel finishes its async setup first.
 * Children without an order stay where they are.
 * @param {Element} container
 * @param {HTMLElement} element - must have `dataset.keepitOrder` set
 */
export function insertInOrder(container, element) {
  const order = Number(element.dataset.keepitOrder);
  const next = [...container.children].find((child) => Number(/** @type {HTMLElement} */ (child).dataset.keepitOrder ?? -1) > order);
  container.insertBefore(element, next ?? null);
}
