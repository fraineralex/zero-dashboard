import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { accountingPieRequestIssue, accountingRatioPartition, requestedAccountingPie } from "./ratio-partition";
import { isMeasureRatioQuestion } from "./measure-ratio";
import { buildBusinessSpec, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { shouldPlanBusinessWithLuna, validateBusinessRequest } from "./luna-business-planner";
import { resolveSalesProfitabilityPlan } from "./sales-financials";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";

const credit: BusinessPlan = { source: "creditNotes", period: "all", measures: [{ field: "appliedAmount", label: "Consumido" }, { field: "amount", label: "Emitido" }], derived: { kind: "ratioPercent", numerator: "appliedAmount", denominator: "amount", label: "% consumido" }, view: "pie", limit: 30, title: "Consumo de notas de crédito" };
const notes = [
  { id: "NC-1", customer: "Cliente A", amount: 100, appliedAmount: 25, remainingAmount: 75 },
  { id: "NC-2", customer: "Cliente A", amount: 900, appliedAmount: 450, remainingAmount: 450 },
  { id: "NC-3", customer: "Cliente B", amount: 0, appliedAmount: 0, remainingAmount: 0 },
];
const provider = { list: () => notes };

describe("reusable verified part-and-complement UI composition", () => {
  it("constructs one overall pie from sums, not part plus total or averaged percentages", () => {
    const spec = buildBusinessSpec(credit, provider);
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Consumido", value: 475 }, { name: "Disponible", value: 525 }]);
    expect(spec.elements.pie0.props.unitLabel).toBe("Emitido");
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0].ratioPercent).toBe(47.5);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
  });
  it("recognizes paired accounting slices without demanding the word percentage", () => {
    const intent = "Tarta de notas de crédito consumidas y disponibles";
    expect(requestedAccountingPie(intent)?.family).toBe("creditNotes");
    expect(isMeasureRatioQuestion(intent)).toBe(true);
    expect(shouldPlanBusinessWithLuna(intent)).toBe(true);
    expect(validateBusinessRequest(credit, intent)).toBeNull();
    expect(accountingPieRequestIssue({ ...credit, groupBy: "customer", measures: [{ field: "amount", label: "Emitido" }], derived: undefined }, intent)).toContain("complemento");
    expect(requestedAccountingPie("Tarta de nómina neta y descuentos")?.part).toBe("net");
    expect(requestedAccountingPie("Tarta de nómina por departamento")).toBeUndefined();
    expect(requestedAccountingPie("Tabla de nómina neta y descuentos")).toBeUndefined();
  });
  it("honors per-entity decomposition, with a labeled pie for each non-zero base", () => {
    const spec = buildBusinessSpec({ ...credit, groupBy: "customer" }, provider);
    expect(spec.elements.pie0.props.title).toContain("Cliente A");
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Consumido", value: 475 }, { name: "Disponible", value: 525 }]);
    expect(Object.values(spec.elements).filter((element) => element.type === "PieChartCard")).toHaveLength(1);
    expect((spec.elements.records.props.data as Record<string, unknown>[]).find((row) => row.customer === "Cliente B")?.ratioPercent).toBeNull();
  });
  it("supports the reverse selected part without changing the whole or complement label", () => {
    const plan: BusinessPlan = { ...credit, measures: [{ field: "remainingAmount", label: "Disponible" }, credit.measures[1]], derived: { ...credit.derived!, numerator: "remainingAmount", label: "% disponible" } };
    const spec = buildBusinessSpec(plan, provider);
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Disponible", value: 525 }, { name: "Consumido", value: 475 }]);
  });
  it("uses net pay and deductions as parts of gross, never gross as an extra slice", () => {
    const plan: BusinessPlan = { ...credit, source: "payroll", measures: [{ field: "net", label: "Nómina neta" }, { field: "gross", label: "Nómina bruta" }], derived: { ...credit.derived!, numerator: "net", denominator: "gross", label: "% neto" } };
    const spec = buildBusinessSpec(plan, { list: () => [{ id: "EMP-1", employee: "Ana", gross: 100, net: 80, deductions: 20 }] });
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Nómina neta", value: 80 }, { name: "Deducciones", value: 20 }]);
    expect(validateBusinessRequest(plan, "Tarta de nómina neta como porcentaje del bruto")).toBeNull();
    expect(requestFidelityIssue("Tarta de nómina neta como porcentaje del bruto", buildBusinessSpec(plan))).toBeNull();
  });
  it("composes sales margin vs costs from historical lines and retains monetary evidence", () => {
    const intent = "Tarta de porcentaje de margen bruto de ventas";
    const plan = resolveSalesProfitabilityPlan({ ...credit, source: "salesLines" }, intent);
    const spec = buildBusinessSpec(plan, { list: () => [{ id: "L1", product: "Café", quantity: 2, unitCostAtSale: 20, subtotal: 100 }] });
    expect(spec.elements.pie0.props.data).toEqual([{ name: "Utilidad bruta", value: 60 }, { name: "Costo de ventas", value: 40 }]);
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0].costOfSales).toBe(40);
    expect(validateBusinessRequest(plan, intent)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec(plan))).toBeNull();
  });
  it("accepts aliases while rejecting filtered, averaged or unrelated operands as pie partitions", () => {
    const aliased: BusinessPlan = { ...credit, measures: [{ ...credit.measures[0], as: "used" }, { ...credit.measures[1], as: "issued" }], derived: { ...credit.derived!, numerator: "used", denominator: "issued" } };
    expect(accountingRatioPartition(aliased)?.label).toBe("Disponible");
    expect(buildBusinessSpec(aliased, provider).elements.pie0.props.data).toEqual([{ name: "Consumido", value: 475 }, { name: "Disponible", value: 525 }]);
    expect(accountingRatioPartition({ ...credit, measures: [{ ...credit.measures[0], filters: [{ field: "customer", value: "Cliente A" }] }, credit.measures[1]] })).toBeUndefined();
    expect(accountingRatioPartition({ ...credit, measures: [{ ...credit.measures[0], aggregation: "average" }, credit.measures[1]] })).toBeUndefined();
    expect(accountingRatioPartition({ ...credit, source: "journalEntries", measures: [{ field: "debit", label: "Débito" }, { field: "credit", label: "Crédito" }], derived: { ...credit.derived!, numerator: "debit", denominator: "credit" } })).toBeUndefined();
    expect(validateBusinessPlan({ ...credit, source: "payrollRuns", measures: [{ field: "employerTaxes", label: "Aportes" }, { field: "gross", label: "Bruto" }], derived: { ...credit.derived!, numerator: "employerTaxes", denominator: "gross" } })).toContain("porcentaje");
  });
  it("verifies raw ledger identities before aggregation instead of hiding bad records in a total", () => {
    expect(() => buildBusinessSpec(credit, { list: () => [{ ...notes[0], remainingAmount: 999 }] })).toThrow("reconcilian");
    expect(() => buildBusinessSpec(credit, { list: () => [{ amount: 100 }] })).toThrow("verificable");
    expect(() => buildBusinessSpec(credit, { list: () => [{ ...notes[0], appliedAmount: 120, remainingAmount: -20 }] })).toThrow("porciones");
    const empty = buildBusinessSpec(credit, { list: () => [notes[2]] });
    expect(Object.values(empty.elements).some((element) => element.type === "PieChartCard")).toBe(false);
    expect(empty.elements.empty.props.title).toContain("cifra verificable");
  });
});
