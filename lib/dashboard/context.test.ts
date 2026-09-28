import { describe, expect, it } from "vitest";
import { contextFromIntent, createContext, DEFAULT_PERIOD } from "@/lib/dashboard/context";
import type { AnalyticsContext } from "@/types/analytics";

describe("analytics context transitions", () => {
  it("defaults to the current Dominican calendar month", () => {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const month = today.slice(0, 7);
    const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
    expect(DEFAULT_PERIOD).toEqual({ from: `${month}-01`, to: end, label });
  });

  it("supports the exact demo journey", () => {
    let context: AnalyticsContext = { ...createContext("revenue"), segment: "Enterprise" };
    context = contextFromIntent("Show me why enterprise revenue dropped this month", context);
    expect(context.investigation).toBe("enterprise_decline");
    context = contextFromIntent("Which customers are responsible for most of that decline?", context);
    expect(context.investigation).toBe("decline_customers");
    context = contextFromIntent("Open Acme", context);
    expect(context.entityId).toBe("acme");
    context = contextFromIntent("Compare Acme with similar customers", context);
    expect(context.investigation).toBe("cohort_comparison");
  });
});
