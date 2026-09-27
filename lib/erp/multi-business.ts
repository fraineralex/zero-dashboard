import { demoErpProvider, demoToday, type ErpCollection, type ErpReadProvider } from "@/lib/erp/demo";
import { executeBusinessPlan, validateBusinessPlan, type BusinessPlan } from "@/lib/erp/business-question";
import { requestedComparisonSources } from "@/lib/erp/comparison";
import { isCrossModuleComparison } from "@/lib/erp/query";
import { normalizeErpQuestion } from "@/lib/erp/question-language";
import type { DashboardElement, DashboardSpec } from "@/types/analytics";

export type MultiBusinessMetric = {
  source: ErpCollection;
  field: string;
  label: string;
  filters: { field: string; value: string }[];
};

export type MultiBusinessPlan = {
  month: string;
  metrics: MultiBusinessMetric[];
  derived?: { kind: "ratioPercent"; numerator: number; denominator: number };
  title: string;
};

type BusinessFamily = "payroll" | "expenses" | "sales" | "purchases" | "billing" | "pos";

function familyInPhrase(phrase: string): BusinessFamily | null {
  if (/punto de venta|\bpos\b|tickets?/.test(phrase)) return "pos";
  if (/nomina|planilla|salarios?|sueldos?|comisiones?|horas? extras?/.test(phrase)) return "payroll";
  if (/gastos?|egresos?/.test(phrase)) return "expenses";
  if (/facturaci[oó]n|facturas? de clientes?/.test(phrase)) return "billing";
  if (/compras?|adquisiciones?/.test(phrase)) return "purchases";
  if (/ventas?|ordenes? de venta/.test(phrase)) return "sales";
  return null;
}

function metricFamily(metric: MultiBusinessMetric): BusinessFamily | null {
  if (["payrollRuns", "payrollCostLines", "payrollTaxPayments"].includes(metric.source)) return "payroll";
  if (metric.source === "expenseEntries") return "expenses";
  if (["salesOrders", "salesLines"].includes(metric.source)) return "sales";
  if (metric.source === "purchaseOrders") return "purchases";
  if (metric.source === "customerInvoices") return "billing";
  if (metric.source === "posTickets") return "pos";
  return null;
}

/** Ratio wording names two different business bases; the order is part of the question. */
export function requestedBusinessRatio(intent: string): { numerator: BusinessFamily; denominator: BusinessFamily } | null {
  const text = normalizeErpQuestion(intent);
  const reversed = text.match(/\bporcentaje de (.+?) represent(?:a|an) (.+)/);
  const direct = text.match(/\b(.+?) como porcentaje (?:de|del) (.+)/);
  const numerator = reversed ? familyInPhrase(reversed[2]) : direct ? familyInPhrase(direct[1]) : null;
  const denominator = reversed ? familyInPhrase(reversed[1]) : direct ? familyInPhrase(direct[2]) : null;
  return numerator && denominator && numerator !== denominator ? { numerator, denominator } : null;
}

/** Only additive DOP measures with a meaningful monthly date or period. */
export const comparableMoneyFields: Partial<Record<ErpCollection, readonly string[]>> = {
  purchaseOrders: ["amount"], salesOrders: ["amount"], salesLines: ["subtotal"],
  vendorBills: ["amount"], customerInvoices: ["amount"], creditNotes: ["amount", "appliedAmount", "remainingAmount"],
  posTickets: ["amount"], expenseEntries: ["amount"], payrollRuns: ["gross", "net", "employerTaxes", "employerCost", "tssEmployer", "infotepEmployer"],
  payrollCostLines: ["amount"], payrollTaxPayments: ["amount"],
};

const basis: Partial<Record<ErpCollection, string>> = {
  purchaseOrders: "Órdenes de compra; no pagos", salesOrders: "Órdenes de venta; no cobros",
  salesLines: "Subtotal de líneas de venta", vendorBills: "Facturas de proveedor",
  customerInvoices: "Facturas emitidas a clientes", creditNotes: "Notas de crédito emitidas o aplicadas",
  posTickets: "Tickets POS cobrados", expenseEntries: "Gastos operativos registrados",
  payrollRuns: "Nómina mensual cerrada", payrollCostLines: "Componentes del costo empresa de nómina",
  payrollTaxPayments: "Aportes patronales pagados",
};
const moduleLabels: Partial<Record<ErpCollection, string>> = {
  purchaseOrders: "Compras", salesOrders: "Ventas", salesLines: "Ventas", vendorBills: "Cuentas por pagar",
  customerInvoices: "Facturación", creditNotes: "Notas de crédito", posTickets: "Punto de venta",
  expenseEntries: "Gastos", payrollRuns: "Nómina", payrollCostLines: "Nómina", payrollTaxPayments: "Nómina",
};

function canonicalLabel(metric: MultiBusinessMetric): string {
  const category = metric.filters.find((filter) => filter.field === "category")?.value;
  if (metric.source === "payrollCostLines") return category ? `${category} de nómina` : "Componentes de nómina";
  if (metric.source === "expenseEntries") return category ? `Gastos de ${category.toLowerCase()}` : "Gastos generales";
  if (metric.source === "payrollRuns") return ({ employerCost: "Costo de nómina", gross: "Nómina bruta", net: "Nómina neta", employerTaxes: "Aportes patronales", tssEmployer: "TSS patronal", infotepEmployer: "INFOTEP patronal" } as Record<string, string>)[metric.field] ?? metric.label;
  if (metric.source === "customerInvoices") return metric.filters.some((filter) => filter.field === "status" && filter.value === "Por cobrar") ? "Facturas por cobrar" : "Facturación emitida";
  if (metric.source === "vendorBills") return metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente") ? "Cuentas por pagar" : "Facturas de proveedor";
  if (metric.source === "purchaseOrders") return "Órdenes de compra";
  if (metric.source === "salesOrders") return "Órdenes de venta";
  if (metric.source === "salesLines") return "Ventas por líneas";
  if (metric.source === "posTickets") return "Ventas POS cobradas";
  if (metric.source === "payrollTaxPayments") return "Aportes patronales pagados";
  if (metric.source === "creditNotes") return metric.field === "appliedAmount" ? "Notas de crédito aplicadas" : metric.field === "remainingAmount" ? "Saldo de notas de crédito" : "Notas de crédito emitidas";
  return metric.label;
}

const patterns = [
  /nomina|planilla|salarios?|sueldos?|comisiones?|horas? extras?/,
  /gastos? generales|gastos? operativos|gastos? de operacion|logistica|marketing|alquiler/,
  /facturaci[oó]n|facturas? de clientes?/,
  /compras?|proveedores?|suplidores?/,
  /ventas?|ordenes? de venta/,
  /punto de venta|\bpos\b|tickets?/,
  /cuentas? por cobrar|\bcxc\b/,
  /cuentas? por pagar|\bcxp\b/,
];

export function isMultiBusinessQuestion(intent: string): boolean {
  if (requestedBusinessRatio(intent)) return true;
  if (requestedComparisonSources(intent).length || isCrossModuleComparison(intent)) return false;
  const text = normalizeErpQuestion(intent);
  if (/compras?/.test(text) && /ventas?/.test(text) && !/nomina|planilla|gastos?|facturaci[oó]n|punto de venta|\bpos\b/.test(text)) return false;
  if (!/\b(?:vs|versus|contra|compara|comparacion)\b|frente a/.test(text)) return false;
  return patterns.filter((pattern) => pattern.test(text)).length >= 2;
}

export function requestedComparisonMonth(intent: string, today = demoToday): string | null {
  const text = normalizeErpQuestion(intent);
  const iso = text.match(/\b(20\d{2}-(?:0[1-9]|1[0-2]))\b/);
  if (iso) return iso[1];
  const names: Record<string, string> = { enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06", julio: "07", agosto: "08", septiembre: "09", octubre: "10", noviembre: "11", diciembre: "12" };
  const named = text.match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?(20\d{2})\b/);
  if (named) return `${named[2]}-${names[named[1]]}`;
  if (/mes anterior|mes pasado/.test(text)) return new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
  if (/\b(?:hoy|ayer|ultima hora|ultimos? \d+ dias|esta semana|ano|trimestre)\b/.test(text)) return null;
  return today.slice(0, 7);
}

export function validateMultiBusinessPlan(plan: MultiBusinessPlan, intent: string, provider: ErpReadProvider = demoErpProvider): string | null {
  if (!isMultiBusinessQuestion(intent)) return "La pregunta no requiere una comparación entre módulos.";
  if (!plan || !/^\d{4}-(0[1-9]|1[0-2])$/.test(plan.month) || !Array.isArray(plan.metrics) || plan.metrics.length < 2 || plan.metrics.length > 5 || typeof plan.title !== "string" || plan.title.length < 3 || plan.title.length > 80) return "La comparación debe contener entre dos y cinco medidas mensuales.";
  const text = normalizeErpQuestion(intent);
  if (requestedComparisonMonth(intent) !== plan.month) return "El mes no coincide con la solicitud o el intervalo no es mensual.";
  if (/tarta|torta|pastel|\bpie\b|donut|lineas?|tendencia|evolucion/.test(text)) return "Estas medidas de módulos distintos no forman por sí solas una tarta ni una serie temporal alineada.";
  const ratio = requestedBusinessRatio(intent);
  if (ratio) {
    if (plan.metrics.length !== 2 || plan.derived?.kind !== "ratioPercent" || !Number.isInteger(plan.derived.numerator) || !Number.isInteger(plan.derived.denominator) || plan.derived.numerator === plan.derived.denominator || ![0, 1].includes(plan.derived.numerator) || ![0, 1].includes(plan.derived.denominator)) return "La proporción requiere exactamente dos medidas y una fórmula porcentual válida.";
    if (metricFamily(plan.metrics[plan.derived.numerator]) !== ratio.numerator || metricFamily(plan.metrics[plan.derived.denominator]) !== ratio.denominator) return "El numerador y el denominador no corresponden a la proporción solicitada.";
  } else if (plan.derived) return "La consulta no solicitó una proporción calculada.";
  const signatures = new Set<string>();
  for (const metric of plan.metrics) {
    if (!comparableMoneyFields[metric.source]?.includes(metric.field) || metric.label.length < 2 || metric.label.length > 45 || !Array.isArray(metric.filters) || metric.filters.length > 2) return "Una medida no es un importe monetario mensual permitido.";
    const subplan: BusinessPlan = { source: metric.source, period: "all", month: plan.month, measures: [{ field: metric.field, label: metric.label }], filters: metric.filters, view: "summary", limit: 30, title: metric.label };
    if (validateBusinessPlan(subplan)) return "Una medida o filtro no pertenece a su modelo ERP.";
    for (const filter of metric.filters) {
      if (typeof filter.value !== "string" || filter.value.length > 80 || !provider.list(metric.source).some((row) => row[filter.field] === filter.value)) return "El filtro no existe en los registros de su módulo.";
      if (!text.includes(normalizeErpQuestion(filter.value)) && !(filter.field === "status" && /pendiente|por cobrar|pagad/.test(text))) return "La comparación añadió un filtro no solicitado.";
    }
    const signature = `${metric.source}:${metric.field}:${JSON.stringify(metric.filters)}`;
    if (signatures.has(signature)) return "La comparación repite una misma medida.";
    signatures.add(signature);
  }
  if (/nomina|planilla|salarios?|sueldos?/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollRuns" || metric.source === "payrollCostLines")) return "Falta la medida de nómina.";
  if (/costo de nomina/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollRuns" && metric.field === "employerCost")) return "El costo de nómina debe incluir bruto y aportes patronales.";
  if (/gastos? generales|gastos? operativos|gastos? de operacion/.test(text) && !plan.metrics.some((metric) => metric.source === "expenseEntries")) return "Faltan los gastos operativos.";
  if (/facturacion|facturas? de clientes?/.test(text) && !plan.metrics.some((metric) => metric.source === "customerInvoices")) return "Falta la facturación emitida.";
  if (/compras?/.test(text) && !plan.metrics.some((metric) => metric.source === "purchaseOrders")) return "Las compras solicitadas requieren órdenes de compra, no facturas de proveedor.";
  if (/\bventas?\b/.test(text) && !/comisiones? de ventas?|punto de venta/.test(text) && !plan.metrics.some((metric) => metric.source === "salesOrders" || metric.source === "salesLines")) return "Las ventas solicitadas requieren órdenes o líneas de venta.";
  if (/punto de venta|\bpos\b|tickets?/.test(text) && !plan.metrics.some((metric) => metric.source === "posTickets")) return "Faltan los cobros de punto de venta.";
  if (/cuentas? por cobrar|\bcxc\b/.test(text) && !plan.metrics.some((metric) => metric.source === "customerInvoices" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Por cobrar"))) return "Falta el saldo de facturas por cobrar.";
  if (/cuentas? por pagar|\bcxp\b/.test(text) && !plan.metrics.some((metric) => metric.source === "vendorBills" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente"))) return "Falta el saldo de facturas por pagar.";
  for (const [word, category] of [["logistica", "Logística"], ["marketing", "Marketing"], ["alquiler", "Alquiler"]] as const) {
    if (text.includes(word) && !plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.filters.some((filter) => filter.field === "category" && filter.value === category))) return `Falta filtrar el gasto de ${category.toLowerCase()} solicitado.`;
  }
  if (/comisiones?/.test(text) && /nomina|planilla/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.filters.some((filter) => filter.field === "category" && filter.value === "Comisiones"))) return "Falta filtrar las comisiones de nómina.";
  if (/horas? extras?/.test(text) && /nomina|planilla/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.filters.some((filter) => filter.field === "category" && filter.value === "Horas extra"))) return "Falta filtrar las horas extra de nómina.";
  return null;
}

function computedRows(plan: MultiBusinessPlan, provider: ErpReadProvider, today: string) {
  return plan.metrics.map((metric, index) => {
    const subplan: BusinessPlan = { source: metric.source, period: "all", month: plan.month, measures: [{ field: metric.field, label: metric.label }], filters: metric.filters, view: "summary", limit: 30, title: metric.label };
    const result = executeBusinessPlan(subplan, provider, today);
    return { id: String(index + 1), name: canonicalLabel(metric), value: Number(result.totals[metric.field]), records: result.rows.length, basis: basis[metric.source] ?? metric.source, module: moduleLabels[metric.source] ?? metric.source, source: metric.source };
  });
}

export function buildMultiBusinessSpec(plan: MultiBusinessPlan, intent: string, provider: ErpReadProvider = demoErpProvider, today = demoToday): DashboardSpec {
  const issue = validateMultiBusinessPlan(plan, intent, provider);
  if (issue) throw new Error(issue);
  const rows = computedRows(plan, provider, today);
  if (rows.some((row) => !row.records)) throw new Error("Una de las medidas no tiene registros en el mismo mes; no se sustituyó por otro período.");
  const numerator = plan.derived ? rows[plan.derived.numerator] : null;
  const denominator = plan.derived ? rows[plan.derived.denominator] : null;
  if (denominator && denominator.value === 0) throw new Error("El denominador es cero; no existe un porcentaje verificable.");
  const evidence = plan.derived ? rows.map((row, index) => ({ ...row, role: index === plan.derived!.numerator ? "Numerador" : "Denominador" })) : rows;
  const showChart = !plan.derived || /grafic|barras?|visualiza/.test(normalizeErpQuestion(intent));
  const month = plan.month;
  const element = (type: string, props: Record<string, unknown>): DashboardElement => ({ type, props, children: [] });
  return { root: "root", state: { multiBusiness: { plan, source: "demo", today } }, elements: {
    root: { type: "AnalysisGrid", props: { title: plan.title, subtitle: `${month} · importes en RD$ de fuentes distintas · datos simulados`, periodLabel: month }, children: [...(plan.derived ? ["ratio"] : []), ...(showChart ? ["chart"] : []), "records"] },
    ...(numerator && denominator ? { ratio: element("MetricCard", { label: `${numerator.name} como proporción de ${denominator.name.toLowerCase()}`, value: `${(numerator.value / denominator.value * 100).toFixed(2)}%`, tone: "neutral", helper: `${new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(numerator.value)} ÷ ${new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(denominator.value)} × 100`, span: "wide" }) } : {}),
    ...(showChart ? { chart: element("BarChartCard", { title: "Comparación entre áreas", description: "Mismo mes y moneda; cada barra conserva su definición contable. No son partes de un único total.", data: rows, xKey: "name", series: [{ key: "value", label: "Importe", format: "dop" }], format: "dop", horizontal: true, span: "wide" }) } : {}),
    records: element("DataTable", { title: "Base de cada medida", description: "Origen, definición y número de registros usados para cada importe", data: evidence, columns: [...(plan.derived ? [{ key: "role", label: "Fórmula" }] : []), { key: "name", label: "Medida" }, { key: "value", label: "Importe", format: "dop" }, { key: "basis", label: "Base de cálculo" }, { key: "records", label: "Registros" }, { key: "module", label: "Módulo" }], currency: "DOP", span: "wide" }),
  } };
}

export function multiBusinessFidelityIssue(intent: string, spec: DashboardSpec): string | null | undefined {
  if (!isMultiBusinessQuestion(intent)) return undefined;
  const marker = spec.state?.multiBusiness as { plan?: MultiBusinessPlan; today?: string } | undefined;
  if (!marker?.plan) return "La vista no compara las medidas de los módulos solicitados.";
  const issue = validateMultiBusinessPlan(marker.plan, intent);
  if (issue) return issue;
  try {
    const expected = buildMultiBusinessSpec(marker.plan, intent, demoErpProvider, marker.today ?? demoToday);
    return JSON.stringify(spec.elements) === JSON.stringify(expected.elements) ? null : "Los importes o el gráfico no coinciden con los registros de cada módulo.";
  } catch {
    return "Faltan registros comparables para una de las medidas solicitadas.";
  }
}
