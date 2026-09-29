import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, executeBusinessPlan, planBusinessQuestion, validateBusinessPlan, type BusinessPlan } from "@/lib/erp/business-question";
import { validateBusinessRequest } from "@/lib/erp/luna-business-planner";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";

const payroll: BusinessPlan = { source: "payrollCostAllocations", period: "thisMonth", groupBy: "department", seriesBy: "category", measures: [{ field: "amount", label: "Costo de nómina" }], view: "heatmap", limit: 30, title: "Costo de nómina por departamento y categoría" };
type Matrix = { columns: string[]; rows: { label: string; values: (number | null)[] }[]; rowTotals?: number[]; columnTotals?: number[]; total?: number };

describe("generated pivot matrices and heatmaps", () => {
  it("renders exact payroll cells and reconciles totals without redundant filler", () => {
    const intent = "Mapa de calor del costo de nómina por departamento y categoría este mes";
    const spec = buildBusinessSpec(payroll);
    const matrix = spec.elements.matrix.props as Matrix;
    expect(Object.keys(spec.elements)).toEqual(["matrix", "root"]);
    expect(matrix.total).toBe(executeBusinessPlan(payroll).totals.amount);
    expect(matrix.rows).toHaveLength(4);
    expect(matrix.columns).toHaveLength(5);
    for (const row of executeBusinessPlan(payroll).grouped) {
      expect(matrix.rows.find((item) => item.label === row.department)!.values[matrix.columns.indexOf(String(row.category))]).toBe(row.amount);
    }
    expect(validateBusinessRequest(payroll, intent)).toBeNull();
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(planBusinessQuestion(intent)).toMatchObject({
      source: "payrollCostAllocations",
      period: "thisMonth",
      groupBy: "department",
      seriesBy: "category",
      view: "heatmap",
      measures: [{ field: "amount", label: "Costo de nómina" }],
      title: "Costo de nómina por departamento y categoría",
    });
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...payroll, view: "table" }))).toContain("mapa de calor");
  });

  it("honors pivot presentation rather than treating tabla dinámica as a record list", () => {
    const intent = "Tabla dinámica de compras por proveedor y estado este mes";
    const plan: BusinessPlan = { ...payroll, source: "purchaseOrders", groupBy: "supplier", seriesBy: "status", view: "matrix" };
    expect(validateBusinessRequest(plan, intent)).toBeNull();
    expect(validateBusinessRequest({ ...plan, view: "table" }, intent)).toContain("matriz");
    expect(requestFidelityIssue(intent, buildBusinessSpec(plan))).toBeNull();
    expect(dashboardCatalog.validate(buildBusinessSpec(plan)).success).toBe(true);
  });

  it("preserves chronological attendance dates and department identities", () => {
    const plan: BusinessPlan = { ...payroll, source: "attendance", period: "all", groupBy: "date", seriesBy: "department", timeGrain: "day", measures: [{ field: "count", label: "Marcaciones" }] };
    const spec = buildBusinessSpec(plan);
    const matrix = spec.elements.matrix.props as Matrix;
    expect(matrix.rows.map((row) => row.label)).toEqual(matrix.rows.map((row) => row.label).sort());
    expect(validateBusinessRequest(plan, "Mapa de calor de asistencia diaria por departamento")).toBeNull();
    expect(requestFidelityIssue("Mapa de calor de asistencia diaria por departamento", spec)).toBeNull();
    const transposed = { ...plan, groupBy: "department", seriesBy: "date" };
    expect(validateBusinessRequest(transposed, "Mapa de calor de asistencia diaria por departamento")).toBeNull();
    const transposedMatrix = buildBusinessSpec(transposed).elements.matrix.props as Matrix;
    expect(transposedMatrix.columns).toEqual(matrix.rows.map((row) => row.label));
    expect(requestFidelityIssue("Mapa de calor de asistencia diaria por departamento", buildBusinessSpec(transposed))).toBeNull();
    expect(validateCanvasDesign(buildBusinessSpec(transposed))).toBeNull();
    const identifiers = { ...transposed, measures: [{ field: "id", label: "Marcaciones únicas", aggregation: "distinctCount" as const }] };
    expect(validateCanvasDesign(buildBusinessSpec(identifiers))).toBeNull();
    expect((buildBusinessSpec(identifiers).elements.matrix.props as Matrix).rows.flatMap((row) => row.values).filter((value) => value !== null).every(Number.isFinite)).toBe(true);
  });

  it("distinguishes absent combinations from real zeros and never adds averages", () => {
    const provider = { list: () => [
      { supplier: "A", status: "Pagada", amount: 0 },
      { supplier: "A", status: "Pagada", amount: 100 },
      { supplier: "B", status: "Pendiente", amount: 20 },
      { supplier: "C", status: "Pagada", amount: 0 },
    ] };
    const plan: BusinessPlan = { ...payroll, source: "purchaseOrders", period: "all", groupBy: "supplier", seriesBy: "status", view: "matrix", measures: [{ field: "amount", label: "Compra media", aggregation: "average" }] };
    const matrix = buildBusinessSpec(plan, provider).elements.matrix.props as Matrix;
    expect(matrix.rows.find((row) => row.label === "A")!.values[matrix.columns.indexOf("Pagada")]).toBe(50);
    expect(matrix.rows.find((row) => row.label === "A")!.values[matrix.columns.indexOf("Pendiente")]).toBeNull();
    expect(matrix.rows.find((row) => row.label === "C")!.values[matrix.columns.indexOf("Pagada")]).toBe(0);
    expect(matrix.total).toBeUndefined();
    expect(matrix.rowTotals).toBeUndefined();
    expect(matrix.columnTotals).toBeUndefined();
    expect(dashboardCatalog.validate(buildBusinessSpec(plan, provider)).success).toBe(true);
  });

  it("discloses row limits and rejects missing dimensions or malformed cells", () => {
    const spec = buildBusinessSpec({ ...payroll, limit: 2 });
    expect(spec.elements.matrix.props.description).toContain("2 de 4");
    expect(validateBusinessPlan({ ...payroll, seriesBy: undefined })).toContain("dos dimensiones");
    const props = spec.elements.matrix.props as Matrix;
    props.rows[0].values.pop();
    expect(validateCanvasDesign(spec)).toContain("invalid-matrix:matrix");
  });
});
