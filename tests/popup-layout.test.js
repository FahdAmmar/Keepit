// Regression guard: Chrome sizes an extension popup window from its content. A rule that sizes the
// popup from the viewport (width media query, vw units, width: 100% on html/body) creates a loop that
// shrinks the window to a sliver (it opened ~205px wide instead of 384px).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../popup/popup.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('popup.css has no width-based media queries', () => {
  assert.doesNotMatch(css, /@media[^{]*\b(min|max)-(width|height)\b/);
});

test('popup.css does not size anything from viewport units', () => {
  assert.doesNotMatch(css, /\d(vw|vh|vmin|vmax|dvw|dvh|svw|svh)\b/);
});

test('popup html/body have a fixed pixel width and height', () => {
  const rule = css.match(/html,\s*body\s*\{([^}]*)\}/);
  assert.ok(rule, 'html, body rule is missing');
  assert.match(rule[1], /width:\s*\d+px/);
  assert.match(rule[1], /height:\s*\d+px/);
});

test('palette buttons wrap into rows instead of squeezing into one line', () => {
  const css = readFileSync(new URL('../core/ui.css', import.meta.url), 'utf8');
  assert.match(css, /\.segmented--palette \{[^}]*grid-auto-flow: row/);
});

test('palette dots do not restyle the collection color picker, and the menu stays inside the popup', () => {
  const ui = readFileSync(new URL('../core/ui.css', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /^\.swatch \{[^}]*width: 14px/m);
  assert.match(css, /\.menu \{[^}]*max-height: \d+px;[^}]*overflow-y: auto/);
});
