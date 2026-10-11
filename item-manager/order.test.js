import { describe, expect, it } from "vitest";
import { moveToPosition, reorderByDrag } from "./order.js";

const ids = ["a", "b", "c", "d"];

describe("moveToPosition", () => {
  it("ينقل العنصر للموضع المطلوب ويزيح الباقي", () => {
    expect(moveToPosition(ids, "d", 2)).toEqual(["a", "d", "b", "c"]);
    expect(moveToPosition(ids, "a", 3)).toEqual(["b", "c", "a", "d"]);
  });
  it("يقصّ الأرقام خارج المدى لأقرب حد", () => {
    expect(moveToPosition(ids, "c", 0)).toEqual(["c", "a", "b", "d"]);
    expect(moveToPosition(ids, "b", 99)).toEqual(["a", "c", "d", "b"]);
  });
  it("يتجاهل القيم غير الصالحة والمعرّف المجهول دون تعديل المصدر", () => {
    expect(moveToPosition(ids, "b", NaN)).toEqual(ids);
    expect(moveToPosition(ids, "zzz", 1)).toEqual(ids);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });
});

describe("reorderByDrag", () => {
  it("قبل الهدف: السحب لأعلى", () => {
    expect(reorderByDrag(ids, "d", "b")).toEqual(["a", "d", "b", "c"]);
  });
  it("بعد الهدف: السحب لأسفل، بما فيه الوصول لآخر القائمة", () => {
    expect(reorderByDrag(ids, "a", "c", true)).toEqual(["b", "c", "a", "d"]);
    expect(reorderByDrag(ids, "a", "d", true)).toEqual(["b", "c", "d", "a"]);
  });
  it("السحب على النفس أو معرّف مجهول لا يغيّر شيئًا", () => {
    expect(reorderByDrag(ids, "b", "b")).toEqual(ids);
    expect(reorderByDrag(ids, "x", "b")).toEqual(ids);
  });
});
