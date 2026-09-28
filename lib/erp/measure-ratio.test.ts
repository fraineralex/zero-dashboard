import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, validateBusinessPlan, planBusinessQuestion, type BusinessPlan } from "./business-question";
import { validateBusinessRequest } from "./luna-business-planner";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { isMeasureRatioQuestion } from "./measure-ratio";
import type { ErpReadProvider, ErpRecord } from "./demo";
import { dashboardCatalog } from "@/lib/dashboard/catalog";

const base: BusinessPlan = { source: "creditNotes", period: "thisMonth", measures: [{ field: "appliedAmount", label: "Consumido" }, { field: "amount", label: "Emitido" }], derived: { kind: "ratioPercent", numerator: "appliedAmount", denominator: "amount", label: "% consumido" }, view: "summary", limit: 30, title: "Consumo de notas de crédito" };
const rows: ErpRecord[] = [
  { id: "NC1", date: "2026-09-12", customer: "Cliente A", amount: 100, appliedAmount: 100 },
  { id: "NC2", date: "2026-09-13", customer: "Cliente A", amount: 900, appliedAmount: 0 },
  { id: "NC3", date: "2026-09-14", customer: "Cliente B", amount: 100, appliedAmount: 50 },
  { id: "NC4", date: "2026-09-15", customer: "Sin base", amount: 0, appliedAmount: 0 },
  { id: "OLD", date: "2026-08-15", customer: "Anterior", amount: 10000, appliedAmount: 10000 },
];
const provider: ErpReadProvider = { list: () => rows };
describe("safe generated same-source ratios", () => {
  it("requires a calculation instead of prepared amounts without changing pie or growth requests", () => {
    const question = "Qué porcentaje de las notas de crédito emitidas este mes ha sido consumido";
    expect(isMeasureRatioQuestion(question)).toBe(true);
    expect(isMeasureRatioQuestion("Tabla de los 2 clientes con mayor porcentaje consumido de las notas de crédito este mes")).toBe(true);
    expect(planBusinessQuestion(question)).toBeNull();
    expect(requestFidelityIssue(question, { root: "root", state: {}, elements: {} })).toContain("porcentaje");
    expect(isMeasureRatioQuestion("torta con porcentaje por departamento en nómina del total")).toBe(false);
    expect(isMeasureRatioQuestion("porcentaje de crecimiento de nómina del mes anterior")).toBe(false);
  });
  it("uses ratio of sums, filters the period and excludes previous-month rows", () => {
    const spec = buildBusinessSpec(base, provider, "2026-09-26");
    expect(spec.elements.ratio.props.value).toBe("13.64%");
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0]).toMatchObject({ amount: 1100, appliedAmount: 150 });
  });
  it("ranks computed percentages before limiting, not underlying monetary totals", () => {
    const plan: BusinessPlan = { ...base, groupBy: "customer", view: "bar", orderBy: { field: "ratioPercent", direction: "desc" }, limit: 1 };
    const spec = buildBusinessSpec(plan, provider, "2026-09-26");
    expect(spec.elements.chart.props.data).toEqual([{ name: "Cliente B", ratioPercent: 50 }]);
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0].id).toBe("Cliente B");
    expect(spec.elements.records.props.total).toBeUndefined();
    expect(buildBusinessSpec({ ...plan, limit: 30 }, provider).elements.records.props.data).toEqual(expect.arrayContaining([expect.objectContaining({ customer: "Sin base", ratioPercent: null }), expect.objectContaining({ customer: "Cliente A", ratioPercent: 10 })]));
  });
  it("supports grouped tables and crossed temporal lines without losing identity", () => {
    const question = "Tabla de notas de crédito consumidas como porcentaje del total emitido por cliente este mes";
    expect(validateBusinessRequest({ ...base, groupBy: "customer", view: "table" }, question)).toBeNull();
    const spec = buildBusinessSpec({ ...base, period: "all", groupBy: "date", timeGrain: "month", seriesBy: "customer", view: "line" }, provider);
    expect(spec.elements.chart.props.format).toBe("percent");
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toEqual(["date", "customer", "appliedAmount", "amount", "ratioPercent"]);
  });
  it("validates payroll numerator and gross denominator, not a generic gross-salary view", () => {
    const plan: BusinessPlan = { ...base, source: "payroll", period: "all", groupBy: "department", view: "bar", measures: [{ field: "deductions", label: "Descuentos" }, { field: "gross", label: "Bruto" }], derived: { kind: "ratioPercent", numerator: "deductions", denominator: "gross", label: "% descuentos" } };
    expect(validateBusinessRequest(plan, "Gráfico de barras de descuentos como porcentaje del sueldo bruto por departamento")).toBeNull();
    expect(buildBusinessSpec(plan).elements.root.props.periodLabel).toBe("Sin período asignado");
    expect(validateBusinessRequest({ ...base, derived: { ...base.derived!, numerator: "amount", denominator: "appliedAmount" } }, "Qué porcentaje de las notas de crédito ha sido consumido")).toContain("dividido");
    const taxes: BusinessPlan = { ...base, source: "payrollRuns", measures: [{ field: "employerTaxes", label: "Aportes patronales" }, { field: "gross", label: "Bruto" }], derived: { kind: "ratioPercent", numerator: "employerTaxes", denominator: "gross", label: "% aportes" } };
    expect(validateBusinessRequest(taxes, "Porcentaje de aportes patronales respecto al sueldo bruto de nómina este mes")).toBeNull();
  });
  it("allows verified complementary pies but rejects invented fields, averages and unrelated ratios", () => {
    expect(validateBusinessPlan({ ...base, view: "pie", groupBy: "customer" })).toBeNull();
    expect(validateBusinessPlan({ ...base, source: "payrollRuns", measures: [{ field: "employerTaxes", label: "Aportes" }, { field: "gross", label: "Bruto" }], derived: { ...base.derived!, numerator: "employerTaxes", denominator: "gross" }, view: "pie" })).toContain("porcentaje");
    expect(validateBusinessPlan({ ...base, measures: [{ field: "appliedAmount", label: "Consumido", aggregation: "average" }, base.measures[1]] })).toContain("porcentaje");
    expect(validateBusinessPlan({ ...base, derived: { ...base.derived!, numerator: "arbitraryCode" } })).toContain("porcentaje");
    const zeros: ErpReadProvider = { list: () => [rows[3]] };
    expect(buildBusinessSpec(base, zeros).elements.ratio.props.value).toBe("—");
  });
  it("validates generated components and refuses tampered percentages at the final fidelity boundary", () => {
    const question = "Tabla de notas de crédito consumidas como porcentaje del total emitido por cliente este mes";
    const spec = buildBusinessSpec({ ...base, view: "table", groupBy: "customer" });
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    const data = spec.elements.records.props.data as Record<string, unknown>[];
    data[0].ratioPercent = 999;
    expect(requestFidelityIssue(question, spec)).toContain("no coinciden");
  });
});
