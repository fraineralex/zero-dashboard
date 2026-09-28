import { describe, expect, it } from "vitest";
import { horizontalBarLayout } from "./bar-layout";

describe("readable horizontal analytical charts", () => {
  it("keeps a short ranking compact, with space for visible amounts", () => {
    const layout = horizontalBarLayout(3, 1, ["14", "29", "30"]);
    expect(layout).toEqual({ height: 184, scroll: false, rightMargin: 40 });
    expect(horizontalBarLayout(3, 1, ["RD$1,107,300"]).rightMargin).toBeGreaterThan(75);
  });
  it("preserves readable rows in longer rankings rather than inflating the whole card", () => {
    const layout = horizontalBarLayout(30, 1, ["RD$400,000"]);
    expect(layout.height).toBeGreaterThan(30 * 40);
    expect(layout.scroll).toBe(true);
  });
  it("gives each series enough space inside its categorical group", () => {
    expect(horizontalBarLayout(10, 3, []).height).toBeGreaterThan(horizontalBarLayout(10, 1, []).height);
    expect(horizontalBarLayout(1, 1, []).height).toBe(184);
    expect(horizontalBarLayout(3, 1, ["x".repeat(100)]).rightMargin).toBe(136);
  });
});
