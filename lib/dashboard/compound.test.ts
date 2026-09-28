import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { combineAnalyticalViews, extractAnalyticalViews, splitAnalyticalRequest } from "./compound";
import { requestFidelityIssue } from "./fidelity";
import { buildBusinessSpec, planBusinessQuestion, type BusinessPlan } from "@/lib/erp/business-question";
import { validateBusinessRequest } from "@/lib/erp/luna-business-planner";
import { dashboardCatalog } from "./catalog";
import { validateCanvasDesign } from "./design-system";

const intent = "Muéstrame una tarta de gastos por categoría este mes y una tabla de los últimos 10 tickets POS con cajera y monto";
const sections = splitAnalyticalRequest(intent);
const expenses: BusinessPlan = { source: "expenseEntries", period: "thisMonth", measures: [{ field: "amount", label: "Gastos" }], groupBy: "category", view: "pie", limit: 30, title: "Gastos por categoría" };
const tickets: BusinessPlan = { source: "posTickets", period: "all", measures: [{ field: "amount", label: "Cobrado" }], view: "table", orderBy: { field: "soldAt", direction: "desc" }, limit: 10, title: "Últimos tickets POS" };
const parts = () => [{ intent: sections[0], spec: buildBusinessSpec(planBusinessQuestion(sections[0]) ?? expenses) }, { intent: sections[1], spec: buildBusinessSpec(planBusinessQuestion(sections[1]) ?? tickets) }];
describe("multiple independent analytical views in one canvas", () => {
  it("splits explicit requests, not measures or comparisons inside one chart", () => {
    expect(sections).toEqual(["Muéstrame una tarta de gastos por categoría este mes", "una tabla de los últimos 10 tickets POS con cajera y monto"]);
    expect(splitAnalyticalRequest("gráfico de nómina y compras y ventas")).toHaveLength(1);
    expect(splitAnalyticalRequest("tarta de gastos; tabla de compras")).toHaveLength(2);
  });
  it("retains all requested sections without nested layouts or colliding node IDs", () => {
    expect(validateBusinessRequest(tickets, sections[1])).toBeNull();
    const spec = combineAnalyticalViews(intent, parts());
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(spec.elements.root.props.periodLabel).toBe("Períodos independientes");
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(extractAnalyticalViews(intent, spec)).toEqual(parts());
    expect(Object.values(spec.elements).some((element) => element.type === "PieChartCard")).toBe(true);
    const table = spec.elements.section1_records;
    expect((table.props.data as { cashier: string }[])).toHaveLength(10);
    expect((table.props.data as { cashier: string }[]).every((row) => row.cashier)).toBe(true);
  });
  it("rejects missing, substituted, hidden or modified sections", () => {
    expect(requestFidelityIssue(intent, parts()[0].spec)).toContain("vistas");
    const spec = combineAnalyticalViews(intent, parts());
    spec.elements.section1_records.props.data = [];
    expect(requestFidelityIssue(intent, spec)).not.toBeNull();
    const missing = combineAnalyticalViews(intent, parts());
    missing.elements.root.children = missing.elements.root.children?.slice(0, 1);
    expect(requestFidelityIssue(intent, missing)).not.toBeNull();
    expect(() => combineAnalyticalViews(intent, parts().reverse())).toThrow("conservar");
  });
  it("does not turn a request to compare cashiers into an ungrouped list", () => {
    expect(validateBusinessRequest(tickets, "tabla de los últimos 10 tickets POS comparando cajeras")).toContain("comparación");
  });
});
