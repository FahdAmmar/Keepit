import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Each feature keeps its constants twice: an ES module for DOM pages and a
// classic script for the service worker (no bundler). These tests fail the
// moment the two copies disagree on a shared name.

/** Runs a classic service-worker script in a sandbox and returns its `self`. */
function loadClassicScript(relativePath) {
  const sandbox = { self: {} };
  runInNewContext(readFileSync(join(process.cwd(), relativePath), "utf-8"), sandbox);
  return sandbox.self;
}

const PAIRS = [
  { feature: "local sync", esModule: "../local-sync/constants.js", classic: "background/local-sync-sw/constants.js", global: "KeepitLocalSyncConstants", minShared: 5 },
  { feature: "trash", esModule: "../trash/constants.js", classic: "background/trash-sw/constants.js", global: "KeepitTrashConstants", minShared: 3 },
  { feature: "snapshots", esModule: "../snapshots/constants.js", classic: "background/snapshots-sw/constants.js", global: "KeepitSnapshotsConstants", minShared: 5 },
];

describe.each(PAIRS)("constants parity: $feature", ({ esModule, classic, global, minShared }) => {
  it("shares identical values for every common name", async () => {
    const es = await import(esModule);
    const sw = loadClassicScript(classic)[global];
    expect(sw).toBeTypeOf("object");

    const shared = Object.keys(es).filter((name) => name in sw);
    expect(shared.length).toBeGreaterThanOrEqual(minShared);
    for (const name of shared) {
      expect(sw[name], `${global}.${name}`).toEqual(es[name]);
    }
  });
});
