import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, validateBusinessPlan, planBusinessQuestion, type BusinessPlan } from "./business-question";
import { resolveBusinessCalendarFilters, validateBusinessRequest } from "./luna-business-planner";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import type { ErpReadProvider } from "./demo";
import { demoErpProvider } from "./demo";

const question = "Tabla de productos con SKU, nombre, stock disponible, mínimo y diferencia respecto al mínimo";
const plan: BusinessPlan = { source: "stock", period: "all", measures: [{ field: "available", label: "Disponible" }, { field: "minimum", label: "Mínimo" }], derived: { kind: "difference", numerator: "available", denominator: "minimum", label: "Diferencia al mínimo" }, view: "table", limit: 30, title: "Inventario y diferencia al mínimo" };
const provider: ErpReadProvider = { list: () => [
  { id: "A", product: "Déficit", warehouse: "SD", available: 0, minimum: 12 },
  { id: "B", product: "Exacto", warehouse: "SD", available: 12, minimum: 12 },
  { id: "C", product: "Superávit", warehouse: "Santiago", available: 20, minimum: 12 },
] };
describe("safe calculated differences generated from a business request", () => {
  it("rejects a prepared table that silently omits the calculated field", () => {
    expect(planBusinessQuestion(question)).toBeNull();
    expect(requestFidelityIssue(question, { root: "root", state: {}, elements: {} })).toContain("diferencia");
    expect(validateBusinessRequest(plan, question)).toBeNull();
    expect(validateBusinessRequest({ ...plan, groupBy: "product" }, question)).toContain("SKU");
    expect(requestFidelityIssue(question, buildBusinessSpec(plan))).toBeNull();
  });
  it("keeps named products, operands, signed differences and zero in a real table", () => {
    const spec = buildBusinessSpec(plan, provider);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect((spec.elements.records.props.data as { difference: number }[]).map((row) => row.difference)).toEqual([8, 0, -12]);
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toEqual(["id", "product", "warehouse", "available", "minimum", "difference"]);
  });
  it("ranks the calculated value before limiting individual records", () => {
    const spec = buildBusinessSpec({ ...plan, limit: 1, orderBy: { field: "difference", direction: "asc" } }, provider);
    expect(spec.elements.records.props.data).toEqual([expect.objectContaining({ id: "A", difference: -12 })]);
  });
  it("preserves grouped deficits in a chart and subtracts totals in a summary", () => {
    const spec = buildBusinessSpec({ ...plan, groupBy: "warehouse", view: "bar" }, provider);
    expect(spec.elements.chart.props.data).toEqual([{ name: "Santiago", difference: 8 }, { name: "SD", difference: -12 }]);
    expect(spec.elements.chart.props.format).toBe("number");
    expect(buildBusinessSpec({ ...plan, view: "summary" }, provider).elements.difference.props.value).toBe("-4");
  });
  it("rejects wrong operation, operand direction, missing fields, units and misleading pie", () => {
    expect(validateBusinessRequest({ ...plan, derived: { ...plan.derived!, kind: "ratioPercent" } }, question)).toContain("diferencia");
    expect(validateBusinessRequest({ ...plan, derived: { ...plan.derived!, numerator: "minimum", denominator: "available" } }, question)).toContain("orden");
    expect(validateBusinessPlan({ ...plan, view: "pie" })).toContain("tarta");
    expect(validateBusinessPlan({ ...plan, measures: [{ field: "unitCost", label: "Costo" }, plan.measures[1]], derived: { ...plan.derived!, numerator: "unitCost" } })).toContain("unidades");
    expect(() => buildBusinessSpec(plan, { list: () => [{ id: "Missing", available: 5 }] })).toThrow("operando");
  });
  it("uses currency for payroll gross minus net, without turning it into a percentage", () => {
    const payroll: BusinessPlan = { ...plan, source: "payroll", view: "summary", measures: [{ field: "gross", label: "Bruto" }, { field: "net", label: "Neto" }], derived: { kind: "difference", numerator: "gross", denominator: "net", label: "Bruto menos neto" } };
    expect(validateBusinessRequest(payroll, "Diferencia entre nómina bruta y neto")).toBeNull();
    expect(planBusinessQuestion("Tabla de nómina bruta menos neta por departamento")).toBeNull();
    expect(validateBusinessRequest({ ...payroll, derived: { ...payroll.derived!, numerator: "net", denominator: "gross" } }, "Bruta menos neta")).toContain("orden");
    const spec = buildBusinessSpec(payroll, { list: () => [{ id: "EMP1", employee: "Ana", gross: 1000, net: 850 }] });
    expect(spec.elements.difference.props.value).toContain("150");
    expect(spec.elements.difference.props.value).not.toContain("%");
    expect((spec.elements.records.props.columns as { format: string }[]).at(-1)?.format).toBe("dop");
    const monthly = buildBusinessSpec({ ...payroll, source: "payrollRuns", month: "2026-08" }, { list: () => [{ period: "2026-08", gross: 1000, net: 850 }, { period: "2026-09", gross: 2000, net: 1500 }] });
    expect(validateBusinessRequest({ ...payroll, source: "payrollRuns", month: "2026-08" }, "Muéstrame la diferencia entre nómina bruta y neta de agosto de 2026")).toBeNull();
    expect(validateBusinessRequest({ ...payroll, source: "payrollRuns", month: "2026-08", filters: [{ field: "period", op: "eq", value: "2026-08" }] }, "Diferencia de nómina bruta menos neta de agosto de 2026")).toBeNull();
    const augustLabel = demoErpProvider.list("payrollRuns").find((row) => row.period === "2026-08")!.month;
    expect(validateBusinessRequest({ ...payroll, source: "payrollRuns", month: "2026-08", filters: [{ field: "month", op: "eq", value: augustLabel }] }, "Diferencia de nómina bruta menos neta de agosto de 2026")).toBeNull();
    expect(validateBusinessRequest({ ...payroll, source: "payrollRuns", month: "2026-08", filters: [{ field: "period", op: "eq", value: "2026-09" }] }, "Diferencia de nómina bruta menos neta de agosto de 2026")).toContain("no solicitó");
    const scoped = resolveBusinessCalendarFilters({ ...payroll, source: "payrollRuns", month: "2026-09", filters: [{ field: "month", op: "eq", value: "Agosto 2026" }, { field: "status", op: "eq", value: "Cerrada" }], measures: [{ ...payroll.measures[0], filters: [{ field: "period", op: "eq", value: "2026-09" }] }, payroll.measures[1]] }, "Diferencia de nómina bruta menos neta de agosto de 2026 cerrada");
    expect(scoped.month).toBe("2026-08");
    expect(scoped.filters).toEqual([{ field: "status", op: "eq", value: "Cerrada" }]);
    expect(scoped.measures[0].filters).toEqual([]);
    expect(validateBusinessRequest(scoped, "Diferencia de nómina bruta menos neta de agosto de 2026 cerrada")).toBeNull();
    expect(requestFidelityIssue("Muéstrame la diferencia entre nómina bruta y neta de agosto de 2026", buildBusinessSpec({ ...payroll, source: "payrollRuns", month: "2026-08" }))).toBeNull();
    expect(monthly.elements.root.props.periodLabel).toBe("2026-08");
    expect(monthly.elements.difference.props.value).toContain("150");
  });
});
