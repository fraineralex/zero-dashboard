import { describe, expect, it } from "vitest";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { buildBusinessSpec } from "@/lib/erp/business-question";
import { demoErpProvider, demoToday } from "@/lib/erp/demo";
import { buildMultiBusinessSpec, isMultiBusinessQuestion, requestedBusinessRatio, requestedComparisonMonth, validateMultiBusinessPlan, type MultiBusinessPlan } from "@/lib/erp/multi-business";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";

describe("cross-module business plan", () => {
  const intent = "Compara costo de nómina vs gastos generales este mes";
  const plan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Nómina frente a gastos generales", metrics: [
    { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
    { source: "expenseEntries", field: "amount", label: "Gastos generales", filters: [] },
  ] };

  it("compares two independently sourced measures in the same month", () => {
    expect(isMultiBusinessQuestion(intent)).toBe(true);
    expect(validateMultiBusinessPlan(plan, intent)).toBeNull();
    const spec = buildMultiBusinessSpec(plan, intent);
    expect(spec.elements.chart.type).toBe("BarChartCard");
    const rows = spec.elements.records.props.data as { source: string; value: number; records: number }[];
    expect(rows).toHaveLength(2);
    expect(rows[0].value).toBe(demoErpProvider.list("payrollRuns").find((row) => row.period === plan.month)?.employerCost);
    expect(rows[1].value).toBe(demoErpProvider.list("expenseEntries").filter((row) => String(row.date).startsWith(plan.month)).reduce((sum, row) => sum + Number(row.amount), 0));
    expect(rows.every((row) => row.records > 0)).toBe(true);
    expect((spec.elements.records.props.data as { name: string; module: string }[]).map((row) => [row.name, row.module])).toEqual([["Costo de nómina", "Nómina"], ["Gastos generales", "Gastos"]]);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ source: "payrollRuns", period: "thisMonth", measures: [{ field: "employerCost", label: "Nómina" }], view: "summary", limit: 5, title: "Nómina" }))).toContain("compara");
  });

  it("compares requested categories without mixing their accounting bases", () => {
    const question = "Compara comisiones de nómina con gastos de logística en septiembre 2026";
    const selected: MultiBusinessPlan = { month: "2026-09", title: "Comisiones frente a logística", metrics: [
      { source: "payrollCostLines", field: "amount", label: "Comisiones", filters: [{ field: "category", value: "Comisiones" }] },
      { source: "expenseEntries", field: "amount", label: "Logística", filters: [{ field: "category", value: "Logística" }] },
    ] };
    expect(requestedComparisonMonth(question)).toBe("2026-09");
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    expect(validateMultiBusinessPlan({ ...selected, metrics: [selected.metrics[0], { ...selected.metrics[1], filters: [] }] }, question)).toContain("logística");
    const rows = buildMultiBusinessSpec(selected, question).elements.records.props.data as { value: number; records: number }[];
    expect(rows).toHaveLength(2);
    expect(rows[0].value).toBe(demoErpProvider.list("payrollCostLines").find((row) => row.period === "2026-09" && row.category === "Comisiones")?.amount);
    expect(rows[1].value).toBe(demoErpProvider.list("expenseEntries").filter((row) => row.category === "Logística").reduce((sum, row) => sum + Number(row.amount), 0));
  });

  it("rejects wrong modules, unrequested filters, pie charts and unaligned periods", () => {
    expect(validateMultiBusinessPlan({ ...plan, metrics: [{ ...plan.metrics[0], source: "expenseEntries", field: "amount" }, plan.metrics[1]] }, intent)).toContain("repite");
    expect(validateMultiBusinessPlan({ ...plan, month: "2026-08" }, intent)).toContain("mes");
    expect(validateMultiBusinessPlan(plan, "Compara costo de nómina vs gastos generales hoy")).toContain("intervalo");
    expect(validateMultiBusinessPlan(plan, "Compara costo de nómina vs gastos generales en tarta")).toContain("tarta");
    expect(validateMultiBusinessPlan({ ...plan, metrics: [{ ...plan.metrics[0], filters: [{ field: "status", value: "Cerrada" }] }, plan.metrics[1]] }, intent)).toContain("filtro no solicitado");
  });

  it("keeps existing prepared comparisons outside the new path", () => {
    expect(isMultiBusinessQuestion("gráfico mostrando nómina vs compras vs ventas")).toBe(false);
    expect(isMultiBusinessQuestion("Compara compras y ventas")).toBe(false);
  });

  it("computes payroll as a share of sales rather than payroll growth", () => {
    const question = "Qué porcentaje de las ventas representa el costo de nómina este mes";
    expect(requestedBusinessRatio(question)).toEqual({ numerator: "payroll", denominator: "sales" });
    expect(isMultiBusinessQuestion(question)).toBe(true);
    const ratioPlan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Peso de la nómina en ventas", metrics: [
      { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
      { source: "salesOrders", field: "amount", label: "Órdenes de venta", filters: [] },
    ], derived: { kind: "ratioPercent", numerator: 0, denominator: 1 } };
    expect(validateMultiBusinessPlan(ratioPlan, question)).toBeNull();
    const spec = buildMultiBusinessSpec(ratioPlan, question);
    expect(spec.elements.root.children).toEqual(["ratio", "records"]);
    expect(spec.elements.chart).toBeUndefined();
    const rows = spec.elements.records.props.data as { value: number; role: string }[];
    expect(rows.map((row) => row.role)).toEqual(["Numerador", "Denominador"]);
    expect(spec.elements.ratio.props.value).toBe(`${(rows[0].value / rows[1].value * 100).toFixed(2)}%`);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(question, buildBusinessSpec({ source: "payrollRuns", period: "thisMonth", measures: [{ field: "employerCost", label: "Costo de nómina" }], comparePreviousMonth: true, view: "summary", limit: 2, title: "Crecimiento de nómina" }))).toContain("compara");
    expect(validateMultiBusinessPlan({ ...ratioPlan, derived: { kind: "ratioPercent", numerator: 1, denominator: 0 } }, question)).toContain("numerador");
    expect(validateMultiBusinessPlan({ ...ratioPlan, derived: undefined }, question)).toContain("proporción");
    expect(buildMultiBusinessSpec(ratioPlan, `Muéstrame un gráfico de barras: ${question}`).elements.chart.type).toBe("BarChartCard");
  });

  it("preserves numerator and denominator when phrased in the opposite order", () => {
    const question = "Ventas como porcentaje del costo de nómina este mes";
    expect(requestedBusinessRatio(question)).toEqual({ numerator: "sales", denominator: "payroll" });
    const ratioPlan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Ventas como proporción de nómina", metrics: [
      { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
      { source: "salesOrders", field: "amount", label: "Ventas", filters: [] },
    ], derived: { kind: "ratioPercent", numerator: 1, denominator: 0 } };
    expect(validateMultiBusinessPlan(ratioPlan, question)).toBeNull();
    expect(requestFidelityIssue(question, buildMultiBusinessSpec(ratioPlan, question))).toBeNull();
  });
});
