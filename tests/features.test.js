import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDuplicates, parseBookmarks, toBookmarksHtml, toMarkdown } from '../core/features.js';

const collections = [
  { name: 'A & B', items: [{ url: 'https://example.com/?q=1&r=2', title: '<b> "x"' }, { url: 'javascript:alert(1)', title: 'bad' }] },
  { name: 'C', items: [{ url: 'https://www.example.com/?r=2&q=1', title: 'same page' }] },
];

test('an HTML export can be imported again, and script links are dropped', () => {
  const back = parseBookmarks(toBookmarksHtml(collections));
  assert.deepEqual(back.map((c) => [c.name, c.items.map((i) => i.url)]), [['A & B', ['https://example.com/?q=1&r=2']], ['C', ['https://www.example.com/?r=2&q=1']]]);
});

test('nested folders take the nearest name; loose links go to the fallback', () => {
  const html = '<DL><DT><A HREF="https://a.test/">a</A><DT><H3>Outer</H3><DL><DT><H3>Inner</H3><DL><DT><A HREF="https://b.test/">b</A></DL><DT><A HREF="https://c.test/">c</A></DL></DL>';
  assert.deepEqual(parseBookmarks(html, 'Loose').map((c) => c.name), ['Loose', 'Inner', 'Outer']);
});

test('duplicates are found across collections and Markdown is escaped', () => {
  assert.equal(findDuplicates(collections).length, 1);
  assert.match(toMarkdown(collections), /\\<b\\>/);
  assert.doesNotMatch(toMarkdown(collections), /javascript:/);
});
