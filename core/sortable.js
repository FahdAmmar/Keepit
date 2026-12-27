// Drag-and-drop and Alt+arrow ordering. Listeners are delegated to the list, so redrawing rows adds none.
const MIME = 'application/x-keepit';
const KEYS = ['ArrowUp', 'ArrowDown', 'Home', 'End'];
let drag = null; // { kind, id } of the row being dragged

/** Places `id` before or after `targetId`. */
export function dropOrder(ids, id, targetId, after) {
  if (id === targetId || !ids.includes(id) || !ids.includes(targetId)) return ids;
  const next = ids.filter((entry) => entry !== id);
  next.splice(next.indexOf(targetId) + (after ? 1 : 0), 0, id);
  return next;
}

/** Order after pressing `key` on `id`, or null when nothing would change. */
export function keyOrder(ids, id, key) {
  const from = ids.indexOf(id);
  const to = { ArrowUp: from - 1, ArrowDown: from + 1, Home: 0, End: ids.length - 1 }[key];
  if (from < 0 || to === undefined || to === from || to < 0 || to >= ids.length) return null;
  const next = ids.filter((entry) => entry !== id);
  next.splice(to, 0, id);
  return next;
}

/**
 * @param list element holding `li[data-id]` rows; only rows with draggable=true take part.
 * @param ids returns every id in display order (including rows not drawn yet).
 * @param accepts / onDropInto optional: dropping another kind of row ONTO a row of this list.
 */
export function makeSortable(list, { kind, ids, onReorder, accepts, onDropInto }) {
  // Only direct children count, so a list of collections and the site lists nested inside it do not mix.
  const rowOf = (event) => {
    const row = (event.target.closest ? event.target : event.target.parentElement)?.closest('li[data-id]');
    return row?.parentElement === list ? row : null;
  };
  const clear = () => list.querySelectorAll('[data-drop]').forEach((row) => delete row.dataset.drop);

  list.addEventListener('dragstart', (event) => {
    const row = rowOf(event);
    if (!row?.draggable) return;
    drag = { kind, id: row.dataset.id };
    event.dataTransfer.clearData();
    event.dataTransfer.setData(MIME, drag.id);
    event.dataTransfer.effectAllowed = 'move';
    row.classList.add('is-dragging');
  });
  list.addEventListener('dragover', (event) => {
    const row = rowOf(event);
    if (!row || !drag || !event.dataTransfer.types.includes(MIME)) return;
    const into = drag.kind !== kind;
    if (into ? !accepts?.(drag, row.dataset.id) : !row.draggable) return;
    event.preventDefault();
    clear();
    const box = row.getBoundingClientRect();
    row.dataset.drop = into ? 'into' : event.clientY > box.top + box.height / 2 ? 'after' : 'before';
  });
  list.addEventListener('dragleave', (event) => { if (!list.contains(event.relatedTarget)) clear(); });
  list.addEventListener('drop', (event) => {
    const row = rowOf(event);
    const where = row?.dataset.drop;
    clear();
    if (!drag || !where) return;
    event.preventDefault();
    const dragged = drag;
    drag = null;
    if (where === 'into') { onDropInto(dragged, row.dataset.id); return; }
    const current = ids();
    const next = dropOrder(current, dragged.id, row.dataset.id, where === 'after');
    if (next.join() !== current.join()) onReorder(next);
  });
  list.addEventListener('dragend', (event) => {
    rowOf(event)?.classList.remove('is-dragging');
    drag = null;
    clear();
  });
  list.addEventListener('keydown', async (event) => {
    const row = rowOf(event);
    if (!row?.draggable || !event.altKey || !KEYS.includes(event.key)) return;
    event.preventDefault(); // Alt+Home would otherwise leave the page
    const { id } = row.dataset;
    const next = keyOrder(ids(), id, event.key);
    if (!next) return;
    await onReorder(next);
    requestAnimationFrame(() => document.querySelector(`li[data-id="${CSS.escape(id)}"] :is(a, button)`)?.focus());
  });
}
