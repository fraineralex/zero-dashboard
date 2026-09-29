import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { calculateSalesFinancials, grossMarginRequestIssue, isGrossMarginPercentage, isGrossMarginQuestion, resolveSalesProfitabilityPlan } from "./sales-financials";
import { scatterRequestIssue } from "./scatter";
import { buildBusinessSpec, executeBusinessPlan, planBusinessQuestion, validateBusinessPlan, type BusinessPlan } from "./business-question";
import { validateBusinessRequest } from "./luna-business-planner";
import { discoverBusinessSources } from "./source-discovery";
import { demoErpProvider, demoToday, type ErpRecord } from "./demo";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";

const rows: ErpRecord[] = [
  { id: "L1", productId: "SKU-A", product: "Producto A", customer: "Cliente A", date: "2026-09-12", quantity: 2, unitCostAtSale: 20, subtotal: 100 },
  { id: "L2", productId: "SKU-A", product: "Producto A", customer: "Cliente B", date: "2026-09-13", quantity: 5, unitCostAtSale: 100, subtotal: 1000 },
  { id: "L3", productId: "SKU-B", product: "Producto B", customer: "Cliente A", date: "2026-08-13", quantity: 1, unitCostAtSale: 50, subtotal: 25 },
];
const provider = { list: () => rows };
const base: BusinessPlan = { source: "salesLines", period: "thisMonth", groupBy: "product", measures: [{ field: "grossProfit", label: "Utilidad bruta" }], view: "bar", limit: 30, title: "Utilidad bruta por producto" };
const percent: BusinessPlan = { ...base, measures: [{ field: "grossProfit", label: "Utilidad bruta" }, { field: "subtotal", label: "Ventas" }], derived: { kind: "ratioPercent", numerator: "grossProfit", denominator: "subtotal", label: "Margen bruto (%)" } };

describe("dynamic sales profitability uses historical row costs and truthful financial scope", () => {
  it("multiplies each sale's own quantity and historical cost before aggregation", () => {
    const result = executeBusinessPlan(base, provider, "2026-09-28");
    expect(result.rows.map((row) => row.costOfSales)).toEqual([40, 500]);
    expect(result.totals.grossProfit).toBe(560);
    expect(result.grouped).toEqual([{ product: "Producto A", grossProfit: 560 }]);
    expect(result.rows[0].grossProfit).toBe(60);
    expect(executeBusinessPlan({ ...base, filters: [{ field: "product", value: "Producto A" }] }, { list: () => [...rows, { product: "No solicitado", date: "2026-09-13", subtotal: 999 }] }, "2026-09-28").totals.grossProfit).toBe(560);
  });
  it("calculates percentage from grouped sums, never averages individual percentages", () => {
    const spec = buildBusinessSpec(percent, provider, "2026-09-28");
    const data = spec.elements.records.props.data as Record<string, number>[];
    expect(data[0].ratioPercent).toBeCloseTo(560 / 1100 * 100);
    expect(data[0].ratioPercent).not.toBe(55);
    expect(data[0].costOfSales).toBe(540);
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toContain("costOfSales");
    expect(spec.elements.records.props.primaryValueKey).toBe("ratioPercent");
    expect(spec.elements.root.props.subtitle).toContain("excluye gastos operativos e impuestos");
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
  });
  it("ranks raw computed percentages before applying the requested limit and keeps unknowns last", () => {
    const plan: BusinessPlan = { ...percent, groupBy: undefined, view: "table", orderBy: { field: "ratioPercent", direction: "desc" }, limit: 1 };
    const spec = buildBusinessSpec(plan, { list: () => [...rows, { ...rows[0], id: "L4", date: "2026-09-14", subtotal: 0 }] }, "2026-09-28");
    expect((spec.elements.records.props.data as Record<string, unknown>[]).map((row) => row.id)).toEqual(["L1"]);
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0].ratioPercent).toBe(60);
  });
  it.each(["table", "bar", "pie", "summary"] as const)("constructs %s with requested result and names", (view) => {
    const spec = buildBusinessSpec({ ...base, view, ...(view === "summary" ? { groupBy: undefined } : {}) }, provider, "2026-09-28");
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(JSON.stringify(spec.elements)).toContain("560");
    if (view === "pie") expect(spec.elements.chart.type).toBe("PieChartCard");
  });
  it("preserves negative profit, zero revenue and absent costs rather than inventing a positive answer", () => {
    expect(calculateSalesFinancials(rows[2]).grossProfit).toBe(-25);
    expect(() => calculateSalesFinancials({ quantity: 1, subtotal: 200 })).toThrow("costo histórico");
    expect(() => calculateSalesFinancials({ ...rows[0], costOfSales: 999 })).toThrow("reconcilian");
    expect(() => calculateSalesFinancials({ ...rows[0], unitCostAtSale: Infinity })).toThrow("verificable");
    expect(() => calculateSalesFinancials({ ...rows[0], unitCostAtSale: -1 })).toThrow("negativo");
    expect(() => buildBusinessSpec({ ...base, period: "all", view: "pie" }, provider)).toThrow("negativa");
    const spec = buildBusinessSpec({ ...percent, groupBy: undefined, view: "summary", period: "all" }, { list: () => [{ ...rows[0], subtotal: 0 }] });
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0].ratioPercent).toBeNull();
  });
  it("keeps product SKU, name, date, quantities, sale, cost and profit in raw detail tables", () => {
    const spec = buildBusinessSpec({ ...base, view: "table", groupBy: undefined }, provider, "2026-09-28");
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toEqual(["id", "productId", "product", "date", "customer", "quantity", "subtotal", "unitCostAtSale", "costOfSales", "grossProfit"]);
    expect(spec.elements.records.props.primaryValueKey).toBe("grossProfit");
    expect(dashboardCatalog.validate(spec).success).toBe(true);
  });
  it("discovers profitability facts and asks the model to compose instead of returning a generic sales view", () => {
    for (const intent of ["Gráfico de barras de utilidad bruta por producto este mes", "Tabla de porcentaje de margen bruto por producto", "Ganancia bruta de ventas por cliente"]) {
      expect(isGrossMarginQuestion(intent)).toBe(true);
      expect(discoverBusinessSources(intent)).toEqual(["salesLines"]);
      expect(planBusinessQuestion(intent)).toBeNull();
    }
    expect(validateBusinessRequest(base, "Gráfico de barras de utilidad bruta por producto este mes")).toBeNull();
    expect(validateBusinessRequest(percent, "Gráfico de barras de porcentaje de margen bruto por producto este mes")).toBeNull();
    expect(validateBusinessRequest({ ...percent, limit: 5, orderBy: { field: "ratioPercent", direction: "desc" } }, "Los 5 productos más rentables este mes en barras")).toBeNull();
    expect(requestFidelityIssue("Gráfico de barras de porcentaje de margen bruto por producto este mes", buildBusinessSpec(percent))).toBeNull();
    expect(requestFidelityIssue("Gráfico de barras de utilidad bruta por producto este mes", buildBusinessSpec({ ...base, measures: [{ field: "subtotal", label: "Ventas" }] }))).toContain("utilidad bruta");
  });
  it("rejects wrong denominators, filtered operands, summed unit costs and pretending gross is net", () => {
    expect(grossMarginRequestIssue({ ...percent, derived: { ...percent.derived!, numerator: "subtotal", denominator: "grossProfit" } }, "Porcentaje de margen bruto por producto")).toContain("÷ ventas");
    expect(grossMarginRequestIssue({ ...base, source: "stock" }, "Utilidad bruta por producto")).toContain("costo histórico");
    expect(grossMarginRequestIssue({ ...base, measures: [{ field: "grossProfit", label: "Utilidad", aggregation: "average" }] }, "Utilidad bruta por producto")).toContain("misma base");
    expect(grossMarginRequestIssue(base, "Utilidad neta de las ventas")).toContain("cierre");
    expect(validateBusinessPlan({ ...base, measures: [{ field: "unitCostAtSale", label: "Costo unitario" }] })).toContain("no es aditivo");
  });
  it("compiles the requested financial definition and ranking without replacing the generated visual plan", () => {
    const intent = "Los 5 productos más rentables este mes en barras";
    const wrong = { ...base, limit: 5, filters: [{ field: "customer", value: "Cliente A" }], orderBy: { field: "grossProfit", direction: "desc" as const } };
    const resolved = resolveSalesProfitabilityPlan(wrong, intent);
    expect(resolved.derived).toEqual(percent.derived);
    expect(resolved.measures.map((measure) => measure.field)).toEqual(["grossProfit", "subtotal"]);
    expect(resolved.orderBy).toEqual({ field: "ratioPercent", direction: "desc" });
    expect(resolved.filters).toEqual(wrong.filters);
    expect(resolved.groupBy).toBe("product");
    expect(resolved.view).toBe("bar");
    expect(resolved.limit).toBe(5);
    expect(resolveSalesProfitabilityPlan(wrong, "Utilidad neta de ventas")).toBe(wrong);
    expect(resolveSalesProfitabilityPlan({ ...wrong, source: "stock" }, intent).source).toBe("salesLines");
    expect(resolveSalesProfitabilityPlan(percent, "Utilidad bruta de ventas en pesos").derived).toBeUndefined();
  });
  it("preserves every explicitly requested sales, cost, and gross-profit measure in a customer table", () => {
    const intent = "Tabla por cliente con ventas, costo de ventas y utilidad bruta de este mes";
    const generated: BusinessPlan = { ...base, groupBy: "customer", view: "table", measures: [{ field: "grossProfit", label: "Utilidad bruta" }] };
    const resolved = resolveSalesProfitabilityPlan(generated, intent);
    expect(resolved.measures.map((measure) => measure.field)).toEqual(["subtotal", "costOfSales", "grossProfit"]);
    expect(resolved.groupBy).toBe("customer");
    expect(resolved.view).toBe("table");
    expect(validateBusinessRequest(resolved, intent)).toBeNull();

    const spec = buildBusinessSpec(resolved, provider, "2026-09-28");
    const table = spec.elements.records;
    expect((table.props.columns as { key: string }[]).map((column) => column.key).slice(1)).toEqual(["customer", "subtotal", "costOfSales", "grossProfit"]);
    expect((table.props.data as Record<string, unknown>[]).map(({ customer, subtotal, costOfSales, grossProfit }) => ({ customer, subtotal, costOfSales, grossProfit }))).toEqual([
      { customer: "Cliente B", subtotal: 1000, costOfSales: 500, grossProfit: 500 },
      { customer: "Cliente A", subtotal: 100, costOfSales: 40, grossProfit: 60 },
    ]);
    expect(requestFidelityIssue(intent, buildBusinessSpec(resolved, demoErpProvider, demoToday))).toBeNull();
  });
  it("keeps quantity and gross profit as separate scatter axes with an auditable product table", () => {
    const intent = "Explora el margen bruto por producto: relaciona las unidades vendidas con la utilidad de cada producto en un diagrama de dispersión interactivo, con una tabla para identificar cada producto";
    const prepared = planBusinessQuestion(intent);
    expect(prepared).toMatchObject({ source: "salesLines", period: "all", groupBy: "product", view: "scatter", measures: [{ field: "quantity" }, { field: "grossProfit" }] });
    expect(validateBusinessRequest(prepared!, intent)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec(prepared!))).toBeNull();

    const generated: BusinessPlan = { ...base, source: "salesOrders", period: "all", groupBy: "date", measures: [{ field: "quantity", label: "Unidades vendidas" }, { field: "subtotal", label: "Utilidad" }], view: "table" };
    const resolved = resolveSalesProfitabilityPlan(generated, intent);
    expect(isGrossMarginPercentage(intent)).toBe(false);
    expect(resolved.source).toBe("salesLines");
    expect(resolved.groupBy).toBe("product");
    expect(resolved.measures.map((measure) => measure.field)).toEqual(["quantity", "grossProfit"]);
    expect(resolved.view).toBe("scatter");
    expect(resolved.derived).toBeUndefined();
    expect(validateBusinessRequest(resolved, intent)).toBeNull();
    expect(scatterRequestIssue(resolved, intent)).toBeNull();

    const spec = buildBusinessSpec(resolved);
    const points = spec.elements.chart.props.data as { name: string; x: number; y: number }[];
    const grouped = executeBusinessPlan(resolved).grouped;
    expect(spec.elements.chart.type).toBe("ScatterChartCard");
    expect(points.every((point) => {
      const source = grouped.find((row) => row.product === point.name);
      return source && point.x === source.quantity && point.y === source.grossProfit;
    })).toBe(true);
    expect(spec.elements.records.props.identityKey).toBe("product");
    expect((spec.elements.records.props.columns as { key: string }[]).map((column) => column.key)).toContain("grossProfit");
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });
  it("shows all product margins by default but preserves an explicitly requested product count", () => {
    const intent = "Muestra el margen bruto por producto de este mes, ordenado de mayor a menor, en una tabla";
    const generated = { ...base, groupBy: "product", view: "table" as const, limit: 10 };
    expect(resolveSalesProfitabilityPlan(generated, intent).limit).toBe(30);
    const allProducts = buildBusinessSpec(resolveSalesProfitabilityPlan(generated, intent), provider).elements.records.props.data as Record<string, unknown>[];
    const productsThisMonth = new Set(rows.filter((row) => String(row.date).startsWith("2026-09")).map((row) => row.product));
    expect(allProducts).toHaveLength(productsThisMonth.size);

    const topFive = resolveSalesProfitabilityPlan(generated, "Top 5 productos por margen bruto este mes");
    expect(topFive.limit).toBe(5);
  });
  it("retains calendar grain and a second dimension for generated profit heatmaps and lines", () => {
    const plan: BusinessPlan = { ...base, period: "all", groupBy: "date", timeGrain: "month", seriesBy: "product", view: "heatmap" };
    const spec = buildBusinessSpec(plan, provider);
    expect(Object.values(spec.elements).find((element) => element.type === "MatrixCard")).toBeDefined();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateBusinessRequest(plan, "Mapa de calor de utilidad bruta por mes y producto")).toBeNull();
    expect(validateBusinessRequest({ ...plan, view: "line" }, "Gráfico de líneas de utilidad bruta por mes y producto")).toBeNull();
  });
  it("reconciles every fictional sales order while keeping cost snapshots separate from stock prices", () => {
    const sales = demoErpProvider.list("salesLines");
    for (const line of sales) expect(calculateSalesFinancials(line)).toEqual(line);
    for (const order of demoErpProvider.list("salesOrders")) expect(sales.filter((line) => line.orderId === order.id).reduce((sum, line) => sum + Number(line.subtotal), 0)).toBe(order.amount);
    expect(sales.some((line) => line.unitCostAtSale !== demoErpProvider.list("stock").find((stock) => stock.id === line.productId)?.unitCost)).toBe(true);
  });
  it("supports cost-only questions without relabeling them as profit or current inventory cost", () => {
    expect(discoverBusinessSources("Costo de ventas por producto")).toEqual(["salesLines"]);
    const spec = buildBusinessSpec({ ...base, measures: [{ field: "unitCostAtSale", label: "Costo unitario promedio", aggregation: "average" }] }, provider, "2026-09-28");
    expect((spec.elements.records.props.data as Record<string, unknown>[])[0].unitCostAtSale).toBe(60);
    expect(spec.elements.root.props.subtitle).not.toContain("Utilidad bruta");
    expect(spec.elements.root.props.subtitle).toContain("no costo actual del inventario");
  });
});
