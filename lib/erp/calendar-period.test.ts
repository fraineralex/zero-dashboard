import { describe, expect, it } from "vitest";
import { requestedCalendarMonth } from "./calendar-period";

describe("single-month calendar intent", () => {
  it("resolves the current and previous month from Dominican today", () => {
    expect(requestedCalendarMonth("ventas este mes", "2027-01-04")).toBe("2027-01");
    expect(requestedCalendarMonth("ventas del mes pasado", "2027-01-04")).toBe("2026-12");
  });

  it("resolves named or ISO months without confusing year boundaries", () => {
    expect(requestedCalendarMonth("ventas en diciembre", "2027-01-04")).toBe("2026-12");
    expect(requestedCalendarMonth("nómina 2026-08", "2027-01-04")).toBe("2026-08");
  });

  it("leaves ranges and day-level requests to the temporal planner", () => {
    expect(requestedCalendarMonth("ventas hoy", "2027-01-04")).toBeNull();
    expect(requestedCalendarMonth("ventas entre enero y marzo", "2027-01-04")).toBeNull();
    expect(requestedCalendarMonth("ventas del 2 al 5 de enero", "2027-01-04")).toBeNull();
    expect(requestedCalendarMonth("ventas del 2026-08-02 al 2026-08-05", "2027-01-04")).toBeNull();
    expect(requestedCalendarMonth("comparar 2026-08 con 2026-09", "2027-01-04")).toBeNull();
  });
});
