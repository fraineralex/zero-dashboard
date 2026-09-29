import { describe, expect, it } from "vitest";
import { formatValue } from "./value-format";

describe("shared analytical value formatting", () => {
  it("renders percentage shares without raw floating-point precision", () => {
    expect(formatValue(4.218861556435387, "percent")).toBe("4.2%");
    expect(formatValue(0, "percent")).toBe("0.0%");
    expect(formatValue(100, "percent")).toBe("100.0%");
  });
  it("keeps named records and readable numeric labels", () => {
    expect(formatValue("Salario base")).toBe("Salario base");
    expect(formatValue(1234)).toBe("1,234");
    expect(formatValue(42000, "dop")).toBe("RD$42K");
  });
  it("does not display missing or non-finite values as real figures", () => {
    for (const value of [null, undefined, NaN, Infinity]) expect(formatValue(value, "percent")).toBe("—");
  });
  it("distinguishes missing money from verified zero in table evidence", () => {
    expect(formatValue(null, "dopExact")).toBe("—");
    expect(formatValue(0, "dopExact")).toBe("RD$0");
    expect(formatValue(149000, "dopExact")).toBe("RD$149,000");
  });
  it("preserves centavos for non-additive unit prices", () => {
    expect(formatValue(10407.5, "dopPrecise")).toContain("10,407.50");
  });
});
