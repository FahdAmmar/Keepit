import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { STRINGS, countLabel, resolveLocale, setLocale, t } from '../core/i18n.js';

const root = new URL('..', import.meta.url).pathname;

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (['tests', 'docs', 'icons', 'node_modules', '.git'].includes(name)) return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.js') && !path.endsWith('i18n.js') ? [path] : [];
  });
}

test('Arabic and English define exactly the same keys', () => {
  const en = Object.keys(STRINGS.en).sort();
  const ar = Object.keys(STRINGS.ar).sort();
  assert.deepEqual(ar.filter((k) => !en.includes(k)), [], 'keys only in Arabic');
  assert.deepEqual(en.filter((k) => !ar.includes(k)), [], 'keys only in English');
});

test('placeholders match between languages', () => {
  const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const key of Object.keys(STRINGS.en)) {
    assert.equal(params(STRINGS.ar[key]), params(STRINGS.en[key]), `placeholders differ for "${key}"`);
  }
});

test('every key used in the code exists', () => {
  const keys = new Set(Object.keys(STRINGS.en));
  const missing = [];
  for (const file of sourceFiles(root)) {
    const code = readFileSync(file, 'utf8');
    for (const [, key] of code.matchAll(/\bt\(\s*'([^']+)'/g)) if (!keys.has(key)) missing.push(`${file}: ${key}`);
    // t(`prefix.${value}`): at least one key must start with the prefix
    for (const [, prefix] of code.matchAll(/\bt\(\s*`([^`$]+)\$\{/g)) {
      if (![...keys].some((k) => k.startsWith(prefix))) missing.push(`${file}: ${prefix}*`);
    }
  }
  assert.deepEqual(missing, []);
});

test('every key is used somewhere (no dead strings)', () => {
  const code = sourceFiles(root).map((f) => readFileSync(f, 'utf8')).join('\n');
  const dynamicPrefixes = [...code.matchAll(/\bt\(\s*`([^`$]+)\$\{/g)].map((m) => m[1]);
  const unused = Object.keys(STRINGS.en).filter((key) => {
    if (code.includes(`'${key}'`)) return false;
    return !dynamicPrefixes.some((prefix) => key.startsWith(prefix));
  });
  // 'sites.*' are chosen by countLabel() with a computed plural category, 'err.*' by errorMessage()
  const allowed = (key) => key.startsWith('sites.') || key.startsWith('err.');
  assert.deepEqual(unused.filter((key) => !allowed(key)), []);
});

test('every error code thrown by the code has a message in both languages', () => {
  const codes = new Set();
  for (const file of sourceFiles(root)) {
    for (const [, code] of readFileSync(file, 'utf8').matchAll(/KeepitError\('([A-Z_]+)'/g)) codes.add(code);
  }
  codes.add('UNSUPPORTED'); // shown by the manager when the browser has no file picker
  for (const code of codes) {
    assert.ok(STRINGS.en[`err.${code}`], `missing English message for ${code}`);
    assert.ok(STRINGS.ar[`err.${code}`], `missing Arabic message for ${code}`);
  }
});

test('translation helper interpolates, falls back and picks plurals', () => {
  setLocale('en');
  assert.equal(t('toast.added', { name: 'Dev' }), 'Added to “Dev”');
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(countLabel(0), 'Empty');
  assert.equal(countLabel(1), '1 site');
  assert.equal(countLabel(7), '7 sites');
  setLocale('ar');
  assert.equal(t('toast.added', { name: 'Dev' }), 'تمت الإضافة إلى «Dev»');
  assert.equal(countLabel(2), 'موقعان');
  assert.equal(countLabel(3), '3 مواقع');
  assert.equal(countLabel(11), '11 موقعًا');
  assert.equal(resolveLocale('ar'), 'ar');
  assert.equal(resolveLocale('en'), 'en');
  setLocale('en');
});
