// Small DOM helpers shared by the popup and the manager.
// Text is only ever added with textContent / text nodes, never as HTML.

import { icon } from './icons.js';
import { getLocale, t } from './i18n.js';
import { COLORS, hostOf, isHttpUrl } from './model.js';

export { icon };

/** h('div', { class: 'x', onClick: fn }, child, 'text') */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'for' || key.startsWith('aria-') || key === 'role' || key === 'tabindex') el.setAttribute(key, value === true ? '' : value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((child) => child != null && child !== false));
  return el;
}

export const $ = (selector, root = document) => root.querySelector(selector);

export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// ---------------------------------------------------------------------------
// Collection look: colour + a distinct shape, so colour is never the only signal
// ---------------------------------------------------------------------------

const GLYPHS = { indigo: '◆', sky: '●', violet: '✦', emerald: '■', amber: '★', rose: '✿', slate: '◇' };

export function colorTile(color, extraClass = '') {
  return h('span', { class: `tile ${extraClass}`, dataset: { color }, 'aria-hidden': 'true' }, GLYPHS[color] ?? GLYPHS.indigo);
}

export function colorPicker(selected, onPick) {
  const wrap = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': t('collection.color') });
  for (const color of COLORS) {
    const button = h('button', {
      type: 'button',
      class: 'swatch',
      role: 'radio',
      'aria-checked': String(color === selected),
      'aria-label': t(`color.${color}`),
      title: t(`color.${color}`),
      dataset: { color },
      onClick: () => {
        for (const other of wrap.children) other.setAttribute('aria-checked', String(other === button));
        onPick(color);
      },
    }, GLYPHS[color]);
    wrap.append(button);
  }
  return wrap;
}

// ---------------------------------------------------------------------------
// Site icons. By default every site gets a coloured letter (no permission, no requests, no memory).
// When the person turns on "Show site icons" the optional `favicon` permission is granted and the browser's
// own local icon cache is used on top of the letter. No request is ever sent to a saved site.
// ---------------------------------------------------------------------------

let showBrowserIcons = false;

/** Called by the pages once they know whether the optional `favicon` permission is granted. */
export const setBrowserIcons = (enabled) => { showBrowserIcons = Boolean(enabled); };

const failedFavicons = new Set();
const isDataImage = (value) => typeof value === 'string' && value.startsWith('data:image/');

export function siteIcon(item, size = 32) {
  const host = hostOf(item.url) || '?';
  const hue = hueOf(host);
  const letter = h('span', { class: 'fav__letter', style: `--hue:${hue}` }, host[0].toUpperCase());
  const wrap = h('span', { class: 'fav', 'aria-hidden': 'true' }, letter);
  if (!isHttpUrl(item.url)) return wrap;

  // An icon stored inline by an older version needs no permission (data: only, so nothing is fetched).
  const inline = isDataImage(item.faviconUrl) ? item.faviconUrl : '';
  if (!showBrowserIcons) {
    if (inline) wrap.append(h('img', { src: inline, alt: '', width: 20, height: 20, decoding: 'async' }));
    return wrap;
  }

  // Re-rendering a long list must not keep asking the browser for icons it does not have.
  const faviconKey = `${host}|${size}`;
  if (failedFavicons.has(faviconKey)) {
    if (inline) wrap.append(h('img', { src: inline, alt: '', width: 20, height: 20, decoding: 'async' }));
    return wrap;
  }

  const src = new URL(chrome.runtime.getURL('/_favicon/'));
  src.searchParams.set('pageUrl', item.url);
  src.searchParams.set('size', String(size));
  const img = h('img', { src: src.toString(), alt: '', width: 20, height: 20, loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => {
    failedFavicons.add(faviconKey);
    if (inline && img.src !== inline) img.src = inline;
    else img.remove();
  });
  wrap.append(img);
  return wrap;
}

function hueOf(text) {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

let toastEl;
let toastTimer;

export function toast(message, { action, onAction, kind = 'info', ms } = {}) {
  toastEl ??= document.body.appendChild(h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }));
  clearTimeout(toastTimer);
  toastEl.dataset.kind = kind;
  toastEl.replaceChildren(h('span', { class: 'toast__text' }, message));
  if (action) {
    toastEl.append(h('button', {
      type: 'button',
      class: 'toast__action',
      onClick: async () => {
        hideToast();
        await onAction?.();
      },
    }, action));
  }
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(hideToast, ms ?? (action ? 7000 : 3500));
}

export function hideToast() {
  toastEl?.classList.remove('is-visible');
}

// ---------------------------------------------------------------------------
// Modal dialog (native <dialog>: focus trap, Escape and backdrop come for free)
// ---------------------------------------------------------------------------

export function modal(title, content, { wide = false } = {}) {
  const dialog = h('dialog', { class: `dialog${wide ? ' dialog--wide' : ''}`, 'aria-label': title });
  const close = () => dialog.close();
  dialog.append(
    h('header', { class: 'dialog__head' },
      h('h2', { class: 'dialog__title' }, title),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('close'), onClick: close }, icon('x'))),
    content.classList?.contains('dialog__body') ? content : h('div', { class: 'dialog__body' }, content),
  );
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close };
}

// ---------------------------------------------------------------------------
// Popover menu
// ---------------------------------------------------------------------------

/** Opens `menu` under `anchor`; it closes on outside click, Escape or when an item is chosen. */
export function popover(anchor, menu) {
  menu.classList.add('menu');
  menu.setAttribute('role', 'menu');
  const wrapper = anchor.parentElement;
  wrapper.append(menu);

  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    anchor.setAttribute('aria-expanded', 'false');
  };
  const onOutside = (event) => { if (!menu.contains(event.target) && !anchor.contains(event.target)) close(); };
  const onKey = (event) => {
    if (event.key === 'Escape') { close(); anchor.focus(); }
  };
  menu.addEventListener('click', (event) => { if (event.target.closest('[data-keep-open]')) return; if (event.target.closest('button,a')) close(); });
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  anchor.setAttribute('aria-expanded', 'true');
  menu.querySelector('button,a')?.focus();
  return close;
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

export function errorMessage(error) {
  const key = `err.${error?.code}`;
  const text = t(key);
  return text === key ? t('err.IO') : text;
}

/** "A, B and C" in the current language (the old code always joined with an Arabic comma). */
export function joinNames(names) {
  return new Intl.ListFormat(getLocale(), { style: 'narrow', type: 'conjunction' }).format(names);
}

export function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(timestamp) {
  return new Date(timestamp).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'medium' });
}

export function formatAgo(timestamp, now = Date.now()) {
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' });
  const minutes = Math.round((timestamp - now) / 60000);
  if (Math.abs(minutes) < 60) return rtf.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, 'hour');
  return rtf.format(Math.round(hours / 24), 'day');
}

export function downloadJson(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Copies text reliably from popup and full-page extension contexts. */
export async function copyText(text) {
  // Clipboard API is preferred, but permissions can still reject it in a popup.
  try {
    if (typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Continue with the synchronous fallback while the click activation is still usable.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.cssText = 'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
  document.body.append(area);
  area.focus({ preventScroll: true });
  area.select();
  area.setSelectionRange(0, area.value.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } finally {
    area.remove();
  }
  if (!copied) throw new Error('Clipboard unavailable');
}
export const isAbort = (error) => error?.name === 'AbortError';

export function canPickFiles() {
  return typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';
}

const JSON_TYPES = [{ description: 'Keepit data (JSON)', accept: { 'application/json': ['.json'] } }];

/** Must be called from a click handler. */
export async function pickExistingFile() {
  const [handle] = await window.showOpenFilePicker({ types: JSON_TYPES, multiple: false, id: 'keepit-data', startIn: 'documents' });
  return handle;
}

export function pickNewFile() {
  return window.showSaveFilePicker({ suggestedName: 'keepit-data.json', types: JSON_TYPES, id: 'keepit-data', startIn: 'documents' });
}
