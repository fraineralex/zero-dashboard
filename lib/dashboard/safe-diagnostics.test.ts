import { describe, expect, it } from "vitest";
import { safeCompositionFailure } from "./safe-diagnostics";

describe("safe composition diagnostics", () => {
  it("keeps allowlisted provider metadata and never returns prompt or business text", () => {
    const error = Object.assign(new Error("Prompt included customer Ada Rivera and payroll RD$93,000"), {
      statusCode: 429,
      code: "RATE_LIMITED",
    });
    expect(safeCompositionFailure("luna-planning", error)).toEqual({
      stage: "luna-planning",
      statusCode: 429,
    });
  });

  it("drops unsafe provider metadata and handles unknown error values", () => {
    expect(safeCompositionFailure("jev", {
      name: "Error with customer Ada Rivera",
      message: "private prompt",
      statusCode: 700,
      code: "customer:ada-rivera",
    })).toEqual({ stage: "jev", statusCode: null });
    expect(safeCompositionFailure("jev", "private prompt")).toEqual({ stage: "jev", statusCode: null });
  });
});
