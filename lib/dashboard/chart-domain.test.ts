import { describe, expect, it } from "vitest";
import { signedBarDomain } from "./chart-domain";

describe("signed bar domains", () => {
  it("includes a real zero baseline for one negative result", () => {
    expect(signedBarDomain([-692260, -692260])).toEqual([-692260, 0]);
  });
  it("preserves comparable scales for positive and mixed values", () => {
    expect(signedBarDomain([10, 100])).toEqual([0, 100]);
    expect(signedBarDomain([-100, 50])).toEqual([-100, 50]);
  });
  it("avoids a degenerate range for zero or invalid extents", () => {
    expect(signedBarDomain([0, 0])).toEqual([0, 1]);
    expect(signedBarDomain([NaN, Infinity])).toEqual([0, 1]);
  });
});
