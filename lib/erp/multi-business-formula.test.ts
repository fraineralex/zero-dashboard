import { describe, expect, it } from "vitest";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { demoErpProvider, demoToday } from "./demo";
import { buildMultiBusinessSpec, calculateBusinessResult, isMultiBusinessQuestion, requestedBusinessCalculation, requestedComparisonRange, validateMultiBusinessPlan, type MultiBusinessPlan } from "./multi-business";

const intent = "Muéstrame cuánto queda de ventas menos compras y costo de nómina este mes";
const plan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Ventas menos compras y nómina", metrics: [
  { source: "salesOrders", field: "amount", label: "Ventas", filters: [] },
  { source: "purchaseOrders", field: "amount", label: "Compras", filters: [] },
  { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
], derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }, { metric: 2, coefficient: -1 }] } };

describe("source-backed business formulas", () => {
  it("treats the requested subtraction as a calculation, not a comparison", () => {
    expect(isMultiBusinessQuestion(intent)).toBe(true);
    expect(requestedBusinessCalculation(intent)?.terms).toEqual([{ family: "sales", coefficient: 1 }, { family: "purchases", coefficient: -1 }, { family: "payroll", coefficient: -1 }]);
    expect(validateMultiBusinessPlan({ ...plan, derived: undefined }, intent)).toContain("Falta la fórmula");
    const spec = buildMultiBusinessSpec(plan, intent);
    const values = [demoErpProvider.list("salesOrders").filter((row) => String(row.date).startsWith(plan.month)).reduce((sum, row) => sum + Number(row.amount), 0), demoErpProvider.list("purchaseOrders").filter((row) => String(row.date).startsWith(plan.month)).reduce((sum, row) => sum + Number(row.amount), 0), Number(demoErpProvider.list("payrollRuns").find((row) => row.period === plan.month)!.employerCost)];
    expect(spec.elements.result.props.value).toBe(new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 2 }).format(values[0] - values[1] - values[2]));
    expect(spec.elements.chart).toBeUndefined();
    expect((spec.elements.records.props.data as { role: string }[]).map((row) => row.role)).toEqual(["Sumar", "Restar", "Restar"]);
    expect(String(spec.elements.records.props.description)).toContain("no equivale automáticamente a utilidad");
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
  });

  it("allows a new signed combination and preserves its result when metrics are reordered", () => {
    const question = "Suma gastos generales y costo de nómina este mes";
    const selected: MultiBusinessPlan = { month: plan.month, title: "Costo combinado", metrics: [plan.metrics[2], { source: "expenseEntries", field: "amount", label: "Gastos", filters: [] }], derived: { kind: "formula", terms: [{ metric: 1, coefficient: 1 }, { metric: 0, coefficient: 1 }] } };
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    expect(calculateBusinessResult(selected.derived!, [775420, 149000]).value).toBe(924420);
    expect(requestFidelityIssue(question, buildMultiBusinessSpec(selected, question))).toBeNull();
  });

  it("calculates the requested expression as a percentage of its exact base", () => {
    const question = intent.replace("este mes", "como porcentaje de ventas este mes");
    const selected: MultiBusinessPlan = { ...plan, derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }, { metric: 2, coefficient: -1 }], denominator: 0 } };
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    const spec = buildMultiBusinessSpec(selected, question);
    expect(String(spec.elements.result.props.value)).toMatch(/^-[\d.]+%$/);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    expect(validateMultiBusinessPlan({ ...selected, derived: { ...selected.derived!, kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }, { metric: 2, coefficient: -1 }], denominator: -1 } }, question)).toContain("denominador");
  });

  it("allows a requested percentage denominator that is not a numerator term", () => {
    const question = "Suma gastos generales y costo de nómina como porcentaje de ventas este mes";
    const selected: MultiBusinessPlan = { ...plan, metrics: [{ source: "expenseEntries", field: "amount", label: "Gastos", filters: [] }, plan.metrics[2], plan.metrics[0]], derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: 1 }], denominator: 2 } };
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    expect(calculateBusinessResult(selected.derived!, [149000, 775420, 1107300]).value).toBe(924420 / 1107300 * 100);
    expect(requestFidelityIssue(question, buildMultiBusinessSpec(selected, question))).toBeNull();
  });

  it.each(["barras", "tabla"])("honors an explicit %s request for the derived result", (view) => {
    const question = `${view === "tabla" ? "Tabla" : "Gráfico de barras"}: ${intent}`;
    const spec = buildMultiBusinessSpec({ ...plan, view: view === "tabla" ? "table" : "bar" }, question);
    expect(view === "tabla" ? spec.elements.chart : spec.elements.chart.type).toBe(view === "tabla" ? undefined : "BarChartCard");
    if (view === "barras") expect((spec.elements.chart.props.data as { value: number }[])[0].value).toBe(-692260);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("uses the same formula per month when every source has historical records", () => {
    const question = "Líneas de ventas menos compras y costo de nómina últimos 3 meses";
    const selected: MultiBusinessPlan = { ...plan, range: requestedComparisonRange(question), view: "line" };
    const spec = buildMultiBusinessSpec(selected, question);
    expect(spec.elements.chart.type).toBe("LineChartCard");
    const periods = (spec.elements.chart.props.data as { month: string; value: number | null }[]).map((row) => row.month);
    const expected = periods.map((month) => {
      const sales = demoErpProvider.list("salesOrders").filter((row) => String(row.date).startsWith(month)).reduce((sum, row) => sum + Number(row.amount), 0);
      const purchases = demoErpProvider.list("purchaseOrders").filter((row) => String(row.date).startsWith(month)).reduce((sum, row) => sum + Number(row.amount), 0);
      const payroll = demoErpProvider.list("payrollRuns").find((row) => row.period === month)?.employerCost;
      return payroll === undefined || !sales || !purchases ? null : sales - purchases - Number(payroll);
    });
    expect((spec.elements.chart.props.data as { value: number | null }[]).map((row) => row.value)).toEqual(expected);
    expect((spec.elements.results.props.data as { coverage: string }[]).every((row) => row.coverage === "Cálculo verificado")).toBe(true);
    expect((spec.elements.chart.props.series as unknown[])).toHaveLength(1);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("computes a monthly ratio from each month's operands rather than one period's percentage", () => {
    const question = "Líneas del costo de nómina como porcentaje de ventas últimos 3 meses";
    const selected: MultiBusinessPlan = { month: plan.month, range: requestedComparisonRange(question), title: "Nómina sobre ventas", view: "line", metrics: [plan.metrics[2], plan.metrics[0]], derived: { kind: "ratioPercent", numerator: 0, denominator: 1 } };
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    const spec = buildMultiBusinessSpec(selected, question);
    expect((spec.elements.chart.props.series as { format: string }[])[0].format).toBe("percent");
    const months = (spec.elements.chart.props.data as { month: string; value: number | null }[]).map((row) => row.month);
    const expected = months.map((month) => {
      const payroll = demoErpProvider.list("payrollRuns").find((row) => row.period === month)?.employerCost;
      const sales = demoErpProvider.list("salesOrders").filter((row) => String(row.date).startsWith(month)).reduce((sum, row) => sum + Number(row.amount), 0);
      return payroll === undefined || !sales ? null : Number(payroll) / sales * 100;
    });
    expect((spec.elements.chart.props.data as { value: number | null }[]).map((row) => row.value)).toEqual(expected);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("never converts zero denominators, missing operands or non-finite math into figures", () => {
    expect(calculateBusinessResult({ kind: "ratioPercent", numerator: 0, denominator: 1 }, [10, 0])).toEqual({ value: null, format: "percent", issue: "Denominador cero" });
    expect(calculateBusinessResult(plan.derived!, [100, null, 10]).value).toBeNull();
    expect(calculateBusinessResult(plan.derived!, [100, Infinity, 10]).value).toBeNull();
    expect(calculateBusinessResult({ kind: "formula", terms: [{ metric: 4, coefficient: 1 }] }, [10]).value).toBeNull();
    expect(calculateBusinessResult({ kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }] }, [10, 10]).value).toBe(0);
  });

  it("rejects omitted operands, reversed signs, duplicate terms and changed rendered values", () => {
    expect(validateMultiBusinessPlan({ ...plan, derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: 1 }, { metric: 2, coefficient: -1 }] } }, intent)).toContain("signos");
    expect(validateMultiBusinessPlan({ ...plan, derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }] } }, intent)).toContain("Falta la fórmula");
    expect(validateMultiBusinessPlan({ ...plan, derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }, { metric: 1, coefficient: -1 }] } }, intent)).toContain("operandos");
    const spec = buildMultiBusinessSpec(plan, intent);
    spec.elements.result.props.value = "RD$1,000,000";
    expect(requestFidelityIssue(intent, spec)).toContain("no coinciden");
  });

  it("compiles grouping without silently approving a comparison instead", () => {
    const question = "Gráfico de ventas menos (compras más costo de nómina) este mes";
    expect(isMultiBusinessQuestion(question)).toBe(true);
    expect(validateMultiBusinessPlan({ ...plan, derived: undefined, view: "bar" }, question)).toContain("Falta la fórmula");
    expect(validateMultiBusinessPlan({ ...plan, view: "bar" }, question)).toBeNull();
    expect(requestFidelityIssue(question, buildMultiBusinessSpec({ ...plan, view: "bar" }, question))).toBeNull();
  });

  it("rejects a model that drops the sign reversal inside a subtracted group", () => {
    const question = "Ventas menos (compras menos costo de nómina) este mes";
    expect(validateMultiBusinessPlan(plan, question)).toContain("signos");
    const selected: MultiBusinessPlan = { ...plan, derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }, { metric: 2, coefficient: 1 }] } };
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    expect(calculateBusinessResult(selected.derived!, [1107300, 1024140, 775420]).value).toBe(858580);
    expect(requestFidelityIssue(question, buildMultiBusinessSpec(selected, question))).toBeNull();
  });
});
