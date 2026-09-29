import type { BusinessPlan } from "./business-question";
import type { ErpRecord } from "./demo";
import { normalizeErpQuestion } from "./question-language";
import { requestedBusinessOrder } from "./business-order";
import { requestedScatterView } from "./scatter";

export const salesFinancialFields = ["unitCostAtSale", "costOfSales", "grossProfit"];
export const grossMarginDisclosure = "Utilidad bruta de líneas vendidas · costo histórico por línea · excluye gastos operativos e impuestos · datos simulados";

export function isGrossMarginQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return /margen|rentab(?:ilidad|le)|utilidad|ganancia/.test(text) && /productos?|articulos?|ventas?|vendid|brut[oa]/.test(text);
}

export function isGrossMarginPercentage(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  if (!isGrossMarginQuestion(intent)) return false;
  if (/porcent|%|tasa/.test(text)) return true;
  if (/\b(?:utilidad|ganancia|pesos|importe|monto|dinero)\b|rd\$/.test(text)) return false;
  return /margen|rentab(?:ilidad|le)/.test(text);
}

function requestedSalesFinancialMeasures(intent: string): BusinessPlan["measures"] {
  const text = normalizeErpQuestion(intent);
  const requested: BusinessPlan["measures"] = [];
  if (/\bventas?\b|\bingresos?\b|\bfacturacion\b/.test(text)) requested.push({ field: "subtotal", label: "Ventas", aggregation: "sum" });
  if (/\bcostos? de ventas\b|\bcostos? de lo vendido\b|\bcostos? vendidos\b/.test(text)) requested.push({ field: "costOfSales", label: "Costo de ventas", aggregation: "sum" });
  if (/\butilidad bruta\b|\bganancia bruta\b/.test(text)) requested.push({ field: "grossProfit", label: "Utilidad bruta", aggregation: "sum" });
  return requested;
}

function requestedProductCount(intent: string): number | undefined {
  const match = normalizeErpQuestion(intent).match(/\b(?:top|ultim[oa]s?|primer[oa]s?|los|las)?\s*(\d{1,2})\s+(?:productos?|articulos?)\b/);
  return match ? Math.min(30, Math.max(1, Number(match[1]))) : undefined;
}

/** Business definitions are server-owned; the model still composes filters and visual dimensions. */
export function resolveSalesProfitabilityPlan(plan: BusinessPlan, intent: string): BusinessPlan {
  if (!isGrossMarginQuestion(intent) || /\bnet[oa]\b|operativ[oa]|despues de impuestos/.test(normalizeErpQuestion(intent))) return plan;
  const scopedPlan: BusinessPlan = { ...plan, source: "salesLines" };
  const percentage = isGrossMarginPercentage(intent);
  const text = normalizeErpQuestion(intent);
  const quantityAndProfitScatter = requestedScatterView(intent) && !percentage
    && /unidades|cantidad|volumen/.test(text) && /\b(?:utilidad|ganancia|margen|rentabilidad)\b/.test(text);
  if (quantityAndProfitScatter) {
    const quantity = { ...scopedPlan.measures.find((measure) => measure.field === "quantity"), field: "quantity", label: "Unidades vendidas", aggregation: "sum" as const };
    const profit = { field: "grossProfit", label: "Utilidad bruta", aggregation: "sum" as const };
    const explicitX = text.match(/eje x\b([^]*?)(?=eje y\b|$)/)?.[1] ?? "";
    const explicitY = text.match(/eje y\b([^]*?)(?=eje x\b|$)/)?.[1] ?? "";
    const axisField = (axis: string) => /unidades|cantidad|volumen/.test(axis) ? "quantity" : /utilidad|ganancia|margen|rentabilidad/.test(axis) ? "grossProfit" : undefined;
    const xField = axisField(explicitX);
    const yField = axisField(explicitY);
    const measures = xField && yField && xField !== yField
      ? [xField === "quantity" ? quantity : profit, yField === "quantity" ? quantity : profit]
      : [quantity, profit];
    const productDimension = /productos?|articulos?/.test(text) ? "product" : scopedPlan.groupBy ?? "product";
    const order = requestedBusinessOrder(intent, scopedPlan);
    return { ...scopedPlan, measures, derived: undefined, groupBy: productDimension, view: "scatter", limit: requestedProductCount(intent) ?? 30, ...(order ? { orderBy: order } : {}) };
  }
  const explicitlyRequestedMeasures = requestedSalesFinancialMeasures(intent);
  if (!percentage && explicitlyRequestedMeasures.length > 1) {
    return { ...scopedPlan, measures: explicitlyRequestedMeasures, derived: undefined };
  }
  const resolved: BusinessPlan = { ...scopedPlan,
    measures: [{ field: "grossProfit", label: "Utilidad bruta", aggregation: "sum" }, ...(percentage ? [{ field: "subtotal", label: "Ventas", aggregation: "sum" as const }] : [])],
    derived: percentage ? { kind: "ratioPercent", numerator: "grossProfit", denominator: "subtotal", label: "Margen bruto (%)" } : undefined,
  };
  const order = requestedBusinessOrder(intent, resolved);
  const limit = requestedProductCount(intent) ?? 30;
  return { ...resolved, limit, ...(order ? { orderBy: order } : {}) };
}

/** Historical per-line cost, never current inventory cost or a model-invented amount. */
export function calculateSalesFinancials(record: ErpRecord): ErpRecord {
  const { quantity, unitCostAtSale, subtotal } = record;
  if ([quantity, unitCostAtSale, subtotal].some((value) => typeof value !== "number" || !Number.isFinite(value))) throw new Error("Falta cantidad, venta o costo histórico verificable en una línea de venta.");
  if (Number(unitCostAtSale) < 0) throw new Error("El costo unitario histórico no puede ser negativo.");
  const costOfSales = Number(quantity) * Number(unitCostAtSale);
  const grossProfit = Number(subtotal) - costOfSales;
  if (!Number.isFinite(costOfSales) || !Number.isFinite(grossProfit)) throw new Error("El cálculo de utilidad bruta excede el rango verificable.");
  for (const [key, value] of Object.entries({ costOfSales, grossProfit })) {
    if (record[key] !== undefined && (typeof record[key] !== "number" || !Number.isFinite(record[key]) || Math.abs(Number(record[key]) - value) > 0.005)) throw new Error("Los importes de costo y utilidad no reconcilian con la línea de venta.");
  }
  return { ...record, costOfSales, grossProfit };
}

export function grossMarginRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!isGrossMarginQuestion(intent)) return null;
  if (/\bnet[oa]\b|operativ[oa]|despues de impuestos/.test(normalizeErpQuestion(intent))) return "La utilidad neta requiere un cierre de ingresos, costos, gastos e impuestos; el margen bruto no puede sustituirla.";
  if (plan?.source !== "salesLines") return "La utilidad bruta requiere líneas de venta con su costo histórico, no ventas sin costo ni existencias actuales.";
  if (plan.measures.some((measure) => measure.filters?.length || measure.aggregation && measure.aggregation !== "sum")) return "El margen debe conservar una misma base de ventas y costos, agregados antes de calcular el porcentaje.";
  const field = (key: string) => plan.measures.find((measure) => (measure.as ?? measure.field) === key)?.field;
  if (isGrossMarginPercentage(intent)) {
    if (plan.derived?.kind !== "ratioPercent" || field(plan.derived.numerator) !== "grossProfit" || field(plan.derived.denominator) !== "subtotal") return "El porcentaje de margen bruto requiere utilidad bruta ÷ ventas × 100, no costo ÷ ventas ni promedio de porcentajes.";
  } else if (plan.view === "scatter" ? field("grossProfit") !== "grossProfit" : plan.derived ? plan.derived.kind !== "difference" || field(plan.derived.numerator) !== "subtotal" || field(plan.derived.denominator) !== "costOfSales" : !plan.measures.some((measure) => measure.field === "grossProfit")) return "Falta la utilidad bruta solicitada: ventas menos costo de las mismas líneas.";
  return null;
}
