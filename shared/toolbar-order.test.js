import { beforeEach, describe, expect, it } from "vitest";
import { insertInOrder } from "./toolbar-order.js";

const button = (id, order) => {
  const element = document.createElement("button");
  element.id = id;
  element.dataset.keepitOrder = String(order);
  return element;
};

describe("insertInOrder", () => {
  let bar;
  beforeEach(() => {
    document.body.innerHTML = `<div id="bar"><button id="theme"></button></div>`;
    bar = document.getElementById("bar");
  });
  const ids = () => [...bar.children].map((child) => child.id);

  it("keeps the same order whichever panel mounts first", () => {
    for (const [id, order] of [["item", 40], ["bookmarks", 30], ["trash", 10], ["snap", 20]]) insertInOrder(bar, button(id, order));
    expect(ids()).toEqual(["theme", "trash", "snap", "bookmarks", "item"]);
  });

  it("re-inserting a button after a re-render puts it back in its slot", () => {
    const trash = button("trash", 10);
    const snap = button("snap", 20);
    insertInOrder(bar, snap);
    insertInOrder(bar, trash);
    trash.remove();
    insertInOrder(bar, trash);
    expect(ids()).toEqual(["theme", "trash", "snap"]);
  });
});
