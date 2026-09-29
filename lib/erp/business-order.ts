import { normalizeErpQuestion } from "./question-language";
import type { BusinessPlan } from "./business-question";

export type BusinessOrder = { field: string; direction: "asc" | "desc" };

/** A request contract, independent of any prepared dashboard or model proposal. */
export function requestedOrderMode(intent: string): "lowest" | "highest" | "earliest" | "latest" | undefined {
  const text = normalizeErpQuestion(intent);
  if (/\b(?:de mayor a menor|descendente|mas a menos|alto a bajo)\b/.test(text)) return "highest";
  if (/\b(?:de menor a mayor|ascendente|menos a mas|bajo a alto)\b/.test(text)) return "lowest";
  if (/\b(?:menor(?:es)?|mas baj[oa]s?|menos (?:factur\w*|vendid\w*|vend\w*|cobrad\w*|costos?|rentables?))\b/.test(text)) return "lowest";
  if (/\b(?:mayor(?:es)?|mas alt[oa]s?|mas (?:factur\w*|vendid\w*|vend\w*|cobrad\w*|dinero|capital|rentables?)|top)\b/.test(text)) return "highest";
  if (/\b(?:primer[oa]s?|mas antigu[oa]s?)\b/.test(text)) return "earliest";
  if (/\b(?:ultim[oa]s?|mas recientes?)\b/.test(text) && !/\bultim[oa]s?\s+(?:\d+\s+)?(?:dias?|meses?|anos?|horas?|minutos?)\b/.test(text)) return "latest";
  return undefined;
}

export function requestedBusinessOrder(intent: string, plan: BusinessPlan): BusinessOrder | undefined {
  const mode = requestedOrderMode(intent);
  if (!mode) return undefined;
  if (mode === "lowest" || mode === "highest") return { field: plan.derived ? plan.derived.kind : plan.measures[0].as ?? plan.measures[0].field, direction: mode === "lowest" ? "asc" : "desc" };
  const field = plan.source === "posTickets" ? "soldAt" : ["payrollRuns", "payrollCostLines", "payrollCostAllocations", "payrollTaxPayments"].includes(plan.source) ? "period" : "date";
  return { field, direction: mode === "earliest" ? "asc" : "desc" };
}

/** Explicit direction phrases request the full ranked result unless they name a count. */
export function requestsFullRanking(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  const direction = /\b(?:de mayor a menor|de menor a mayor|descendente|ascendente)\b/.test(text);
  const explicitCount = /\b(?:top|ultim[oa]s?|primer[oa]s?|los|las)\s+\d{1,2}\b|\b\d{1,2}\s+(?:clientes?|proveedores?|facturas?|productos?|ordenes?|empleados?|registros?|tickets?)\b/.test(text);
  return direction && !explicitCount;
}

export function requestedRankingDimension(intent: string, plan: BusinessPlan): string | undefined {
  if (!["lowest", "highest"].includes(requestedOrderMode(intent) ?? "")) return undefined;
  const text = normalizeErpQuestion(intent);
  if (["customerInvoices", "creditNotes"].includes(plan.source) && /clientes?|usuarios?/.test(text)) return "customer";
  if (["salesOrders", "salesLines"].includes(plan.source) && /vendedor(?:es)?|vendedora(?:s)?|representantes? comerciales?/.test(text)) return "salesperson";
  if (plan.source === "salesLines" && /productos?|articulos?/.test(text)) return "product";
  if (["purchaseOrders", "vendorBills"].includes(plan.source) && /proveedores?|suplidores?/.test(text) && !/ordenes?|facturas?/.test(text)) return "supplier";
  return undefined;
}

export function compareBusinessRows(a: Record<string, unknown>, b: Record<string, unknown>, order: BusinessOrder): number {
  const left = a[order.field], right = b[order.field];
  // Null values are unknown, never the cheapest/earliest record.
  if (left === null || left === undefined) return right === null || right === undefined ? 0 : 1;
  if (right === null || right === undefined) return -1;
  const difference = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), "es");
  return (order.direction === "asc" ? 1 : -1) * difference || String(a.id ?? "").localeCompare(String(b.id ?? ""), "es");
}
