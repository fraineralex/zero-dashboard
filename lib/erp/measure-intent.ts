import type { ErpCollection } from "@/lib/erp/demo";
import type { BusinessPlan } from "@/lib/erp/business-question";
import { normalizeErpQuestion } from "@/lib/erp/question-language";

type RequestedMeasure = BusinessPlan["measures"][number];

type MeasureAlias = {
  field: string;
  label: string;
  patterns: RegExp[];
  aggregation?: RequestedMeasure["aggregation"];
};

const monetaryFields = new Set([
  "amount", "appliedAmount", "remainingAmount", "subtotal", "gross", "deductions", "net",
  "employerCost", "employerTaxes", "tssEmployer", "infotepEmployer", "debit", "credit", "unitCost",
  "unitCostAtSale", "costOfSales", "grossProfit",
]);

/** Business-language aliases for independently selectable measures in the ERP catalog. */
const measureAliases: Partial<Record<ErpCollection, MeasureAlias[]>> = {
  payroll: [
    { field: "gross", label: "Nómina bruta", patterns: [/\b(?:salario|sueldo|nomina) bruta?\b/, /\bbrut[oa]\b/, /\bgross\b/] },
    { field: "deductions", label: "Deducciones", patterns: [/\bdeducciones?\b/, /\bdescuentos?\b/, /\bretenciones?\b/, /\bdeductions?\b/] },
    { field: "net", label: "Nómina neta", patterns: [/\b(?:salario|sueldo|nomina) net[oa]\b/, /\bnet[oa]\b/, /\bnet\b/] },
  ],
  payrollRuns: [
    { field: "gross", label: "Nómina bruta", patterns: [/\b(?:salario|sueldo|nomina) bruta?\b/, /\bbrut[oa]\b/, /\bgross\b/] },
    { field: "net", label: "Nómina neta", patterns: [/\b(?:salario|sueldo|nomina) net[oa]\b/, /\bnet[oa]\b/, /\bnet\b/] },
    { field: "tssEmployer", label: "TSS patronal", patterns: [/\btss\b/] },
    { field: "infotepEmployer", label: "INFOTEP patronal", patterns: [/\binfotep\b/] },
    { field: "employerTaxes", label: "Impuestos patronales", patterns: [/\bimpuestos? patronales?\b/, /\baportes? patronales?\b/, /\bcargas? sociales?\b/] },
    { field: "employerCost", label: "Costo empresa", patterns: [/\bcosto (?:total )?(?:de )?(?:empresa|patronal)\b/, /\bcosto total de nomina\b/] },
  ],
  salesLines: [
    { field: "quantity", label: "Unidades vendidas", patterns: [/\b(?:unidades?|cantidades?|volumen)\b/] },
    { field: "subtotal", label: "Ventas", patterns: [/\bventas?\b/, /\bingresos?\b/, /\bfacturacion\b/] },
    { field: "costOfSales", label: "Costo de ventas", patterns: [/\bcostos? de ventas\b/, /\bcostos? de lo vendido\b/, /\bcostos? vendidos\b/] },
    { field: "grossProfit", label: "Utilidad bruta", patterns: [/\butilidad bruta\b/, /\bganancia bruta\b/] },
  ],
  purchaseLines: [
    { field: "quantity", label: "Cantidad comprada", patterns: [/\b(?:unidades?|cantidades?)\b/] },
    { field: "unitPrice", label: "Costo unitario", patterns: [/\b(?:costo|coste|precio) unitario\b/] , aggregation: "average" },
    { field: "subtotal", label: "Subtotal de compra", patterns: [/\b(?:subtotal|importe de (?:la )?linea)\b/] },
  ],
  stock: [
    { field: "available", label: "Existencias disponibles", patterns: [/\b(?:disponible|existencias?|stock disponible|cantidad en stock)\b/] },
    { field: "minimum", label: "Stock mínimo", patterns: [/\b(?:minimo|minima|umbral|punto de reposicion)\b/] },
    { field: "unitCost", label: "Costo unitario", patterns: [/\b(?:costo|coste) unitario\b/] },
  ],
  journalEntries: [
    { field: "debit", label: "Débitos", patterns: [/\bdebitos?\b/, /\bdebe\b/] },
    { field: "credit", label: "Créditos", patterns: [/\bcreditos?\b/, /\bhaber\b/] },
  ],
  creditNotes: [
    { field: "amount", label: "Importe emitido", patterns: [/\b(?:monto|importe|valor) (?:total )?(?:emitido|emitida|emitidos|emitidas)\b/] },
    { field: "appliedAmount", label: "Importe consumido", patterns: [/\b(?:consumid[oa]s?|aplicad[oa]s?|utilizad[oa]s?)\b/] },
    { field: "remainingAmount", label: "Saldo disponible", patterns: [/\b(?:saldo|monto|importe) (?:disponible|restante|remanente)\b/, /\bsin consumir\b/] },
  ],
};

export function requestedMeasuresForSource(intent: string, source: ErpCollection): RequestedMeasure[] {
  const text = normalizeErpQuestion(intent);
  const requested = (measureAliases[source] ?? [])
    .filter((measure) => measure.patterns.some((pattern) => pattern.test(text)))
    .map(({ field, label, aggregation }) => ({ field, label, aggregation: aggregation ?? "sum" }));
  if (source === "salesLines" && /\bimporte facturad[oa]\b/.test(text)) {
    return requested.map((measure) => measure.field === "subtotal" ? { ...measure, label: "Importe facturado" } : measure);
  }
  return requested;
}

/** Restore every explicitly named measure when a planner returns only its preferred headline metric. */
export function resolveExplicitMeasures(plan: BusinessPlan, intent: string): BusinessPlan {
  if (!["table", "bar", "line"].includes(plan.view)) return plan;
  const requested = requestedMeasuresForSource(intent, plan.source);
  if (requested.length < 2) return plan;
  const available = new Set(plan.source === "payroll" ? ["gross", "deductions", "net"] :
    plan.source === "payrollRuns" ? ["gross", "net", "employerTaxes", "employerCost", "tssEmployer", "infotepEmployer"] :
    plan.source === "salesLines" ? ["quantity", "subtotal", "costOfSales", "grossProfit"] :
    plan.source === "purchaseLines" ? ["quantity", "unitPrice", "subtotal"] :
    plan.source === "stock" ? ["available", "minimum", "unitCost"] :
    plan.source === "journalEntries" ? ["debit", "credit"] :
    plan.source === "creditNotes" ? ["amount", "appliedAmount", "remainingAmount"] : []);
  const safeMeasures = requested.filter((measure) => available.has(measure.field)).map((measure) => {
    const existing = plan.measures.find((selected) => selected.field === measure.field);
    return existing ? { ...existing, label: measure.label, aggregation: existing.aggregation ?? measure.aggregation } : measure;
  });
  if (safeMeasures.length < 2) return plan;
  const mixesMoneyAndCounts = safeMeasures.some((measure) => monetaryFields.has(measure.field))
    && safeMeasures.some((measure) => !monetaryFields.has(measure.field));
  const alreadyComplete = safeMeasures.every((measure) => plan.measures.some((selected) => selected.field === measure.field));
  if (alreadyComplete && !(plan.view === "line" && mixesMoneyAndCounts)) return plan;
  const measures = plan.view === "line" && mixesMoneyAndCounts
    ? safeMeasures.map((measure) => ({ ...measure, axis: monetaryFields.has(measure.field) ? "right" as const : "left" as const }))
    : safeMeasures;
  const dimensionLabels: Record<string, string> = {
    department: "departamento", customer: "cliente", supplier: "proveedor", product: "producto",
    employee: "empleado", salesperson: "vendedor", cashier: "cajera", register: "caja",
    date: "día", period: "mes", category: "categoría", account: "cuenta", warehouse: "almacén",
  };
  const grainLabels: Record<NonNullable<BusinessPlan["timeGrain"]>, string> = { day: "día", week: "semana", month: "mes", quarter: "trimestre", year: "año" };
  const dimensions = [plan.groupBy, plan.seriesBy].filter((field): field is string => Boolean(field)).map((field) => plan.timeGrain && ["date", "period"].includes(field) ? grainLabels[plan.timeGrain] : dimensionLabels[field] ?? field);
  const title = `${measures.map((measure) => measure.label).join(" · ")}${dimensions.length ? ` por ${dimensions.join(" y ")}` : ""}`;
  return { ...plan, measures, title };
}

export function explicitMeasureRequestIssue(plan: BusinessPlan, intent: string): string | null {
  if (!["table", "bar", "line"].includes(plan.view)) return null;
  const requested = requestedMeasuresForSource(intent, plan.source);
  const missing = requested.filter((measure) => !plan.measures.some((selected) => selected.field === measure.field));
  return missing.length ? `Faltan medidas solicitadas explícitamente: ${missing.map((measure) => measure.label.toLocaleLowerCase("es")).join(", ")}.` : null;
}
