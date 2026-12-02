import { describe, expect, it } from "vitest";
import { pageWindow } from "./pagination";

describe("pageWindow", () => {
  it("lists every page when there are seven or fewer", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("keeps the first pages together at the start", () => {
    expect(pageWindow(1, 12)).toEqual([1, 2, 3, 4, "gap", 12]);
    expect(pageWindow(3, 12)).toEqual([1, 2, 3, 4, "gap", 12]);
  });
  it("shows the neighbours of a page in the middle", () => {
    expect(pageWindow(6, 12)).toEqual([1, "gap", 5, 6, 7, "gap", 12]);
  });
  it("keeps the last pages together at the end", () => {
    expect(pageWindow(12, 12)).toEqual([1, "gap", 9, 10, 11, 12]);
    expect(pageWindow(10, 12)).toEqual([1, "gap", 9, 10, 11, 12]);
  });
  it("never shows more than seven buttons", () => {
    for (let pages = 1; pages <= 40; pages++) for (let p = 1; p <= pages; p++) expect(pageWindow(p, pages).length).toBeLessThanOrEqual(7);
  });
});
