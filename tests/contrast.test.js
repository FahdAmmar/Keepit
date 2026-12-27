// Colour contrast (WCAG 2.2 AA), computed from the real tokens in core/ui.css so a later colour edit cannot quietly
// make text unreadable. Text needs 4.5:1, borders of controls and icons need 3:1.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../core/ui.css', import.meta.url), 'utf8');

const tokens = { light: {}, dark: {} };
for (const [, name, light, dark] of css.matchAll(/--([a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\s*\)/gi)) {
  tokens.light[name] = light; tokens.dark[name] = dark;
}
for (const [, name, value] of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
  tokens.light[name] ??= value; tokens.dark[name] ??= value;
}

// Each optional palette is the base tokens with its own block laid over them.
const base = { light: tokens.light, dark: tokens.dark };
delete tokens.light; delete tokens.dark;
for (const mode of ['light', 'dark']) tokens[`graphite ${mode}`] = base[mode];
for (const [, palette, body] of readFileSync(new URL('../core/palettes.css', import.meta.url), 'utf8').matchAll(/data-palette="(\w+)"\]\s*\{([^}]*)\}/g)) {
  for (const mode of ['light', 'dark']) tokens[`${palette} ${mode}`] = { ...base[mode] };
  for (const [, name, light, dark] of body.matchAll(/--([a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\s*\)/gi)) {
    tokens[`${palette} light`][name] = light; tokens[`${palette} dark`][name] = dark;
  }
}
const themes = Object.keys(tokens);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const channel = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = (fg, bg, alpha) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)); // fg at `alpha` painted over bg
const color = (theme, name) => rgb(tokens[theme][name]);

function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
}

test('every token the checks below need was parsed from ui.css', () => {
  for (const name of ['bg', 'surface', 'surface-2', 'hover', 'text', 'text-2', 'text-3', 'border-strong', 'blue', 'success', 'warning', 'danger', 'marker', 'on-marker']) {
    assert.ok(themes.every((theme) => tokens[theme][name]), `missing token --${name}`);
  }
});

for (const theme of themes) {
  test(`${theme}: text on every surface is at least 4.5:1`, () => {
    for (const bg of ['bg', 'surface', 'surface-2', 'hover']) {
      for (const fg of ['text', 'text-2', 'text-3', 'blue']) {
        const value = ratio(color(theme, fg), color(theme, bg));
        assert.ok(value >= 4.5, `${theme}: --${fg} on --${bg} is ${value.toFixed(2)}:1`);
      }
    }
  });

  test(`${theme}: status colours are readable as text and on their own tint`, () => {
    for (const name of ['success', 'warning', 'danger']) {
      const fg = color(theme, name);
      const surface = color(theme, 'surface');
      assert.ok(ratio(fg, surface) >= 4.5, `${theme}: ${name} on surface`);
      assert.ok(ratio(fg, over(fg, surface, 0.15)) >= 4.5, `${theme}: ${name} on its tint`);
    }
  });

  test(`${theme}: collection colours are readable on their tinted tag, on the surface and on a hovered row`, () => {
    for (const name of Object.keys(tokens[theme]).filter((n) => n.startsWith('tag-'))) {
      const fg = color(theme, name);
      for (const behind of ['surface', 'hover']) {
        const tinted = over(fg, color(theme, behind), 0.17);
        assert.ok(ratio(fg, tinted) >= 4.5, `${theme}: --${name} on its tag over ${behind} is ${ratio(fg, tinted).toFixed(2)}:1`);
      }
    }
  });

  test(`${theme}: control borders and focus ring are at least 3:1`, () => {
    for (const bg of ['bg', 'surface']) {
      assert.ok(ratio(color(theme, 'border-strong'), color(theme, bg)) >= 3, `${theme}: border-strong on ${bg}`);
      assert.ok(ratio(color(theme, 'blue'), color(theme, bg)) >= 3, `${theme}: focus colour on ${bg}`);
    }
  });

  test(`${theme}: the letter tiles are readable for every hue`, () => {
    for (let hue = 0; hue < 360; hue += 10) {
      const [bg, fg] = theme.endsWith('light')
        ? [hslToRgb(hue, 70, 90), hslToRgb(hue, 55, 26)]
        : [hslToRgb(hue, 38, 22), hslToRgb(hue, 75, 84)];
      assert.ok(ratio(fg, bg) >= 4.5, `${theme}: hue ${hue} is ${ratio(fg, bg).toFixed(2)}:1`);
    }
  });
}

test('the primary button (ink on marker) and the toast keep 4.5:1 in both themes', () => {
  for (const theme of themes) {
    if (tokens[theme].highlight) assert.ok(ratio(color(theme, 'text'), color(theme, 'highlight')) >= 4.5, `${theme}: text on highlight`);
    assert.ok(ratio(color(theme, 'on-marker'), color(theme, 'marker')) >= 4.5, `${theme}: on-marker`);
    assert.ok(ratio(rgb('#f3f4fa'), color(theme, 'toast-bg')) >= 4.5, `${theme}: toast text`);
    assert.ok(ratio(color(theme, tokens[theme]['toast-action'] ? 'toast-action' : 'marker'), color(theme, 'toast-bg')) >= 4.5, `${theme}: toast action`);
  }
  assert.ok(ratio(rgb('#f3f4fa'), rgb('#8c2536')) >= 4.5, 'error toast');
});
