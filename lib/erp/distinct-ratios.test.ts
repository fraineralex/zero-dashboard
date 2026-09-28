import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, executeBusinessPlan, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { validateBusinessRequest } from "./luna-business-planner";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import type { ErpReadProvider, ErpRecord } from "./demo";

const question = "Qué porcentaje de clientes únicos con facturas este mes tiene alguna factura pendiente de cobro respecto al total de clientes únicos";
const plan: BusinessPlan = { source: "customerInvoices", period: "thisMonth", measures: [
  { field: "customer", as: "selected", label: "Clientes con deuda", aggregation: "distinctCount", filters: [{ field: "status", value: "Por cobrar" }] },
  { field: "customer", as: "total", label: "Clientes facturados", aggregation: "distinctCount" },
], derived: { kind: "ratioPercent", numerator: "selected", denominator: "total", label: "% clientes con deuda" }, view: "summary", limit: 30, title: "Clientes únicos con facturas pendientes" };
const rows: ErpRecord[] = [
  { id: "1", date: "2026-09-12", customer: "A", status: "Por cobrar" },
  { id: "2", date: "2026-09-12", customer: "A", status: "Pagada" },
  { id: "3", date: "2026-09-12", customer: "B", status: "Pagada" },
  { id: "4", date: "2026-09-13", customer: "C", status: "Por cobrar" },
  { id: "5", date: "2026-09-13", customer: "D", status: "Por cobrar" },
  { id: "6", date: "2026-09-13", customer: "E", status: "Pagada" },
  { id: "7", date: "2026-09-13", customer: "F", status: "Pagada" },
  { id: "8", date: "2026-09-13", customer: "G", status: "Pagada" },
  { id: "old", date: "2026-08-12", customer: "Previous", status: "Por cobrar" },
];
const provider: ErpReadProvider = { list: () => rows };

describe("ratios of unique business entities", () => {
  it("deduplicates identities within the exact period, not invoice rows", () => {
    expect(validateBusinessRequest(plan, question)).toBeNull();
    expect(executeBusinessPlan(plan, provider, "2026-09-28").totals).toEqual({ selected: 3, total: 7 });
    expect(buildBusinessSpec(plan, provider, "2026-09-28").elements.ratio.props.value).toBe("42.86%");
  });
  it("creates disjoint pie slices even when an entity has paid and pending documents", () => {
    const spec = buildBusinessSpec({ ...plan, view: "pie" }, provider);
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Clientes con deuda", value: 3 }, { name: "Resto", value: 4 }]);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
  });
  it("ranks primary groups by re-deduplicated sets across secondary categories before limit", () => {
    const spec = buildBusinessSpec({ ...plan, groupBy: "date", seriesBy: "status", view: "bar", orderBy: { field: "ratioPercent", direction: "desc" }, limit: 1 }, provider);
    expect((spec.elements.chart.props.data as { name: string }[]).map((row) => row.name)).toEqual(["2026-09-12"]);
    expect((spec.elements.records.props.data as ErpRecord[]).every((row) => row.date === "2026-09-12")).toBe(true);
  });
  it("shows aggregate evidence in tables instead of misleading percentages per invoice", () => {
    const spec = buildBusinessSpec({ ...plan, view: "table" }, provider);
    expect(spec.elements.records.props.data).toEqual([{ selected: 3, total: 7, id: "Total del período", ratioPercent: 3 / 7 * 100 }]);
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toEqual(["selected", "total", "ratioPercent"]);
  });
  it("rejects document counts, mixed aggregations and deduplication of the wrong identity", () => {
    expect(validateBusinessRequest({ ...plan, measures: plan.measures.map((measure) => ({ ...measure, field: "count", aggregation: "sum" })) }, question)).toContain("distintas");
    expect(validateBusinessPlan({ ...plan, measures: [plan.measures[0], { ...plan.measures[1], aggregation: "sum" }] })).not.toBeNull();
    expect(validateBusinessRequest({ ...plan, measures: plan.measures.map((measure) => ({ ...measure, field: "id" })) }, question)).toContain("entidad");
  });
  it("does not invent an entity for absent or empty identities", () => {
    expect(executeBusinessPlan(plan, { list: () => [...rows, { id: "blank", date: "2026-09-12", customer: "", status: "Por cobrar" }, { id: "missing", date: "2026-09-12", status: "Por cobrar" }] }).totals).toEqual({ selected: 3, total: 7 });
  });
  it("rejects accidental foreign characters in generated Spanish labels, without rewriting data identities", () => {
    expect(validateBusinessRequest({ ...plan, measures: [plan.measures[0], { ...plan.measures[1], label: "Clientes con facturas de购" }] }, question)).toContain("etiquetas");
    expect(validateBusinessRequest({ ...plan, title: "Clientes 购" }, `${question} (empresa 购)`)).toBeNull();
  });
});
