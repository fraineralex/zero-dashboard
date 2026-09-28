import { describe, expect, it } from "vitest";
import { demoDateForIndex, demoMonthLabel, demoRollingMonths } from "./demo";

describe("rolling ERP demo calendar", () => {
  it("keeps generated sample transactions inside the current month", () => {
    expect(demoDateForIndex(0, "2027-01-10")).toBe("2027-01-05");
    expect(demoDateForIndex(6, "2027-01-10")).toBe("2027-01-01");
  });

  it("builds a rolling twelve-month payroll history across year boundaries", () => {
    const months = demoRollingMonths("2027-01");
    expect(months).toHaveLength(12);
    expect(months[0].period).toBe("2026-02");
    expect(months.at(-1)?.period).toBe("2027-01");
    expect(demoMonthLabel(months.at(-1)!.period)).toBe("Enero 2027");
  });
});
