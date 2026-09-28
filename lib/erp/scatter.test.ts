import { describe, expect, it } from "vitest";
import { buildBusinessSpec, executeBusinessPlan, planBusinessQuestion, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { requestedScatterView, resolveScatterPlan, scatterRequestIssue } from "./scatter";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";

const plan: BusinessPlan = { source: "salesLines", period: "thisMonth", groupBy: "product", measures: [{ field: "quantity", label: "Unidades vendidas" }, { field: "subtotal", label: "Ingresos" }], view: "scatter", limit: 30, title: "Unidades frente a ingresos por producto" };
const intent = "Gráfico de dispersión de unidades vendidas frente a ingresos por producto este mes";
describe("identified scatter views", () => {
  it("compiles selection limits and validates explicit axis order independently", () => {
    const swapped = "Dispersión por producto este mes: eje X ingresos, eje Y unidades vendidas";
    expect(scatterRequestIssue(plan, swapped)).toContain("eje X");
    expect(scatterRequestIssue({ ...plan, measures: [...plan.measures].reverse() }, swapped)).toBeNull();
    expect(resolveScatterPlan({ ...plan, limit: 10 }, intent).limit).toBe(30);
    expect(scatterRequestIssue({ ...plan, limit: 10 }, intent)).toContain("límite");
    expect(resolveScatterPlan(plan, "Dispersión de los 5 productos con más unidades frente a ingresos").limit).toBe(5);
  });
  it("routes explicit scatter away from prepared bars and preserves actual units", () => {
    expect(requestedScatterView(intent)).toBe(true);
    expect(planBusinessQuestion(intent)).toBeNull();
    expect(validateBusinessPlan(plan)).toBeNull();
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("ScatterChartCard");
    expect(spec.elements.chart.props.xFormat).toBe("number");
    expect(spec.elements.chart.props.yFormat).toBe("dop");
    const points = spec.elements.chart.props.data as { id: string; name: string; x: number; y: number }[];
    const grouped = executeBusinessPlan(plan).grouped;
    for (const point of points) {
      const source = grouped.find((row) => row.product === point.name)!;
      expect(point.x).toBe(source.quantity);
      expect(point.y).toBe(source.subtotal);
    }
    expect(spec.elements.records.props.identityKey).toBe("product");
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...plan, measures: [plan.measures[1]], view: "bar" }))).toContain("dispersión");
  });
  it("rejects missing quantity and duplicated axes rather than trusting titles", () => {
    expect(scatterRequestIssue({ ...plan, measures: [{ field: "subtotal", as: "units", label: "Unidades" }, { field: "subtotal", as: "revenue", label: "Ingresos" }] }, intent)).toContain("quantity");
    expect(validateBusinessPlan({ ...plan, measures: [plan.measures[0], plan.measures[0]] })).not.toBeNull();
    expect(validateBusinessPlan({ ...plan, measures: [plan.measures[0]] })).not.toBeNull();
  });
  it("reuses the same view for employee pay and inventory without adding prices", () => {
    for (const example of [
      { ...plan, source: "payroll", period: "all", groupBy: "employee", measures: [{ field: "gross", label: "Bruto" }, { field: "deductions", label: "Descuentos" }] },
      { ...plan, source: "stock", period: "all", groupBy: "product", measures: [{ field: "available", label: "Disponible" }, { field: "unitCost", label: "Costo unitario", aggregation: "average" }] },
    ] as BusinessPlan[]) {
      expect(validateBusinessPlan(example)).toBeNull();
      const spec = buildBusinessSpec(example);
      expect(dashboardCatalog.validate(spec).success).toBe(true);
      expect(validateCanvasDesign(spec)).toBeNull();
      expect(spec.elements.chart.type).toBe("ScatterChartCard");
    }
    expect(validateBusinessPlan({ ...plan, source: "stock", period: "all", measures: [{ field: "available", label: "Disponible" }, { field: "unitCost", label: "Costo unitario" }] })).not.toBeNull();
  });
  it("rejects malformed points, nonfinite values and duplicate identities", () => {
    const spec = buildBusinessSpec(plan);
    spec.elements.chart.props.data = [{ id: "A", name: "A", rank: 1, x: NaN, y: 1 }];
    expect(validateCanvasDesign(spec)).toContain("invalid-scatter");
    spec.elements.chart.props.data = [{ id: "A", name: "A", rank: 1, x: 0, y: -10 }, { id: "A", name: "B", rank: 2, x: 1, y: 3 }];
    expect(validateCanvasDesign(spec)).toContain("invalid-scatter");
  });
});
