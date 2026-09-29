import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { demoErpProvider } from "./demo";
import { planBusinessQuestion, validateBusinessPlan } from "./business-question";
import { buildErpSpec } from "./intent";
import { validateBusinessRequest } from "./luna-business-planner";
import { requestedRelationships } from "./relationships";
import { discoverBusinessSources, requestedBusinessDimensions } from "./source-discovery";

const request = "Muestrame las últimas 10 líneas de compra con nombre del producto, proveedor, cantidad y costo unitario";

describe("purchase line-item query fidelity", () => {
  it("provides complete line identity and reconciles line amounts to every purchase order", () => {
    const orders = demoErpProvider.list("purchaseOrders");
    const lines = demoErpProvider.list("purchaseLines");
    expect(lines.length).toBe(orders.reduce((sum, order) => sum + Number(order.items), 0));
    for (const order of orders) {
      const related = lines.filter((line) => line.purchaseOrderId === order.id);
      expect(related).toHaveLength(Number(order.items));
      expect(related.every((line) => line.supplier === order.supplier && line.date === order.date)).toBe(true);
      expect(Math.round(related.reduce((sum, line) => sum + Number(line.subtotal), 0) * 100)).toBe(Number(order.amount) * 100);
      expect(related.every((line) => Math.round(Number(line.quantity) * Number(line.unitPrice) * 100) === Math.round(Number(line.subtotal) * 100))).toBe(true);
    }
    expect(lines.every((line) => line.product && line.productId && Number(line.quantity) > 0 && Number(line.unitPrice) > 0)).toBe(true);
  });

  it("plans the exact request as ten raw, newest-first purchase lines with requested fields", () => {
    const plan = planBusinessQuestion(request);
    expect(discoverBusinessSources(request)).toEqual(["purchaseLines"]);
    expect(requestedBusinessDimensions(request)).toEqual(["product", "supplier"]);
    expect(plan).toMatchObject({ source: "purchaseLines", period: "all", view: "table", limit: 10 });
    expect(plan?.groupBy).toBeUndefined();
    expect(plan?.seriesBy).toBeUndefined();
    expect(plan?.measures).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: "quantity" }),
      expect.objectContaining({ field: "unitPrice", aggregation: "average" }),
    ]));
    expect(plan?.orderBy).toEqual({ field: "date", direction: "desc" });
    expect(validateBusinessPlan(plan!)).toBeNull();
    expect(validateBusinessRequest(plan!, request)).toBeNull();

    const spec = buildErpSpec(request)!;
    const rows = spec.elements.records.props.data as Record<string, unknown>[];
    const columns = spec.elements.records.props.columns as { key: string; label: string; format?: string }[];
    expect(rows).toHaveLength(10);
    expect(rows.every((row) => row.product && row.supplier && row.quantity && row.unitPrice)).toBe(true);
    expect(rows.map((row) => String(row.date))).toEqual(rows.map((row) => String(row.date)).toSorted((a, b) => b.localeCompare(a)));
    expect(columns.map((column) => column.key)).toEqual(expect.arrayContaining(["product", "supplier", "quantity", "unitPrice"]));
    expect(columns.find((column) => column.key === "unitPrice")?.label).toBe("Costo unitario");
    expect(columns.find((column) => column.key === "unitPrice")?.format).toBe("dopPrecise");
    expect(Object.values(spec.elements).some((element) => element.type === "MetricCard")).toBe(false);
    expect(requestFidelityIssue(request, spec)).toBeNull();
  });

  it("relates requested purchase-line state to the unique parent order", () => {
    const intent = "Últimas líneas de compra con producto y estado de la orden";
    expect(requestedRelationships(intent)).toEqual(["purchase-order"]);
    expect(discoverBusinessSources(intent)).toContain("purchaseLines");
  });
});
