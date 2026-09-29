import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { buildBusinessSpec, executeBusinessPlan, planBusinessQuestion, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { validateBusinessRequest, allowedBusinessSources } from "./luna-business-planner";
import { demoErpProvider, demoToday, type ErpReadProvider } from "./demo";
import { businessFields, enrichBusinessRows, relationshipRequestIssue } from "./relationships";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";

const plan: BusinessPlan = { source: "salesLines", relations: ["sales-stock"], period: "thisMonth", groupBy: "product", view: "scatter", measures: [{ field: "quantity", label: "Unidades vendidas" }, { field: "stockAvailable", label: "Existencias actuales", aggregation: "max" }], limit: 30, title: "Ventas del mes frente al stock actual" };
const intent = "Dispersión de unidades vendidas este mes frente al stock actual por producto";
describe("declared read-only relationships", () => {
  it("plans the requested current-month sales and stock table deterministically", () => {
    const question = "Tabla por producto de unidades vendidas este mes y existencias actuales";
    const prepared = planBusinessQuestion(question);
    expect(prepared).toMatchObject({ source: "salesLines", relations: ["sales-stock"], period: "thisMonth", groupBy: "product", view: "table" });
    expect(validateBusinessRequest(prepared!, question)).toBeNull();
    const spec = buildBusinessSpec(prepared!);
    const rows = spec.elements.records.props.data as { product: string; quantity: number; stockAvailable: number }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.product)).size).toBe(rows.length);
    expect(rows.reduce((sum, row) => sum + row.quantity, 0)).toBe(demoErpProvider.list("salesLines").filter((row) => String(row.date).startsWith(demoToday.slice(0, 7))).reduce((sum, row) => sum + Number(row.quantity), 0));
    expect(rows.every((row) => Number.isFinite(row.stockAvailable))).toBe(true);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("routes missing relationships to generation and preserves cardinality and snapshot units", () => {
    expect(planBusinessQuestion(intent)).toBeNull();
    expect(allowedBusinessSources(intent)).toEqual(["salesLines"]);
    expect(validateBusinessRequest(plan, intent)).toBeNull();
    expect(businessFields(plan).measures).toContain("stockAvailable");
    expect(enrichBusinessRows(plan, demoErpProvider)).toHaveLength(demoErpProvider.list("salesLines").length);
    const spec = buildBusinessSpec(plan);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(spec.elements.root.props.subtitle).toContain("ACTUAL");
    for (const row of executeBusinessPlan(plan).grouped) {
      expect(row.stockAvailable).toBe(demoErpProvider.list("stock").find((stock) => stock.product === row.product)!.available);
    }
    expect(relationshipRequestIssue({ ...plan, relations: undefined }, intent)).not.toBeNull();
  });
  it("filters sold products with zero current stock, never the number sold", () => {
    const filtered: BusinessPlan = { ...plan, view: "table", filters: [{ field: "stockAvailable", op: "eq", value: 0 }] };
    const question = "Tabla de productos vendidos este mes sin stock actual";
    expect(validateBusinessRequest(filtered, question)).toBeNull();
    const result = executeBusinessPlan(filtered);
    expect(result.grouped).toHaveLength(2);
    expect(result.grouped.every((row) => row.stockAvailable === 0 && Number(row.quantity) > 0)).toBe(true);
    expect(requestFidelityIssue(question, buildBusinessSpec(filtered))).toBeNull();
    expect(relationshipRequestIssue({ ...filtered, filters: undefined }, question)).not.toBeNull();
  });
  it("joins notes to original paid invoices without summing repeated invoice amounts", () => {
    const notes: BusinessPlan = { source: "creditNotes", relations: ["credit-invoice"], period: "thisMonth", measures: [{ field: "amount", label: "Nota emitida" }, { field: "invoiceAmount", label: "Factura original", aggregation: "max" }], filters: [{ field: "invoiceStatus", op: "eq", value: "Pagada" }], view: "table", limit: 30, title: "Notas de facturas pagadas" };
    const question = "Tabla de notas de crédito de facturas pagadas este mes";
    expect(validateBusinessRequest(notes, question)).toBeNull();
    const spec = buildBusinessSpec(notes);
    expect((spec.elements.records.props.data as unknown[])).toHaveLength(1);
    expect(Object.values(spec.elements).some((element) => element.type === "MetricCard")).toBe(false);
    expect(spec.elements.records.props.columns).toContainEqual({ key: "invoiceAmount", label: "Importe de factura original", format: "dop" });
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });
  it("filters line items by their real parent order status without changing amounts", () => {
    const orders: BusinessPlan = { ...plan, relations: ["sales-order"], view: "table", measures: [{ field: "subtotal", label: "Ventas" }], filters: [{ field: "orderStatus", op: "eq", value: "Entregada" }] };
    expect(validateBusinessRequest(orders, "Tabla de productos de órdenes entregadas este mes")).toBeNull();
    expect(validateBusinessRequest(orders, "Tabla de productos de órdenes con estado este mes")).toContain("filtro");
    const result = executeBusinessPlan(orders);
    expect(result.rows.every((row) => row.orderStatus === "Entregada")).toBe(true);
    const month = demoToday.slice(0, 7);
    const orderIds = new Set(demoErpProvider.list("salesOrders").filter((order) => String(order.date).startsWith(month) && order.status === "Entregada").map((order) => order.id));
    const expected = demoErpProvider.list("salesLines").filter((row) => String(row.date).startsWith(month) && orderIds.has(row.orderId)).reduce((sum, row) => sum + Number(row.subtotal), 0);
    expect(result.totals.subtotal).toBe(expected);
  });
  it("rejects snapshot fanout, unknown relationships and missing numeric matches", () => {
    expect(validateBusinessPlan({ ...plan, measures: [plan.measures[0], { ...plan.measures[1], aggregation: "sum" }] })).toContain("repite");
    expect(validateBusinessPlan({ ...plan, groupBy: "customer" })).toContain("identidad");
    expect(validateBusinessPlan({ ...plan, relations: ["credit-invoice"] })).toContain("autorizada");
    expect(validateBusinessPlan({ ...plan, relations: ["__proto__"] } as unknown as BusinessPlan)).toContain("autorizada");
    const provider: ErpReadProvider = { list: (source) => source === "stock" ? [...demoErpProvider.list(source), demoErpProvider.list(source)[0]] : demoErpProvider.list(source) };
    expect(() => executeBusinessPlan(plan, provider)).toThrow("duplicadas");
    const missing: ErpReadProvider = { list: (source) => source === "stock" ? [] : demoErpProvider.list(source) };
    expect(enrichBusinessRows(plan, missing)).toHaveLength(demoErpProvider.list("salesLines").length);
    expect(() => executeBusinessPlan(plan, missing)).toThrow("no se sustituyó por cero");
  });
  it("does not merge different SKUs merely because they have the same name", () => {
    const provider: ErpReadProvider = { list: (source) => source === "salesLines" ? [
      { id: "L1", productId: "S1", product: "Producto repetido", date: "2026-09-20", quantity: 2 },
      { id: "L2", productId: "S2", product: "Producto repetido", date: "2026-09-20", quantity: 3 },
    ] : source === "stock" ? [{ id: "S1", available: 5 }, { id: "S2", available: 9 }] : [] };
    expect(() => executeBusinessPlan(plan, provider)).toThrow("identidades distintas");
    expect(executeBusinessPlan({ ...plan, groupBy: "productId" }, provider).grouped.map((row) => row.stockAvailable)).toEqual([9, 5]);
  });
});
