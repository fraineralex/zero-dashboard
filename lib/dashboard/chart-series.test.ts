import { describe, expect, it } from "vitest";
import { needsVisibleLinePoints, normalizedSeriesValues } from "./chart-series";

describe("visible source-backed line series", () => {
  it("retains nulls while normalizing only actual observed values", () => {
    expect(normalizedSeriesValues([{}, { v: 100 }, { v: 200 }, { v: null }, { v: 300 }], "v")).toEqual([null, 0, 50, null, 100]);
    expect(normalizedSeriesValues([{ v: 0 }, { v: 10 }], "v")).toEqual([0, 100]);
    expect(normalizedSeriesValues([{ v: -10 }, { v: 10 }], "v")).toEqual([0, 100]);
    expect(normalizedSeriesValues([{ v: NaN }, { v: Infinity }, { v: undefined }], "v")).toEqual([null, null, null]);
    expect(normalizedSeriesValues([{ v: 4 }, { v: null }, { v: 4 }], "v")).toEqual([50, null, 50]);
  });
  it("shows isolated points even when a series also has a longer continuous segment", () => {
    const data = [1, 2, 3, null, 4, null, null].map((v) => ({ v }));
    expect(needsVisibleLinePoints(data, "v")).toBe(true);
    expect(needsVisibleLinePoints([null, 0, null].map((v) => ({ v })), "v")).toBe(true);
    expect(needsVisibleLinePoints([1, 2, 3, 4].map((v) => ({ v })), "v")).toBe(false);
    expect(needsVisibleLinePoints([{}, { v: null }], "v")).toBe(false);
  });
});
