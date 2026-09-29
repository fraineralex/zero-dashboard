import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { compareBusinessRows, requestedBusinessOrder, requestedOrderMode, requestsFullRanking } from "./business-order";
import { buildBusinessSpec, executeBusinessPlan, planBusinessQuestion, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { validateBusinessRequest } from "./luna-business-planner";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { demoErpProvider } from "./demo";

const invoices: BusinessPlan = { source: "customerInvoices", period: "thisMonth", groupBy: "customer", measures: [{ field: "amount", label: "Facturado" }], view: "table", orderBy: { field: "amount", direction: "asc" }, limit: 3, title: "Clientes con menor facturación" };

describe("explicit ordering is part of the query, before top-N selection", () => {
  it("selects the smallest aggregated customer totals, not the smallest invoices", () => {
    const intent = "Tabla de los 3 clientes que menos facturaron este mes";
    expect(validateBusinessRequest(invoices, intent)).toBeNull();
    const all = executeBusinessPlan(invoices).grouped;
    expect(all.map((row) => row.amount)).toEqual(all.map((row) => row.amount).toSorted((a, b) => Number(a) - Number(b)));
    const spec = buildBusinessSpec(invoices);
    expect(spec.elements.records.props.data).toEqual(all.slice(0, 3).map((row, index) => ({ ...row, id: row.customer, rank: index + 1 })));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(validateBusinessRequest({ ...invoices, orderBy: undefined }, intent)).toContain("orden");
    expect(validateBusinessRequest({ ...invoices, groupBy: undefined }, intent)).toContain("entidad");
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...invoices, orderBy: { field: "amount", direction: "desc" } }))).toContain("orden");
  });
  it("sorts individual payroll employees before limiting", () => {
    const plan: BusinessPlan = { ...invoices, source: "payroll", period: "all", groupBy: undefined, measures: [{ field: "gross", label: "Sueldo bruto" }], orderBy: { field: "gross", direction: "asc" } };
    const intent = "Tabla de los 3 empleados con menor sueldo bruto";
    expect(validateBusinessRequest(plan, intent)).toBeNull();
    const data = buildBusinessSpec(plan).elements.records.props.data;
    expect(data).toEqual([...demoErpProvider.list("payroll")].sort((a, b) => Number(a.gross) - Number(b.gross)).slice(0, 3));
    expect((data as { employee: string }[]).every((row) => row.employee)).toBe(true);
    expect(requestFidelityIssue(intent, buildBusinessSpec(plan))).toBeNull();
  });
  it.each(["asc", "desc"] as const)("preserves %s chronological purchase selection", (direction) => {
    const intent = `${direction === "asc" ? "Primeras" : "Últimas"} 5 órdenes de compra a proveedores en una tabla`;
    const plan: BusinessPlan = { ...invoices, source: "purchaseOrders", groupBy: undefined, period: "all", limit: 5, orderBy: { field: "date", direction } };
    expect(validateBusinessRequest(plan, intent)).toBeNull();
    const data = buildBusinessSpec(plan).elements.records.props.data;
    expect(data).toEqual([...demoErpProvider.list("purchaseOrders")].sort((a, b) => compareBusinessRows(a, b, plan.orderBy!)).slice(0, 5));
  });
  it("ranks products by quantity rather than an unrequested monetary measure", () => {
    const intent = "Los 3 productos menos vendidos este mes en barras";
    const plan: BusinessPlan = { ...invoices, source: "salesLines", groupBy: "product", measures: [{ field: "quantity", label: "Unidades vendidas" }], view: "bar", orderBy: { field: "quantity", direction: "asc" } };
    expect(validateBusinessRequest(plan, intent)).toBeNull();
    const spec = buildBusinessSpec(plan);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(spec.elements.chart.props.data).toHaveLength(3);
    expect(validateBusinessRequest({ ...plan, measures: [{ field: "subtotal", label: "Ventas" }], orderBy: { field: "subtotal", direction: "asc" } }, intent)).toContain("unidades");
  });
  it("does not confuse last-hour/last-month windows with row recency", () => {
    for (const text of ["ventas de la última hora", "compras últimos 3 meses", "facturas últimos 7 días"]) expect(requestedOrderMode(text)).toBeUndefined();
    expect(requestedBusinessOrder("Últimos 5 tickets POS", { ...invoices, source: "posTickets", groupBy: undefined })).toEqual({ field: "soldAt", direction: "desc" });
  });
  it.each([
    ["ordenado de mayor a menor", "highest", "desc"],
    ["en orden descendente", "highest", "desc"],
    ["ordenado de menor a mayor", "lowest", "asc"],
    ["en orden ascendente", "lowest", "asc"],
  ] as const)("interprets explicit direction '%s' without matching its endpoint words first", (phrase, mode, direction) => {
    expect(requestedOrderMode(`Margen bruto por producto ${phrase}`)).toBe(mode);
    expect(requestedBusinessOrder(`Margen bruto por producto ${phrase}`, invoices)).toEqual({ field: "amount", direction });
  });
  it("keeps a complete descending ranking when the user did not request a top-N", () => {
    const intent = "¿Cuánto de las notas de crédito emitidas a cada cliente sigue sin consumirse, ordenado de mayor a menor?";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "creditNotes", groupBy: "customer", limit: 30, orderBy: { field: "remainingAmount", direction: "desc" } });
    expect(plan.measures[0].field).toBe("remainingAmount");
    expect(requestsFullRanking(intent)).toBe(true);
    expect(requestsFullRanking("Muéstrame los 10 clientes con más facturación, de mayor a menor")).toBe(false);
    expect(validateBusinessRequest({ ...plan, limit: 1 }, intent)).toContain("lista completa");
    const spec = buildBusinessSpec(plan);
    const rows = spec.elements.records.props.data as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.map((row) => Number(row.remainingAmount))).toEqual(rows.map((row) => Number(row.remainingAmount)).toSorted((a, b) => b - a));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });
  it("rejects unavailable and pre-aggregation ordering fields", () => {
    expect(validateBusinessPlan({ ...invoices, orderBy: { field: "date", direction: "asc" } })).toContain("campo disponible");
    expect(validateBusinessPlan({ ...invoices, orderBy: { field: "__proto__", direction: "asc" } })).toContain("campo disponible");
  });
  it("keeps unknown values last in either direction with deterministic ties", () => {
    for (const direction of ["asc", "desc"] as const) {
      expect(compareBusinessRows({ value: null }, { value: 3 }, { field: "value", direction })).toBe(1);
      expect(compareBusinessRows({ id: "a", value: 3 }, { id: "b", value: 3 }, { field: "value", direction })).toBeLessThan(0);
    }
  });
});
