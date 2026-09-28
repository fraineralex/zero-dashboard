import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, planBusinessQuestion, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { validateBusinessRequest } from "./luna-business-planner";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import type { ErpReadProvider } from "./demo";
import { isInventoryValueQuestion } from "./row-product";

const question = "Muéstrame el valor del inventario";
const plan: BusinessPlan = { source: "stock", period: "all", measures: [{ field: "available", label: "Disponible" }, { field: "unitCost", label: "Costo unitario" }], derived: { kind: "rowProduct", numerator: "available", denominator: "unitCost", label: "Valor al costo" }, view: "table", limit: 30, title: "Valor del inventario" };
const provider: ErpReadProvider = { list: () => [
  { id: "A", product: "Café", warehouse: "SD", available: 2, unitCost: 100 },
  { id: "B", product: "Arroz", warehouse: "SD", available: 3, unitCost: 10 },
  { id: "C", product: "Agua", warehouse: "Santiago", available: 0, unitCost: 500 },
  { id: "D", product: "Leche", warehouse: "Santiago", available: 1, unitCost: 300 },
] };

describe("row-first monetary calculations feeding generated views", () => {
  it("cannot silently substitute stock quantities for requested monetary value", () => {
    expect(planBusinessQuestion(question)).toBeNull();
    expect(requestFidelityIssue(question, { root: "root", state: {}, elements: {} })).toContain("valor");
    expect(validateBusinessRequest(plan, question)).toBeNull();
    expect(isInventoryValueQuestion("Tabla de inventario con costo unitario")).toBe(false);
    expect(requestFidelityIssue(question, buildBusinessSpec(plan))).toBeNull();
  });
  it("retains named SKU records, unit prices, quantity, zero and exact monetary products", () => {
    const spec = buildBusinessSpec(plan, provider);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect((spec.elements.records.props.data as { rowProduct: number }[]).map((row) => row.rowProduct)).toEqual([300, 200, 30, 0]);
    expect(spec.elements.records.props.columns).toEqual(expect.arrayContaining([
      { key: "id", label: "SKU" }, { key: "product", label: "Producto" },
      { key: "available", label: "Disponible", format: "number" }, { key: "unitCost", label: "Costo unitario", format: "dop" },
    ]));
  });
  it("sums individual valuations instead of multiplying aggregate operands", () => {
    const spec = buildBusinessSpec({ ...plan, view: "summary" }, provider);
    expect(spec.elements.value.props.value).toContain("530");
    expect(spec.elements.records.props.data).toEqual([{ available: 6, rowProduct: 530 }]);
  });
  it("groups by warehouse with monetary chart axes and no misleading sum of unit costs", () => {
    const spec = buildBusinessSpec({ ...plan, groupBy: "warehouse", view: "bar" }, provider);
    expect(spec.elements.chart.props.data).toEqual([{ name: "Santiago", rowProduct: 300 }, { name: "SD", rowProduct: 230 }]);
    expect(spec.elements.chart.props.format).toBe("dop");
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toEqual(["warehouse", "available", "rowProduct"]);
  });
  it("ranks computed value before limiting and reaggregates across secondary groups", () => {
    const spec = buildBusinessSpec({ ...plan, limit: 1, orderBy: { field: "rowProduct", direction: "desc" } }, provider);
    expect(spec.elements.records.props.data).toEqual([expect.objectContaining({ id: "D", rowProduct: 300 })]);
    const grouped = buildBusinessSpec({ ...plan, groupBy: "warehouse", seriesBy: "product", limit: 1, view: "bar", orderBy: { field: "rowProduct", direction: "desc" } }, provider);
    expect((grouped.elements.records.props.data as { warehouse: string }[]).every((row) => row.warehouse === "Santiago")).toBe(true);
    expect(dashboardCatalog.validate(grouped).success).toBe(true);
  });
  it("can render additive valuations as a pie but rejects negative parts", () => {
    const spec = buildBusinessSpec({ ...plan, groupBy: "warehouse", view: "pie" }, provider);
    expect(spec.elements.chart.props.data).toEqual([{ name: "Santiago", value: 300 }, { name: "SD", value: 230 }]);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(() => buildBusinessSpec({ ...plan, groupBy: "warehouse", view: "pie" }, { list: () => [{ warehouse: "SD", available: -1, unitCost: 100 }] })).toThrow("negativos");
  });
  it("rejects missing operands, wrong fields, independent operand filters and identity loss", () => {
    expect(() => buildBusinessSpec(plan, { list: () => [{ available: 10 }] })).toThrow("costo unitario");
    expect(validateBusinessPlan({ ...plan, measures: [{ field: "minimum", label: "Mínimo" }, plan.measures[1]] })).toContain("registro");
    expect(validateBusinessPlan({ ...plan, measures: [{ ...plan.measures[0], filters: [{ field: "warehouse", value: "SD" }] }, plan.measures[1]] })).toContain("registro");
    expect(validateBusinessRequest({ ...plan, groupBy: "product" }, "Tabla del valor del inventario con SKU y nombre")).toContain("SKU");
    expect(validateBusinessRequest(plan, "Tabla de existencias por producto")).toContain("no fue solicitada");
  });
});
