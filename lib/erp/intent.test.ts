import { describe, expect, it } from "vitest";
import { buildErpSpec, parseErpIntent } from "@/lib/erp/intent";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { demoDateForIndex, demoErpProvider, demoToday } from "@/lib/erp/demo";

const cases = [
  ["Últimas 10 órdenes de compra a proveedores", "purchaseOrders", "supplier"],
  ["dejame ver las ultimas 10 ordenes de compra proveedores", "purchaseOrders", "supplier"],
  ["Muéstrame 5 pedidos de compra", "purchaseOrders", "supplier"],
  ["Últimas 10 órdenes de venta", "salesOrders", "customer"],
  ["Últimas facturas de proveedores", "vendorBills", "supplier"],
  ["Facturas por pagar", "vendorBills", "supplier"],
  ["Últimas facturas de clientes", "customerInvoices", "customer"],
  ["Cuentas por cobrar", "customerInvoices", "customer"],
  ["Últimos 10 asientos contables", "journalEntries", "account"],
  ["Productos con inventario bajo", "stock", "product"],
  ["Muéstrame la nómina de empleados", "payroll", "employee"],
  ["Últimos registros de asistencia", "attendance", "employee"],
] as const;

describe("ERP request fidelity", () => {
  it.each(cases)("serves %s from %s", (intent, collection, entityKey) => {
    const result = buildErpSpec(intent);
    expect(parseErpIntent(intent)?.collection).toBe(collection);
    expect(result).not.toBeNull();
    const table = result!.elements.records;
    const rows = table.props.data as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => Boolean(row[entityKey]))).toBe(true);
    expect(requestFidelityIssue(intent, result!)).toBeNull();
  });

  it("returns exactly ten recent purchase orders with supplier, date and RD$ amounts", () => {
    const result = buildErpSpec("Últimas 10 órdenes de compra a proveedores")!;
    const rows = result.elements.records.props.data as Record<string, unknown>[];
    expect(rows).toHaveLength(10);
    expect(rows[0]).toMatchObject({ id: "PO-2026-0147", date: demoDateForIndex(0), supplier: "Distribuidora Cibao SRL" });
    expect(rows.every((row, index) => index === 0 || String(rows[index - 1].date) >= String(row.date))).toBe(true);
    expect(result.elements.records.props.currency).toBe("DOP");
    expect((result.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toEqual(["id", "date", "supplier", "items", "amount", "status"]);
  });

  it("filters replenishment requests and calculates exact missing units per SKU", () => {
    const intent = "Tabla de productos que necesitan reposición: SKU, producto, almacén, unidades actuales y unidades faltantes para llegar al mínimo";
    const result = buildErpSpec(intent)!;
    const records = result.elements.records.props.data as Record<string, unknown>[];
    const visibleColumns = result.elements.records.props.columns as { key: string; label: string }[];
    expect(result.state?.erp).toMatchObject({ collection: "stock", mode: "low" });
    expect(records).toHaveLength(8);
    expect(records.every((row) => Number(row.available) < Number(row.minimum))).toBe(true);
    expect(records.every((row) => row.missingUnits === Number(row.minimum) - Number(row.available))).toBe(true);
    expect(visibleColumns.map((column) => column.key)).toContain("missingUnits");
    expect(visibleColumns.map((column) => column.key)).toEqual(expect.arrayContaining(["id", "product", "warehouse", "available", "minimum"]));
    expect(requestFidelityIssue(intent, result)).toBeNull();
  });

  it("filters overdue supplier bills to open documents and computes days past due", () => {
    const intent = "Lista cada factura de proveedor que está vencida, con su fecha de vencimiento, monto y días de atraso";
    const query = parseErpIntent(intent);
    expect(query).toMatchObject({ collection: "vendorBills", mode: "overdue", count: 30 });
    const result = buildErpSpec(intent)!;
    const records = result.elements.records.props.data as Record<string, unknown>[];
    const columns = result.elements.records.props.columns as { key: string; label: string }[];
    expect(result.state?.erp).toMatchObject({ collection: "vendorBills", mode: "overdue", count: 4, asOf: demoToday });
    expect(records).toHaveLength(4);
    expect(records.every((row) => row.id && row.supplier && row.status === "Pendiente" && String(row.due) < demoToday && Number(row.amount) > 0)).toBe(true);
    expect(records.every((row) => row.daysPastDue === Math.floor((Date.parse(`${demoToday}T00:00:00Z`) - Date.parse(`${String(row.due)}T00:00:00Z`)) / 86_400_000))).toBe(true);
    expect(records.map((row) => Number(row.daysPastDue))).toEqual(records.map((row) => Number(row.daysPastDue)).toSorted((a, b) => b - a));
    expect(columns).toContainEqual({ key: "daysPastDue", label: "Días de atraso" });
    expect(requestFidelityIssue(intent, result)).toBeNull();
    expect(requestFidelityIssue(intent, buildErpSpec("Últimas 10 facturas de proveedores")!)).toContain("únicamente facturas abiertas");
    expect(demoErpProvider.list("vendorBills").filter((row) => row.status === "Pendiente" && String(row.due) < demoToday)).toHaveLength(4);
  });

  it("never accepts a customer table as an answer to supplier purchases", () => {
    const purchase = buildErpSpec("Últimas 10 órdenes de compra a proveedores")!;
    const sales = buildErpSpec("Últimas 10 órdenes de venta")!;
    expect(requestFidelityIssue("Últimas 10 órdenes de compra a proveedores", sales)).toContain("módulo ERP");
    expect(requestFidelityIssue("Últimas 10 órdenes de compra a proveedores", purchase)).toBeNull();
  });

  it("compares sales and purchases on one chart without inventing another module", () => {
    const result = buildErpSpec("Compara compras y ventas")!;
    expect(result.elements.chart.type).toBe("LineChartCard");
    expect((result.elements.chart.props.series as { key: string }[]).map((item) => item.key)).toEqual(["ventas", "compras"]);
    expect(requestFidelityIssue("Compara compras y ventas", result)).toBeNull();
  });

  it("groups purchase amounts by supplier", () => {
    const result = buildErpSpec("Compras por proveedor")!;
    expect(result.elements.chart.type).toBe("BarChartCard");
    expect((result.elements.chart.props.data as { name: string }[])[0].name).toBe("Cibao");
    expect((result.elements.records.props.data as { supplier: string }[])[0].supplier).toBe("Distribuidora Cibao SRL");
    expect(requestFidelityIssue("Compras por proveedor", result)).toBeNull();
  });

  it("honors an explicit top-three supplier count in both the chart and detail", () => {
    const request = "Top 3 proveedores por importe de compras";
    const result = buildErpSpec(request)!;
    expect(result.elements.root.props.title).toBe("Top 3 proveedores por compras");
    expect(result.elements.chart.props.data).toHaveLength(3);
    expect(result.elements.records.props.data).toHaveLength(3);
    expect(requestFidelityIssue(request, result)).toBeNull();
  });

  it("honors historical counts and month-only requests when the ERP sample contains them", () => {
    const tooMany = "Últimas 20 órdenes de compra a proveedores";
    const pastMonth = "Órdenes de compra a proveedores de agosto";
    const topTwenty = buildErpSpec(tooMany)!;
    expect(topTwenty.elements.records.props.data).toHaveLength(20);
    expect(requestFidelityIssue(tooMany, topTwenty)).toBeNull();
    const august = buildErpSpec(pastMonth)!;
    expect(august.elements.records.props.data).toHaveLength(12);
    expect(august.elements.root.props.subtitle).toContain("2026-08-01 – 2026-08-31");
    expect(requestFidelityIssue(pastMonth, august)).toBeNull();
  });

  it("does not present an incomplete sample as a formal financial statement", () => {
    const sample = buildErpSpec("Últimos 10 asientos contables")!;
    expect(sample.elements.root.props.title).toBe("Últimos 10 asientos contables");
    expect(requestFidelityIssue("Muéstrame el estado de resultados", sample)).toContain("cierre contable completo");
  });
});
