#!/usr/bin/env node
/**
 * Builds the lean extension package: dist/extension (load unpacked) and
 * dist/keepit-<version>.zip (Web Store upload).
 *
 * Each page (popup, options, offscreen) ships as early.js + app.js + app.css
 * instead of dozens of small files, the service worker as one file, and CSS
 * rules that no shipped JS/HTML can reach are dropped. Sources stay readable.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { zipSync } from "fflate";
import postcss from "postcss";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "dist", "extension");
const ZIP_BUDGET_KB = 125; // fail the build if the package grows past this

const PAGES = ["popup/index.html", "options/index.html"];
const OFFSCREEN_PAGE = "offscreen/offscreen.html";
const SOURCE_DIRS = ["background", "bookmarks-bridge", "item-manager", "local-sync", "offscreen", "options", "popup", "quick-add-preview", "shared", "snapshots", "trash"];
const ESBUILD = { charset: "utf8", legalComments: "none", target: "chrome116", logLevel: "warning" };

const toPosix = (path) => path.split("\\").join("/");
const read = (relPath) => readFileSync(join(ROOT, relPath), "utf8");
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/** @type {Map<string, Buffer>} output path (posix, relative to dist/extension) -> bytes */
const output = new Map();
/** @type {Set<string>} source files that reached the package (for the unused-files report) */
const usedSources = new Set();

function emit(relPath, content) {
  output.set(toPosix(relPath), Buffer.from(content));
}

/** Splits an HTML page into its head/body script and stylesheet references, in document order. */
function readPage(htmlPath) {
  const html = read(htmlPath);
  const pageDir = dirname(join(ROOT, htmlPath));
  const [head, body] = html.split("</head>");
  const refs = (part, regex) => [...part.matchAll(regex)].map((match) => resolve(pageDir, match[1]));
  return {
    html,
    headScripts: refs(head, /<script[^>]*\ssrc="([^"]+)"/g),
    styles: refs(head, /<link[^>]*rel="stylesheet"[^>]*\shref="([^"]+)"/g),
    bodyScripts: refs(body, /<script[^>]*\ssrc="([^"]+)"/g),
  };
}

/** Replaces the first tag of each kind with the bundle tag and removes the others. */
function rewriteHtml(html, tags) {
  const replaceFirst = (part, regex, tag) => {
    let first = true;
    return part.replace(regex, () => (first ? ((first = false), tag) : ""));
  };
  const [head, body] = html.split("</head>");
  const newHead = replaceFirst(replaceFirst(head, /<script[^>]*\ssrc="[^"]+"[^>]*><\/script>/g, tags.early), /<link[^>]*rel="stylesheet"[^>]*>/g, tags.css);
  const newBody = replaceFirst(body, /<script[^>]*\ssrc="[^"]+"[^>]*><\/script>/g, tags.app);
  return `${newHead}</head>${newBody}`.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s+</g, "><").trim();
}

/** Bundles the given classic/module scripts, in order, into one minified IIFE. */
async function bundleScripts(files) {
  if (files.length === 0) return "";
  const result = await build({
    ...ESBUILD,
    stdin: { contents: files.map((file) => `import ${JSON.stringify(toPosix(file))};`).join("\n"), resolveDir: ROOT, loader: "js" },
    bundle: true,
    format: "iife",
    minify: true,
    metafile: true,
    write: false,
  });
  for (const input of Object.keys(result.metafile.inputs)) usedSources.add(resolve(ROOT, input));
  return result.outputFiles[0].text;
}

/** Bundles stylesheets in cascade order (order matters: later files override earlier ones). */
async function bundleStyles(files) {
  const result = await build({
    ...ESBUILD,
    stdin: { contents: files.map((file) => `@import ${JSON.stringify(toPosix(file))};`).join("\n"), resolveDir: ROOT, loader: "css" },
    bundle: true,
    metafile: true,
    write: false,
  });
  for (const input of Object.keys(result.metafile.inputs)) usedSources.add(resolve(ROOT, input));
  return result.outputFiles[0].text;
}

/** Every word in the shipped JS/HTML; a class that never appears here cannot be applied. */
function collectTokens(...texts) {
  return new Set(texts.flatMap((text) => text.match(/[\w-]+/g) ?? []));
}

/** Also counts "btn--" + variant style class names built at runtime. */
function isReferenced(name, tokens) {
  if (tokens.has(name)) return true;
  for (let i = 1; i < name.length; i++) {
    if ("-_".includes(name[i - 1]) && tokens.has(name.slice(0, i))) return true;
  }
  return false;
}

/** A selector is dead when a class/id it *requires* is never mentioned by any shipped code. */
function selectorCanMatch(selector, tokens) {
  if (selector.includes("\\")) return true; // escaped names: keep, too risky to judge
  const required = selector
    .replace(/:(?:not|is|where|has|matches)\((?:[^()]|\([^()]*\))*\)/g, "") // these don't *require* the class
    .replace(/\[[^\]]*\]/g, "")
    .replace(/"[^"]*"|'[^']*'/g, "");
  for (const [, name] of required.matchAll(/[.#](-?[_a-zA-Z][\w-]*)/g)) {
    if (!isReferenced(name, tokens)) return false;
  }
  return true;
}

function purgeDeadCss(css, tokens) {
  const root = postcss.parse(css);
  root.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name)) return;
    const live = rule.selectors.filter((selector) => selectorCanMatch(selector, tokens));
    if (live.length === 0) rule.remove();
    else if (live.length < rule.selectors.length) rule.selectors = live;
  });
  root.walkAtRules(/^(media|supports|layer|container)$/i, (atRule) => {
    if (atRule.nodes?.length === 0) atRule.remove();
  });
  const animationNames = new Set();
  root.walkDecls(/^animation(-name)?$/i, (decl) => decl.value.split(/[\s,]+/).forEach((word) => animationNames.add(word)));
  root.walkAtRules(/keyframes$/i, (atRule) => {
    if (!animationNames.has(atRule.params) && !tokens.has(atRule.params)) atRule.remove();
  });
  return root.toString();
}

async function buildPage(htmlPath, { withStyles }) {
  const dir = dirname(htmlPath);
  const page = readPage(htmlPath);
  const earlyJs = await bundleScripts(page.headScripts);
  const appJs = await bundleScripts(page.bodyScripts);
  if (earlyJs) emit(`${dir}/early.js`, earlyJs);
  emit(`${dir}/app.js`, appJs);

  let cssNote = "";
  if (withStyles && page.styles.length > 0) {
    const raw = await bundleStyles(page.styles);
    const purged = purgeDeadCss(raw, collectTokens(earlyJs, appJs, page.html));
    const minified = (await transform(purged, { ...ESBUILD, loader: "css", minify: true })).code;
    const baseline = (await transform(raw, { ...ESBUILD, loader: "css", minify: true })).code;
    emit(`${dir}/app.css`, minified);
    cssNote = ` css ${kb(baseline.length)} -> ${kb(minified.length)}`;
  }
  const tags = {
    early: page.headScripts.length ? '<script src="./early.js"></script>' : "",
    css: withStyles && page.styles.length ? '<link rel="stylesheet" href="./app.css" />' : "",
    app: '<script src="./app.js"></script>',
  };
  emit(htmlPath, rewriteHtml(page.html, tags));
  console.log(`  ${htmlPath}: early ${kb(earlyJs.length)} + app ${kb(appJs.length)}${cssNote}`);
}

/** One file for the worker; every optional feature keeps its own try/catch like service-worker.js does. */
async function buildServiceWorker() {
  const loader = read("background/service-worker.js");
  const features = [...loader.matchAll(/loadFeature\(\s*"([^"]+)",\s*\[([^\]]+)\](,\s*\{[^}]*critical:\s*true[^}]*\})?\s*\)/g)];
  if (features.length === 0) throw new Error("No loadFeature(...) calls found in background/service-worker.js");

  const parts = [];
  for (const [, label, urlList, critical] of features) {
    const files = [...urlList.matchAll(/"([^"]+)"/g)].map((match) => resolve(ROOT, "background", match[1]));
    const code = [];
    for (const file of files) {
      usedSources.add(file);
      code.push((await transform(readFileSync(file, "utf8"), { ...ESBUILD, loader: "js", minify: true })).code);
    }
    const body = code.join(";\n");
    parts.push(critical ? `(function(){${body}})();` : `(function(){try{${body}}catch(e){console.error("[Keepit] Failed to load \\"${label}\\":",e)}})();`);
  }
  usedSources.add(join(ROOT, "background/service-worker.js"));
  emit("background/service-worker.js", parts.join("\n"));
  console.log(`  background/service-worker.js: ${features.length} features in one file`);
}

function copyIcons() {
  const dir = join(ROOT, "icons");
  for (const name of readdirSync(dir)) {
    if (extname(name) === ".png") emit(`icons/${name}`, readFileSync(join(dir, name)));
  }
}

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

/** Helps spot dead code: runtime sources no shipped entry point reaches. */
function reportUnusedSources() {
  const unused = SOURCE_DIRS.flatMap((dir) => listFiles(join(ROOT, dir)))
    .filter((file) => /\.(js|css)$/.test(file) && !/\.test\.js$/.test(file))
    .filter((file) => !usedSources.has(file))
    .map((file) => toPosix(relative(ROOT, file)));
  if (unused.length === 0) return;
  console.log(`\nSource files not reachable from any shipped entry (${unused.length}):`);
  for (const file of unused) console.log(`  - ${file}`);
}

async function main() {
  rmSync(join(ROOT, "dist"), { recursive: true, force: true });

  const manifest = JSON.parse(read("manifest.json"));
  emit("manifest.json", JSON.stringify(manifest));
  copyIcons();

  console.log("Bundling:");
  for (const page of PAGES) await buildPage(page, { withStyles: true });
  await buildPage(OFFSCREEN_PAGE, { withStyles: false });
  await buildServiceWorker();

  let total = 0;
  const zipEntries = {};
  for (const [relPath, bytes] of output) {
    const target = join(OUT_DIR, relPath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    zipEntries[relPath] = new Uint8Array(bytes);
    total += bytes.length;
  }

  const zipPath = join(ROOT, "dist", `keepit-${manifest.version}.zip`);
  writeFileSync(zipPath, zipSync(zipEntries, { level: 9 }));
  const zipKb = statSync(zipPath).size / 1024;

  console.log(`\nFiles shipped : ${output.size}`);
  console.log(`Unpacked size : ${kb(total)}`);
  console.log(`Zip size      : ${zipKb.toFixed(1)} KB (budget ${ZIP_BUDGET_KB} KB) -> ${relative(ROOT, zipPath)}`);
  const largest = [...output].sort((a, b) => b[1].length - a[1].length).slice(0, 5);
  console.log(`Largest files : ${largest.map(([name, bytes]) => `${name} ${kb(bytes.length)}`).join(", ")}`);
  reportUnusedSources();

  if (zipKb > ZIP_BUDGET_KB) {
    throw new Error(`Package is ${zipKb.toFixed(1)} KB, over the ${ZIP_BUDGET_KB} KB budget. Trim it or raise ZIP_BUDGET_KB on purpose.`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
