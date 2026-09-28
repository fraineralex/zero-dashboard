import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { validateBusinessRequest } from "@/lib/erp/luna-business-planner";
import type { BusinessPlan } from "@/lib/erp/business-question";

const plan: BusinessPlan = { source: "payrollCostAllocations", period: "thisMonth", groupBy: "department", seriesBy: "category", measures: [{ field: "amount", label: "Costo de nómina" }], view: "bar", limit: 30, title: "Costo de nómina por departamento y categoría" };

describe("generated plans retain all requested grouping dimensions", () => {
  it("accepts both dimensions and rejects the same request with one silently dropped", () => {
    const request = "Gráfico de barras del costo de nómina por departamento y categoría este mes";
    expect(validateBusinessRequest(plan, request)).toBeNull();
    expect(validateBusinessRequest({ ...plan, seriesBy: undefined }, request)).toContain("dimensión");
  });

  it("accepts faceted pies without replacing them with a different chart type", () => {
    const request = "Tarta del costo de nómina por departamento y categoría este mes";
    expect(validateBusinessRequest({ ...plan, view: "pie" }, request)).toBeNull();
    expect(validateBusinessRequest(plan, request)).toContain("tarta");
  });

  it("preserves a chronological axis with one departmental series per line", () => {
    expect(validateBusinessRequest({ ...plan, period: "all", groupBy: "period", seriesBy: "department", view: "line" }, "Evolución mensual del costo de nómina por departamento")).toBeNull();
  });

  it("allows the semantic gross-payroll filter, but does not invent an unrelated department filter", () => {
    const request = "Nómina bruta por departamento este mes";
    const gross = { ...plan, seriesBy: undefined, filters: [{ field: "basis", value: "Remuneración bruta" }] };
    expect(validateBusinessRequest(gross, request)).toBeNull();
    expect(validateBusinessRequest({ ...gross, filters: [...gross.filters, { field: "department", value: "Ventas" }] }, request)).toContain("filtro");
  });

  it("reuses the contract for POS and refuses an unrequested second dimension", () => {
    const pos: BusinessPlan = { ...plan, source: "posTickets", groupBy: "cashier", seriesBy: "paymentMethod", view: "table" };
    expect(validateBusinessRequest(pos, "Tabla de cobros por cajera y método de pago este mes")).toBeNull();
    expect(validateBusinessRequest(pos, "Tabla de cobros por cajera este mes")).toContain("segunda dimensión");
  });
});
