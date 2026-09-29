import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, planBusinessQuestion, type BusinessPlan } from "./business-question";
import { demoErpProvider, demoToday } from "./demo";
import { resolveExplicitMeasures, requestedMeasuresForSource } from "./measure-intent";
import { validateBusinessRequest } from "./luna-business-planner";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";

describe("explicit multi-measure intent", () => {
  it("shows available and minimum stock by product and warehouse in the user's requested order", () => {
    const intent = "Tabla de inventario por producto y almacén con disponible y stock mínimo";
    const plan = planBusinessQuestion(intent);
    expect(plan).toMatchObject({ source: "stock", period: "all", groupBy: "product", seriesBy: "warehouse", view: "table" });
    expect(plan?.measures).toEqual([
      { field: "available", label: "Existencias disponibles", aggregation: "sum" },
      { field: "minimum", label: "Stock mínimo", aggregation: "sum" },
    ]);
    const table = Object.values(buildBusinessSpec(plan!).elements).find((element) => element.type === "DataTable");
    const columns = table?.props.columns as { key: string; label: string }[];
    const rows = table?.props.data as Record<string, unknown>[];
    expect(columns).toEqual(expect.arrayContaining([
      { key: "product", label: "Producto" },
      { key: "warehouse", label: "Almacén" },
      { key: "available", label: "Existencias disponibles", format: "number" },
      { key: "minimum", label: "Stock mínimo", format: "number" },
    ]));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.product && row.warehouse && Number.isFinite(Number(row.available)) && Number.isFinite(Number(row.minimum)))).toBe(true);
    expect(table?.props.totals).toBeUndefined();
  });

  it("preserves and validates every requested payroll amount grouped by department", () => {
    const intent = "Tabla de nómina por departamento con salario bruto, deducciones y salario neto";
    const incomplete: BusinessPlan = {
      source: "payroll", period: "all", groupBy: "department", view: "table", limit: 20,
      title: "Nómina neta por departamento",
      measures: [{ field: "net", label: "Nómina neta" }],
    };

    expect(requestedMeasuresForSource(intent, "payroll").map((measure) => measure.field)).toEqual(["gross", "deductions", "net"]);
    expect(validateBusinessRequest(incomplete, intent)).toContain("Faltan medidas solicitadas explícitamente");
    expect(planBusinessQuestion(intent)?.measures.map((measure) => measure.field)).toEqual(["gross", "deductions", "net"]);

    const resolved = resolveExplicitMeasures(incomplete, intent);
    expect(resolved.measures.map((measure) => measure.field)).toEqual(["gross", "deductions", "net"]);
    expect(resolved.title).toBe("Nómina bruta · Deducciones · Nómina neta por departamento");
    expect(validateBusinessRequest(resolved, intent)).toBeNull();

    const spec = buildBusinessSpec(resolved, demoErpProvider, demoToday);
    const table = Object.values(spec.elements).find((element) => element.type === "DataTable");
    const columns = table?.props.columns as { key: string }[];
    const rows = table?.props.data as Record<string, unknown>[];
    expect(columns.map((column) => column.key).slice(1)).toEqual(["department", "gross", "deductions", "net"]);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(Number(row.gross) - Number(row.deductions)).toBe(Number(row.net));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("keeps difference formulas separate while retaining their explicitly named operands", () => {
    const intent = "Tabla por departamento con nómina bruta menos nómina neta";
    const plan: BusinessPlan = {
      source: "payroll", period: "all", groupBy: "department", view: "table", limit: 30,
      title: "Diferencia de nómina por departamento",
      measures: [{ field: "gross", label: "Nómina bruta" }, { field: "net", label: "Nómina neta" }],
      derived: { kind: "difference", numerator: "gross", denominator: "net", label: "Diferencia" },
    };
    expect(resolveExplicitMeasures(plan, intent).derived).toEqual(plan.derived);
    expect(validateBusinessRequest(plan, intent)).toBeNull();
  });
});
