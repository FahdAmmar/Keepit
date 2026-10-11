#!/usr/bin/env node
/**
 * scripts/check-integrity.js
 * ---------------------------------------------------------------------------
 * Detects files that were silently corrupted on disk (for example by a failed
 * disk recovery or sync tool writing raw sectors into a source file).
 * Such files break the extension with confusing errors, e.g. Chrome's
 * "Manifest is not valid JSON. expected value at line 1 column 1".
 *
 * A text file is reported when it contains NUL bytes, is not valid UTF-8, or
 * starts with an NTFS record signature ("FILE0") or an index signature.
 *
 * Usage: node scripts/check-integrity.js [rootDir]
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_ROOT;

const SKIPPED_DIRS = new Set(["node_modules", ".git", "coverage"]);
const TEXT_EXTENSIONS = new Set([
  ".js", ".json", ".html", ".css", ".md", ".svg", ".ts", ".yml", ".yaml", ".txt",
]);
// Dotfiles without an extension that are still plain text.
const TEXT_BASENAMES = new Set([".gitignore", ".prettierrc"]);
const BAD_SIGNATURES = ["FILE0", "INDX("];

const decoder = new TextDecoder("utf-8", { fatal: true });

/** @param {string} dir @returns {string[]} */
function listFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) files.push(...listFiles(join(dir, entry.name)));
    } else if (TEXT_EXTENSIONS.has(extname(entry.name)) || TEXT_BASENAMES.has(entry.name)) {
      files.push(join(dir, entry.name));
    }
  }
  return files;
}

/** @param {Buffer} bytes @returns {string | null} reason, or null when healthy */
export function findCorruption(bytes) {
  const head = bytes.subarray(0, 5).toString("latin1");
  if (BAD_SIGNATURES.some((signature) => head.startsWith(signature))) return "starts with a file-system metadata signature";
  if (bytes.includes(0)) return `contains NUL bytes (${bytes.filter((byte) => byte === 0).length})`;
  try {
    decoder.decode(bytes);
  } catch {
    return "is not valid UTF-8";
  }
  return null;
}

function main() {
  const problems = [];
  for (const file of listFiles(ROOT)) {
    const reason = findCorruption(readFileSync(file));
    if (reason) problems.push(`${relative(ROOT, file)} ${reason}`);
  }

  if (problems.length > 0) {
    console.error(`\n❌ Integrity check failed (${problems.length} corrupted file(s)):\n`);
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("\nRestore these files from a backup or version control.\n");
    process.exit(1);
  }
  console.log("✅ No corrupted source files found");
}

// Run only when executed directly, so tests can import findCorruption.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
