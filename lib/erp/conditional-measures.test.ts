import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, executeBusinessPlan, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { allowedBusinessSources, validateBusinessRequest } from "./luna-business-planner";
import { isConditionalShareQuestion } from "./measure-ratio";
import { isMultiBusinessQuestion } from "./multi-business";
import { requestedComparisonSources } from "./comparison";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import type { ErpReadProvider, ErpRecord } from "./demo";

const invoices: ErpRecord[] = [
  { id: "F1", date: "2026-09-12", customer: "A", status: "Por cobrar", amount: 100 },
  { id: "F2", date: "2026-09-12", customer: "A", status: "Pagada", amount: 900 },
  { id: "F3", date: "2026-09-13", customer: "B", status: "Por cobrar", amount: 300 },
  { id: "F4", date: "2026-09-14", customer: "B", status: "Pagada", amount: 100 },
  { id: "OLD", date: "2026-08-14", customer: "A", status: "Por cobrar", amount: 9000 },
];
const provider: ErpReadProvider = { list: () => invoices };
const base: BusinessPlan = { source: "customerInvoices", period: "thisMonth", measures: [
  { field: "amount", as: "pending", label: "Importe pendiente", filters: [{ field: "status", op: "eq", value: "Por cobrar" }] },
  { field: "amount", as: "allInvoices", label: "Total facturado" },
], derived: { kind: "ratioPercent", numerator: "pending", denominator: "allInvoices", label: "% pendiente" }, view: "summary", limit: 30, title: "Porcentaje pendiente del total facturado" };

describe("conditional analytical measures keep the requested universe", () => {
  it("calculates a subset's percentage without filtering its denominator or period", () => {
    expect(executeBusinessPlan(base, provider).totals).toEqual({ pending: 400, allInvoices: 1400 });
    expect(buildBusinessSpec(base, provider).elements.ratio.props.value).toBe("28.57%");
    expect(validateBusinessRequest(base, "Qué porcentaje del importe total de facturas de clientes de este mes sigue pendiente de cobro")).toBeNull();
    expect(validateBusinessRequest({ ...base, filters: base.measures[0].filters }, "Qué porcentaje del importe total de facturas de clientes de este mes sigue pendiente de cobro")).toContain("denominador");
  });
  it("preserves every denominator group including groups with zero selected records", () => {
    const attendance: BusinessPlan = { ...base, source: "attendance", groupBy: "department", view: "bar", measures: [{ field: "count", as: "late", label: "Llegadas tarde", filters: [{ field: "status", op: "eq", value: "Tardanza" }] }, { field: "count", as: "total", label: "Marcaciones" }], derived: { kind: "ratioPercent", numerator: "late", denominator: "total", label: "% tarde" } };
    const attendanceRows: ErpRecord[] = [
      { id: "1", date: "2026-09-12", department: "Ventas", status: "Tardanza" },
      { id: "2", date: "2026-09-12", department: "Ventas", status: "A tiempo" },
      { id: "3", date: "2026-09-12", department: "Compras", status: "A tiempo" },
    ];
    const spec = buildBusinessSpec(attendance, { list: () => attendanceRows });
    expect(spec.elements.chart.props.data).toEqual([{ name: "Ventas", ratioPercent: 50 }, { name: "Compras", ratioPercent: 0 }]);
    expect(validateBusinessRequest(attendance, "Gráfico de barras del porcentaje de llegadas tarde por departamento este mes")).toBeNull();
  });
  it("composes previously unnamed categorical subsets and accepts status gender without changing the total", () => {
    const question = "Qué porcentaje del importe de las órdenes de compra de este mes está recibido respecto al total";
    const purchases: BusinessPlan = { ...base, source: "purchaseOrders", measures: [
      { field: "amount", as: "received", label: "Compras recibidas", filters: [{ field: "status", value: "Recibida" }] },
      { field: "amount", as: "total", label: "Compras totales" },
    ], derived: { kind: "ratioPercent", numerator: "received", denominator: "total", label: "% recibido" } };
    expect(isConditionalShareQuestion(question)).toBe(true);
    expect(validateBusinessRequest(purchases, question)).toBeNull();
    expect(validateBusinessRequest({ ...purchases, filters: [{ field: "status", op: "eq", value: "Recibida" }] }, question)).toContain("denominador");
    expect(validateBusinessRequest({ ...purchases, measures: [{ ...purchases.measures[0], filters: [{ field: "status", value: "Confirmada" }] }, purchases.measures[1]] }, question)).toContain("filtro");
  });
  it("counts employees in a named department without grouping or routing to sales", () => {
    const question = "Qué porcentaje de empleados son del departamento de Ventas respecto al total de empleados";
    const employees: BusinessPlan = { ...base, source: "payroll", period: "all", measures: [
      { field: "count", as: "selected", label: "Empleados de Ventas", filters: [{ field: "department", value: "Ventas" }] },
      { field: "count", as: "total", label: "Total de empleados" },
    ], derived: { kind: "ratioPercent", numerator: "selected", denominator: "total", label: "% de empleados" } };
    expect(allowedBusinessSources(question)).toEqual(["payroll"]);
    expect(validateBusinessRequest(employees, question)).toBeNull();
    expect(buildBusinessSpec(employees).elements.ratio.props.value).toBe("25%");
  });
  it("produces disjoint subset and remainder slices instead of double-counting the total", () => {
    const spec = buildBusinessSpec({ ...base, view: "pie" }, provider);
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Importe pendiente", value: 400 }, { name: "Resto", value: 1000 }]);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateBusinessPlan({ ...base, view: "pie", measures: [base.measures[0], { ...base.measures[1], filters: [{ field: "status", op: "eq", value: "Pagada" }] }] })).not.toBeNull();
    const negatives: ErpReadProvider = { list: () => [{ ...invoices[0], amount: -1 }] };
    expect(() => buildBusinessSpec({ ...base, view: "pie" }, negatives)).toThrow("no negativos");
  });
  it("counts out-of-stock products, rather than dividing quantities or showing only empty stock", () => {
    const stock: BusinessPlan = { ...base, source: "stock", period: "all", measures: [{ field: "count", as: "empty", label: "Productos sin stock", filters: [{ field: "available", op: "eq", value: 0 }] }, { field: "count", as: "total", label: "Todos los productos" }], derived: { kind: "ratioPercent", numerator: "empty", denominator: "total", label: "% sin stock" } };
    expect(validateBusinessRequest(stock, "Porcentaje de productos sin stock respecto al total de productos")).toBeNull();
    expect(buildBusinessSpec(stock, { list: () => [{ id: "A", available: 0 }, { id: "B", available: 15 }, { id: "C", available: 0 }, { id: "D", available: 30 }] }).elements.ratio.props.value).toBe("50%");
  });
  it("supports conditional side-by-side measures, temporal series and matrices beyond ratios", () => {
    const comparison: BusinessPlan = { ...base, derived: undefined, groupBy: "customer", view: "bar" };
    const spec = buildBusinessSpec(comparison, provider);
    expect(spec.elements.chart.props.series).toEqual([{ key: "pending", label: "Importe pendiente", format: "dop" }, { key: "allInvoices", label: "Total facturado", format: "dop" }]);
    expect(spec.elements.chart.props.data).toEqual([{ name: "B", pending: 300, allInvoices: 400, value: 300 }, { name: "A", pending: 100, allInvoices: 1000, value: 100 }]);
    const matrix = buildBusinessSpec({ ...comparison, groupBy: "date", seriesBy: "customer", view: "matrix", measures: [base.measures[0]] }, provider);
    expect(matrix.elements.matrix.props.total).toBe(400);
    expect(dashboardCatalog.validate(matrix).success).toBe(true);
  });
  it("keeps POS subset-vs-rest in one source, not a sales-orders/POS comparison", () => {
    const question = "Gráfico de tarta de las ventas POS cobradas con tarjeta frente al resto este mes";
    expect(isConditionalShareQuestion(question)).toBe(true);
    expect(isMultiBusinessQuestion(question)).toBe(false);
    expect(requestedComparisonSources(question)).toEqual([]);
  });
  it("blocks bad aliases, unavailable fields, invented filters and wrong counting bases", () => {
    for (const key of ["__proto__", "constructor", "customer", "id", "ratioPercent", "unsafe()", "a".repeat(41)]) expect(validateBusinessPlan({ ...base, measures: [{ ...base.measures[0], as: key }, base.measures[1]], derived: undefined })).not.toBeNull();
    expect(validateBusinessPlan({ ...base, measures: [{ ...base.measures[0], filters: [{ field: "secret", value: "x" }] }, base.measures[1]] })).toContain("filtro");
    expect(validateBusinessRequest({ ...base, measures: [{ ...base.measures[0], filters: [{ field: "customer", value: "A" }] }, base.measures[1]] }, "Qué porcentaje de las facturas está pendiente de cobro")).toContain("condición");
    expect(validateBusinessRequest({ ...base, measures: base.measures.map((measure) => ({ ...measure, field: "count" })) }, "Qué porcentaje del importe total de facturas de clientes sigue pendiente de cobro")).toContain("importes");
  });
  it("checks actual demo data and rejects a prepared substitute or modified percentage", () => {
    const question = "Qué porcentaje del importe total de facturas de clientes de este mes sigue pendiente de cobro";
    const spec = buildBusinessSpec(base);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    spec.elements.ratio.props.value = "100%";
    expect(requestFidelityIssue(question, spec)).toContain("no coinciden");
    expect(requestFidelityIssue(question, { root: "root", state: {}, elements: {} })).toContain("porcentaje");
  });
});
