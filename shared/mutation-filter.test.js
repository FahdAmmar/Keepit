import { beforeEach, describe, expect, it } from "vitest";
import { touchesSelector } from "./mutation-filter.js";

const SELECTOR = ".collection-list";

/** Runs `change` and returns the mutation records it produced. */
function observe(change) {
  const observer = new MutationObserver(() => {});
  observer.observe(document.body, { childList: true, subtree: true });
  change();
  return observer.takeRecords();
}

describe("touchesSelector", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="app"><ul class="collection-list"><li id="row"></li></ul><div id="sites"></div></div>`;
  });

  it("ignores changes outside the watched elements", () => {
    const records = observe(() => document.getElementById("sites").append(document.createElement("p")));
    expect(touchesSelector(records, SELECTOR)).toBe(false);
  });

  it("detects rows added inside the list", () => {
    const records = observe(() => document.querySelector(SELECTOR).append(document.createElement("li")));
    expect(touchesSelector(records, SELECTOR)).toBe(true);
  });

  it("detects the list being added directly", () => {
    const records = observe(() => document.getElementById("app").append(Object.assign(document.createElement("ul"), { className: "collection-list" })));
    expect(touchesSelector(records, SELECTOR)).toBe(true);
  });

  it("detects a parent re-render that contains the list", () => {
    const records = observe(() => {
      document.getElementById("app").innerHTML = `<section><ul class="collection-list"></ul></section>`;
    });
    expect(touchesSelector(records, SELECTOR)).toBe(true);
  });

  it("detects the list being removed", () => {
    const records = observe(() => document.querySelector(SELECTOR).remove());
    expect(touchesSelector(records, SELECTOR)).toBe(true);
  });
});
