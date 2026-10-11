/**
 * True when a mutation batch added/removed a node that is, contains, or sits
 * inside an element matching `selector`. Lets observers skip unrelated DOM
 * churn instead of re-reading storage on every re-render.
 * @param {MutationRecord[]} mutations
 * @param {string} selector
 */
export function touchesSelector(mutations, selector) {
  for (const { target, addedNodes, removedNodes } of mutations) {
    if (target instanceof Element && target.closest(selector)) return true;
    for (const nodes of [addedNodes, removedNodes]) {
      for (const node of nodes) {
        if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) return true;
      }
    }
  }
  return false;
}
