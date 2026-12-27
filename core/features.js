// Bookmarks import/export, duplicate search and keyboard walking through search results.
import { isHttpUrl, newId, urlKey } from './model.js';

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = (text) => text.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]).trim();
const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const escapeMarkdown = (text) => String(text).replace(/[\\`*_[\]<>]/g, '\\$&');
const TOKEN = /<h3[^>]*>([\s\S]*?)<\/h3>|<a\s[^>]*?href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>|<\/dl>|<dl[^>]*>/gi;

/** Reads a browser's bookmarks export as text (no DOM, nothing can run). One collection per folder. */
export function parseBookmarks(html, fallback = 'Bookmarks') {
  const stack = [];
  const groups = new Map(); // folder name -> Map(urlKey -> item)
  let folder = null;
  for (const [tag, heading, href, title] of html.matchAll(TOKEN)) {
    if (heading !== undefined) folder = decode(heading);
    else if (href !== undefined) {
      const url = decode(href);
      if (!isHttpUrl(url)) continue;
      const name = stack.findLast(Boolean) ?? fallback;
      if (!groups.has(name)) groups.set(name, new Map());
      groups.get(name).set(urlKey(url), { id: newId(), url, title: decode(title), createdAt: Date.now() });
    } else if (tag[1] === '/') stack.pop();
    else { stack.push(folder); folder = null; }
  }
  return [...groups].map(([name, items]) => ({ id: newId(), name, createdAt: Date.now(), items: [...items.values()] }));
}

const web = (collection) => collection.items.filter((item) => isHttpUrl(item.url));

/** The bookmarks format every browser imports. */
export function toBookmarksHtml(collections) {
  const folders = collections.map((c) => `<DT><H3>${escapeHtml(c.name)}</H3>\n<DL><p>\n${web(c).map((i) => `<DT><A HREF="${escapeHtml(i.url)}">${escapeHtml(i.title)}</A>\n`).join('')}</DL><p>\n`);
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Keepit</TITLE>\n<H1>Keepit</H1>\n<DL><p>\n${folders.join('')}</DL><p>\n`;
}

export function toMarkdown(collections) {
  return collections.map((c) => `## ${escapeMarkdown(c.name)}\n\n${web(c).map((i) => `- [${escapeMarkdown(i.title)}](<${new URL(i.url).href}>)${i.note ? `: ${escapeMarkdown(i.note).replace(/\s+/g, ' ')}` : ''}\n`).join('')}`).join('\n');
}

/** Pages saved in more than one place. */
export function findDuplicates(collections) {
  const pages = new Map();
  for (const collection of collections) {
    for (const item of collection.items) {
      const key = urlKey(item.url);
      if (!pages.has(key)) pages.set(key, []);
      pages.get(key).push({ collection, item });
    }
  }
  return [...pages.values()].filter((copies) => copies.length > 1);
}

/** From the search box: arrows highlight a result, Enter opens the highlighted (or first) one. */
export function stepResults(event, root, selector) {
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key) || !event.target.value.trim()) return;
  const links = [...root.querySelectorAll(selector)];
  if (!links.length) return;
  event.preventDefault();
  const at = links.findIndex((link) => link.dataset.active !== undefined);
  if (event.key === 'Enter') { links[Math.max(at, 0)].click(); return; }
  const down = event.key === 'ArrowDown';
  const next = links[at < 0 && !down ? links.length - 1 : (at + (down ? 1 : -1) + links.length) % links.length];
  if (at >= 0) delete links[at].dataset.active;
  next.dataset.active = '';
  next.scrollIntoView({ block: 'nearest' });
}
