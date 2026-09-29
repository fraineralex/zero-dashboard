import { describe, expect, it } from "vitest";
import { createContext } from "@/lib/dashboard/context";
import { buildIntentSpec } from "@/lib/dashboard/specs";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { demoToday } from "@/lib/erp/demo";
import { executeBusinessPlan, type BusinessPlan } from "@/lib/erp/business-question";

function chartFrom(spec: ReturnType<typeof buildIntentSpec>) {
  return Object.values(spec.elements).find((element) =>
    ["LineChartCard", "AreaChartCard", "BarChartCard", "ComparisonChart"].includes(element.type),
  );
}

describe("intent-driven canvas composition", () => {
  it("understands a Spanish request for daily cash-in", () => {
    const spec = buildIntentSpec("Quiero ver la entrada de dinero dia a dia", createContext("revenue"));
    const chart = chartFrom(spec);

    expect(spec.root).toBe("root");
    expect(spec.elements.root.props.title).toContain("Cash in");
    expect(chart?.props.xKey).toBe("day");
    expect(chart?.props.series).toEqual([
      expect.objectContaining({ key: "cashIn", label: "Cash in" }),
    ]);
  });

  it("inherits the selected canvas range for a business request without dates", () => {
    const intent = "Muestra ventas de punto de venta por método de pago en gráfico de tarta";
    const context = createContext("overview");
    const to = demoToday;
    const from = new Date(Date.parse(`${to}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    context.period = { from, to, label: "Últimos dos días" };
    const spec = buildIntentSpec(intent, context);
    const business = spec.state?.business as { plan?: { dateRange?: { from: string; to: string }; period?: string } };
    const records = executeBusinessPlan(business.plan as BusinessPlan).rows as Array<{ date: string }>;

    expect(business.plan).toMatchObject({ period: "all", dateRange: { from, to } });
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((row) => row.date >= from && row.date <= to)).toBe(true);
    expect(spec.elements.root.props.subtitle).toContain(`${from} – ${to}`);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("keeps an explicit period in the question ahead of the selected canvas period", () => {
    const intent = "Muestra ventas de punto de venta por método de pago este mes en gráfico de tarta";
    const context = createContext("overview");
    context.period = { from: "2026-08-01", to: "2026-08-31", label: "August 2026" };
    const spec = buildIntentSpec(intent, context);
    const business = spec.state?.business as { plan?: { month?: string; period?: string; dateRange?: unknown } };

    expect(business.plan).toMatchObject({ period: "thisMonth" });
    expect(business.plan?.dateRange).toBeUndefined();
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("combines heterogeneous measures as separate lines", () => {
    const spec = buildIntentSpec("Combina ingresos, clientes y churn en líneas", createContext("retention"));
    const chart = chartFrom(spec);

    expect(spec.elements.root.props.title).toContain("Revenue");
    expect(chart?.type).toBe("LineChartCard");
    const series = chart?.props.series as Array<{ key: string; axis?: string }>;
    expect(series.map((item) => item.key)).toEqual(["revenue", "customers", "churn"]);
    expect(series.find((item) => item.key === "revenue")?.axis).toBeUndefined();
    expect(series.filter((item) => item.axis === "right")).toHaveLength(2);
  });

  it("adds a new daily measure without discarding the current chart", () => {
    const initial = buildIntentSpec("Quiero ver la entrada de dinero dia a dia", createContext("revenue"));
    const updated = buildIntentSpec("Agrega reembolsos", createContext("revenue"), initial);
    const chart = chartFrom(updated);
    const series = chart?.props.series as Array<{ key: string }>;

    expect(chart?.props.xKey).toBe("day");
    expect(series.map((item) => item.key)).toEqual(["cashIn", "refunds"]);
  });

  it("builds a named interactive retention explorer with all requested dimensions and individual monthly histories", () => {
    const intent = "Build a new interactive explorer to compare customer retention by signup cohort, plan, and country, with a monthly trend for each customer";
    const result = buildIntentSpec(intent, createContext("retention"));
    const explorer = Object.values(result.elements).find((element) => element.type === "RetentionExplorer");
    const data = explorer?.props.data as Array<{ id: string; name: string; cohort: string; plan: string; country: string; joinedMonth: number; history: Array<{ month: string; retained: boolean | null }> }>;

    expect(result.elements.root.children).toEqual(["explorer"]);
    expect(data).toHaveLength(2481);
    expect(data.every((customer) => customer.id && customer.name && customer.cohort && customer.plan && customer.country && customer.history.length === 12)).toBe(true);
    expect(data.some((customer) => customer.history.some((point, index) => index < customer.joinedMonth && point.retained === null))).toBe(true);
    expect(dashboardCatalog.validate(result).success).toBe(true);
  });
});
