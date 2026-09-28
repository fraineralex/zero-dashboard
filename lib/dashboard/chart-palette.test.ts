import { expect, it } from "vitest";
import { analyticalSeriesColor } from "@/lib/dashboard/chart-palette";

it("assigns a defined theme-aware color to every supported series", () => {
  const colors = Array.from({ length: 12 }, (_, index) => analyticalSeriesColor(index));
  expect(new Set(colors).size).toBe(12);
  expect(colors.every((color) => color.includes("var(--"))).toBe(true);
  expect(analyticalSeriesColor(12)).toBe(colors[0]);
});
