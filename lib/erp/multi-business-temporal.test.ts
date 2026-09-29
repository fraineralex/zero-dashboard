import { describe, expect, it } from "vitest";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { demoErpProvider } from "./demo";
import { buildMultiBusinessSpec, isMonthlyEvolution, isMultiBusinessQuestion, requestedComparisonRange, validateMultiBusinessPlan, type MultiBusinessPlan } from "./multi-business";

const question = "Muestra en líneas la evolución mensual del costo de nómina y los gastos operativos de julio a septiembre 2026";
const plan: MultiBusinessPlan = {
  month: "2026-09", range: { from: "2026-07", to: "2026-09" }, view: "line", title: "Nómina y gastos por mes",
  metrics: [{ source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] }, { source: "expenseEntries", field: "amount", label: "Gastos operativos", filters: [] }],
};

describe("aligned cross-module monthly series", () => {
  it("owns explicit, relative and year-crossing calendar intervals on the server", () => {
    expect(requestedComparisonRange(question)).toEqual(plan.range);
    expect(requestedComparisonRange("Líneas de nómina y gastos de noviembre 2025 a enero 2026")).toEqual({ from: "2025-11", to: "2026-01" });
    expect(requestedComparisonRange("Nómina y gastos últimos 3 meses", "2026-01-20")).toEqual({ from: "2025-11", to: "2026-01" });
    expect(requestedComparisonRange("Líneas de nómina y gastos 2026-07 a 2026-09")).toEqual(plan.range);
    expect(requestedComparisonRange("Evolución de nómina y gastos este año", "2026-09-20")).toEqual({ from: "2026-01", to: "2026-09" });
    expect(requestedComparisonRange("Evolución de nómina y gastos en julio", "2026-09-20")).toEqual({ from: "2026-07", to: "2026-07" });
    expect(requestedComparisonRange("Líneas de nómina y gastos hoy")).toBeUndefined();
  });

  it("does not mistake monthly-cost wording and a conjunction for a time series", () => {
    const intent = "Qué porcentaje de mis costos mensuales se va en nómina y qué porcentaje en gastos operativos? Muéstralo como gráfico de tarta";
    expect(isMonthlyEvolution(intent)).toBe(false);
    expect(requestedComparisonRange(intent)).toBeUndefined();
  });

  it("renders aligned monthly series with source-backed values instead of a generic rejection", () => {
    expect(isMultiBusinessQuestion(question)).toBe(true);
    expect(validateMultiBusinessPlan(plan, question)).toBeNull();
    const spec = buildMultiBusinessSpec(plan, question);
    expect(spec.elements.chart.type).toBe("LineChartCard");
    expect(spec.elements.chart.props.series).toEqual([{ key: "measure0", label: "Costo de nómina", format: "dop" }, { key: "measure1", label: "Gastos generales", format: "dop" }]);
    const data = spec.elements.chart.props.data as Record<string, unknown>[];
    expect(data.map((row) => row.month)).toEqual(["2026-07", "2026-08", "2026-09"]);
    expect(data.map((row) => row.measure0)).toEqual(["2026-07", "2026-08", "2026-09"].map((month) => demoErpProvider.list("payrollRuns").find((row) => row.period === month)!.employerCost));
    expect(data.map((row) => row.measure1)).toEqual(["2026-07", "2026-08", "2026-09"].map((month) => demoErpProvider.list("expenseEntries").filter((row) => String(row.date).startsWith(month)).reduce((sum, row) => sum + Number(row.amount), 0)));
    const rows = spec.elements.records.props.data as { value: number | null; coverage: string; records: number }[];
    expect(rows).toHaveLength(6);
    expect(rows.every((row) => row.value !== null && row.coverage === "Con registros" && row.records > 0)).toBe(true);
    expect(spec.elements.records.props.total).toBeUndefined();
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("retains a real zero and never changes missing data to zero", () => {
    const provider = { list: (source: Parameters<typeof demoErpProvider.list>[0]) => source === "expenseEntries" ? [{ id: "EXP-JUL", date: "2026-07-03", category: "Alquiler", amount: 0 }] : demoErpProvider.list(source) };
    const data = buildMultiBusinessSpec(plan, question, provider).elements.chart.props.data as Record<string, unknown>[];
    expect(data.map((row) => row.measure1)).toEqual([0, null, null]);
    expect(() => buildMultiBusinessSpec(plan, question, { list: () => [] })).toThrow("No hay registros");
  });

  it.each(["bar", "table"] as const)("honors requested %s form without dropping months", (view) => {
    const intent = question.replace("en líneas", view === "bar" ? "en barras" : "en tabla");
    const spec = buildMultiBusinessSpec({ ...plan, view }, intent);
    expect((spec.elements.records.props.data as unknown[])).toHaveLength(6);
    expect(view === "table" ? spec.elements.chart : spec.elements.chart.type).toBe(view === "table" ? undefined : "BarChartCard");
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("keeps category series stable when a category is absent or reordered in one month", () => {
    const intent = "Líneas de categorías de gastos operativos y componentes de nómina de julio a septiembre 2026";
    const selected: MultiBusinessPlan = { ...plan, metrics: [{ ...plan.metrics[0], source: "payrollCostLines", field: "amount", groupBy: "category" }, { ...plan.metrics[1], groupBy: "category" }] };
    const spec = buildMultiBusinessSpec(selected, intent);
    const series = spec.elements.chart.props.series as { key: string; label: string }[];
    expect(series).toHaveLength(10);
    const salary = series.find((item) => item.label === "Salario base · Nómina")!;
    const data = spec.elements.chart.props.data as Record<string, unknown>[];
    expect(data.map((row) => row[salary.key])).toEqual(["2026-07", "2026-08", "2026-09"].map((month) => demoErpProvider.list("payrollCostLines").find((row) => row.period === month && row.category === "Salario base")!.amount));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("routes temporal prepared comparisons to composition but leaves single-module POS alone", () => {
    expect(isMultiBusinessQuestion("Líneas de nómina vs compras vs ventas últimos 3 meses")).toBe(true);
    expect(isMultiBusinessQuestion("Líneas de punto de venta últimos 3 meses")).toBe(false);
    expect(isMultiBusinessQuestion("Compara compras y ventas")).toBe(false);
  });

  it("composes three requested modules without adding unrequested categories", () => {
    const intent = "Líneas de nómina vs compras vs ventas últimos 3 meses";
    const selected: MultiBusinessPlan = { ...plan, range: requestedComparisonRange(intent), metrics: [plan.metrics[0], { source: "purchaseOrders", field: "amount", label: "Compras", filters: [] }, { source: "salesOrders", field: "amount", label: "Ventas", filters: [] }] };
    expect(validateMultiBusinessPlan(selected, intent)).toBeNull();
    expect(validateMultiBusinessPlan({ ...selected, metrics: [{ ...selected.metrics[0], groupBy: "category" }, ...selected.metrics.slice(1)] }, intent)).toContain("desglose");
    const spec = buildMultiBusinessSpec(selected, intent);
    const series = spec.elements.chart.props.series as { key: string; label: string }[];
    expect(series).toHaveLength(3);
    expect(series.map((item) => item.label)).toEqual(["Costo de nómina", "Órdenes de compra", "Órdenes de venta"]);
    const chartRows = spec.elements.chart.props.data as Record<string, unknown>[];
    expect(chartRows.map((row) => row.month)).toEqual(["2026-07", "2026-08", "2026-09"]);
    for (const row of chartRows) for (const item of series) expect(Number.isFinite(Number(row[item.key])) && Number(row[item.key]) > 0).toBe(true);
    const evidence = spec.elements.records.props.data as { name: string; value: number | null; records: number; coverage: string }[];
    expect(evidence).toHaveLength(9);
    expect(evidence.every((row) => row.value !== null && row.value > 0 && row.records > 0 && row.coverage === "Con registros")).toBe(true);
    const historicalPurchases = demoErpProvider.list("purchaseOrders").filter((row) => String(row.date).startsWith("2026-07"));
    expect(historicalPurchases).toHaveLength(12);
    expect(evidence.filter((row) => row.name === series[1].label && row.value !== null).map((row) => row.value)).toEqual(["2026-07", "2026-08", "2026-09"].map((month) => demoErpProvider.list("purchaseOrders").filter((row) => String(row.date).startsWith(month)).reduce((sum, row) => sum + Number(row.amount), 0)));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("rejects shortened windows, wrong chart forms and falsified values", () => {
    expect(validateMultiBusinessPlan({ ...plan, range: { from: "2026-08", to: "2026-09" } }, question)).toContain("intervalo");
    expect(validateMultiBusinessPlan({ ...plan, view: "bar" }, question)).toContain("visualización");
    expect(validateMultiBusinessPlan(plan, "Líneas de nómina y gastos últimos 25 meses")).toContain("24 meses");
    const spec = buildMultiBusinessSpec(plan, question);
    (spec.elements.chart.props.data as Record<string, unknown>[])[0].measure1 = 0;
    expect(requestFidelityIssue(question, spec)).toContain("no coinciden");
  });
});
