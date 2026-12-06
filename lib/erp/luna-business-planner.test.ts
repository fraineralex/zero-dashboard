import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { demoErpProvider, demoToday, type ErpReadProvider } from "@/lib/erp/demo";
import { validateBusinessRequest } from "@/lib/erp/luna-business-planner";
import type { BusinessPlan } from "@/lib/erp/business-question";

const plan: BusinessPlan = { source: "payrollCostAllocations", period: "thisMonth", groupBy: "department", seriesBy: "category", measures: [{ field: "amount", label: "Costo de nómina" }], view: "bar", limit: 30, title: "Costo de nómina por departamento y categoría" };

describe("generated plans retain all requested grouping dimensions", () => {
  it("validates a novel named payroll category against the connected provider catalog", () => {
    const category = "Bono especial";
    const provider: ErpReadProvider = {
      list: (source) => source === "payrollCostLines"
        ? [...demoErpProvider.list(source), { id: `PAY-${demoToday.slice(0, 7)}-BONUS`, period: demoToday.slice(0, 7), category, amount: 5_000, basis: "Remuneración bruta" }]
        : demoErpProvider.list(source),
    };
    const request = "¿Cuánto pagamos por bono especial de nómina este mes?";
    const generated: BusinessPlan = {
      source: "payrollCostLines", period: "thisMonth", filters: [{ field: "category", op: "eq", value: category }],
      measures: [{ field: "amount", label: category }], view: "summary", limit: 10, title: "Bono especial de nómina",
    };
    expect(validateBusinessRequest(generated, request, provider)).toBeNull();
  });

  it("accepts derived monthly invoices and requires the requested grain rather than a daily chart", () => {
    const monthly: BusinessPlan = { ...plan, source: "customerInvoices", period: "all", groupBy: "date", timeGrain: "month", seriesBy: "customer", view: "line" };
    const intent = "Gráfico de líneas de la facturación mensual por cliente";
    expect(validateBusinessRequest(monthly, intent)).toBeNull();
    expect(validateBusinessRequest({ ...monthly, timeGrain: undefined }, intent)).toContain("granularidad");
    expect(validateBusinessRequest({ ...monthly, timeGrain: "week" }, intent)).toContain("granularidad");
  });

  it("distinguishes a quarterly grouping from an unsupported quarter date filter", () => {
    const quarterly: BusinessPlan = { ...plan, period: "all", groupBy: "period", timeGrain: "quarter", seriesBy: "department", view: "line" };
    const request = "Gráfico de líneas de la distribución del costo de nómina por trimestre y departamento";
    expect(validateBusinessRequest(quarterly, request)).toBeNull();
    expect(validateBusinessRequest({ ...quarterly, timeGrain: undefined }, request)).toContain("granularidad");
  });

  it("accepts weekly purchase series with singular proveedor and plural proveedores", () => {
    const weekly: BusinessPlan = { ...plan, source: "purchaseOrders", period: "all", groupBy: "date", timeGrain: "week", seriesBy: "supplier", view: "line" };
    for (const name of ["proveedor", "proveedores"]) expect(validateBusinessRequest(weekly, `Gráfico de líneas de compras por semana y ${name}`)).toBeNull();
  });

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
    expect(validateBusinessRequest({ ...plan, period: "all", groupBy: "period", seriesBy: "department", view: "line" }, "Evolución mensual de la distribución del costo de nómina por departamento")).toBeNull();
  });

  it("keeps gross payroll separate from allocated employer cost and rejects unrelated filters", () => {
    const request = "Nómina bruta por departamento";
    const gross: BusinessPlan = { source: "payroll", period: "all", groupBy: "department", measures: [{ field: "gross", label: "Nómina bruta" }], view: "bar", limit: 30, title: "Nómina bruta por departamento" };
    expect(validateBusinessRequest(gross, request)).toBeNull();
    expect(validateBusinessRequest({ ...gross, filters: [{ field: "department", value: "Ventas" }] }, request)).toContain("filtro");
  });

  it("reuses the contract for POS and refuses an unrequested second dimension", () => {
    const pos: BusinessPlan = { ...plan, source: "posTickets", groupBy: "cashier", seriesBy: "paymentMethod", view: "table" };
    expect(validateBusinessRequest(pos, "Tabla de cobros por cajera y método de pago este mes")).toBeNull();
    expect(validateBusinessRequest(pos, "Tabla de cobros por cajera este mes")).toContain("segunda dimensión");
  });

  it("accepts arrived-late wording only when both requested identity columns and the tardy filter are preserved", () => {
    const request = "Tabla de empleados que llegaron tarde hoy con nombre y departamento";
    const attendance: BusinessPlan = { source: "attendance", period: "today", filters: [{ field: "status", value: "Tardanza" }], measures: [{ field: "count", label: "Llegadas tarde" }], groupBy: "employee", seriesBy: "department", view: "table", limit: 30, title: "Llegadas tarde por empleado y departamento" };
    expect(validateBusinessRequest(attendance, request)).toBeNull();
    expect(validateBusinessRequest({ ...attendance, filters: [] }, request)).toContain("Falta filtrar las tardanzas");
    expect(validateBusinessRequest({ ...attendance, seriesBy: undefined }, request)).toContain("dimensión");
  });
});
