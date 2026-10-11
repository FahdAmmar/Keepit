import { afterEach, describe, expect, it, vi } from "vitest";
import { rerenderPreservingFocus, showToast } from "./dom-utils.js";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function buildPanel(keys) {
  const panel = document.createElement("div");
  for (const key of keys) {
    const button = document.createElement("button");
    button.dataset.focusKey = key;
    button.textContent = key;
    panel.append(button);
  }
  document.body.append(panel);
  return panel;
}

const rebuild = (panel, keys) => () =>
  panel.replaceChildren(
    ...keys.map((key) => {
      const button = document.createElement("button");
      button.dataset.focusKey = key;
      return button;
    }),
  );

describe("rerenderPreservingFocus", () => {
  it("restores focus to the element with the same data-focus-key", () => {
    const panel = buildPanel(["a", "b", "c"]);
    panel.querySelector('[data-focus-key="b"]').focus();

    rerenderPreservingFocus(panel, rebuild(panel, ["c", "b", "a"])); // order changed

    expect(document.activeElement.dataset.focusKey).toBe("b");
  });

  it("falls back to the same position when the focused element is gone", () => {
    const panel = buildPanel(["a", "b", "c"]);
    panel.querySelector('[data-focus-key="b"]').focus();

    rerenderPreservingFocus(panel, rebuild(panel, ["a", "c"])); // "b" deleted

    expect(document.activeElement.dataset.focusKey).toBe("c");
  });

  it("falls back to the last element when the list shrank past the old position", () => {
    const panel = buildPanel(["a", "b", "c"]);
    panel.querySelector('[data-focus-key="c"]').focus();

    rerenderPreservingFocus(panel, rebuild(panel, ["a"]));

    expect(document.activeElement.dataset.focusKey).toBe("a");
  });

  it("does not steal focus when nothing inside the container had it", () => {
    const panel = buildPanel(["a"]);
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();

    rerenderPreservingFocus(panel, rebuild(panel, ["a"]));

    expect(document.activeElement).toBe(outside);
  });

  it("keeps the caret position inside a text input", () => {
    const panel = document.createElement("div");
    const input = document.createElement("input");
    input.dataset.focusKey = "name";
    input.value = "hello";
    panel.append(input);
    document.body.append(panel);
    input.focus();
    input.setSelectionRange(2, 4);

    rerenderPreservingFocus(panel, () => {
      const fresh = document.createElement("input");
      fresh.dataset.focusKey = "name";
      fresh.value = "hello";
      panel.replaceChildren(fresh);
    });

    const active = /** @type {HTMLInputElement} */ (document.activeElement);
    expect([active.selectionStart, active.selectionEnd]).toEqual([2, 4]);
  });
});

describe("showToast", () => {
  it("renders text safely, reuses one stack and removes itself after the timeout", () => {
    vi.useFakeTimers();
    showToast('<b>hi</b>', "error");
    showToast("second");

    expect(document.querySelectorAll(".toast-stack")).toHaveLength(1);
    expect(document.querySelectorAll(".toast")).toHaveLength(2);
    expect(document.querySelector(".toast b")).toBeNull();
    expect(document.querySelector(".toast--error").textContent).toBe("<b>hi</b>");

    vi.advanceTimersByTime(3000);
    expect(document.querySelector(".toast-stack")).toBeNull();
  });
});
