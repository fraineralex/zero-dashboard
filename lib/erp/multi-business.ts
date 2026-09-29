import { demoErpProvider, demoToday, type ErpCollection, type ErpReadProvider } from "@/lib/erp/demo";
import { executeBusinessPlan, fullCalendarMonthFromContext, hasExplicitBusinessTimeScope, validateBusinessPlan, type BusinessContextPeriod, type BusinessPlan } from "@/lib/erp/business-question";
import { requestedComparisonSources } from "@/lib/erp/comparison";
import { erpFields, isCrossModuleComparison } from "@/lib/erp/query";
import { isPieChartQuestion, normalizeErpQuestion, requestedPieChartStyle } from "@/lib/erp/question-language";
import { compileSignedExpression, withoutCalendarAnnotations, type BusinessFamily } from "@/lib/erp/signed-expression";
import type { DashboardElement, DashboardSpec } from "@/types/analytics";
import { isPosSubsetQuestion } from "@/lib/erp/measure-ratio";
import { comparisonCalendarBuckets, comparisonCalendarIssue, requestedComparisonCalendar, type ComparisonCalendar } from "./comparison-calendar";

export type MultiBusinessMetric = {
  source: ErpCollection;
  field: string;
  label: string;
  filters: { field: string; value: string }[];
  groupBy?: string;
  /** Snapshot balance as of today, rather than transactions in the selected month. */
  period?: "snapshot";
};

export type MultiBusinessPlan = {
  month: string;
  metrics: MultiBusinessMetric[];
  derived?: { kind: "ratioPercent"; numerator: number; denominator: number } | { kind: "formula"; terms: { metric: number; coefficient: 1 | -1 }[]; denominator?: number };
  view?: "bar" | "pie" | "table" | "line";
  chartStyle?: "donut";
  range?: { from: string; to: string };
  calendar?: ComparisonCalendar;
  title: string;
};

type CalculationContract = { terms: { family: BusinessFamily; coefficient: 1 | -1 }[]; percentageOf?: BusinessFamily };

function canonicalizeBusinessAliases(phrase: string): string {
  return phrase
    .replace(/\bventas?\s+(?:(?:de|del|de la)\s+)?(?:punto\s+de\s+venta|pos)\b/g, "pos")
    .replace(/\bpunto\s+de\s+venta\b/g, "pos");
}

function familiesInPhrase(phrase: string): BusinessFamily[] {
  const text = canonicalizeBusinessAliases(phrase);
  const families: [BusinessFamily, RegExp][] = [["payroll", /nomina|planilla|salarios?|sueldos?/], ["expenses", /gastos?|egresos?/], ["billing", /facturacion|facturas? de clientes?/], ["purchases", /compras?|adquisiciones?/], ["sales", /\bventas?\b/], ["pos", /\bpos\b|tickets?/]];
  return families.filter(([, pattern]) => pattern.test(text)).map(([family]) => family);
}

const hasBusinessArithmetic = (intent: string) => {
  const text = withoutCalendarAnnotations(intent);
  return familiesInPhrase(text).length >= 2 && /\bmenos\b|restando|descontando|\bsuma(?:me)?\b|\bdivide\b|dividido|\bmas\b|[+−-]/.test(text) && !/mas (?:alt[oa]s?|baj[oa]s?|grandes?|pequenas?)/.test(text);
};

export function requestedBusinessCalculation(intent: string): CalculationContract | null {
  const text = normalizeErpQuestion(intent);
  if (!hasBusinessArithmetic(intent)) return null;
  const percent = text.match(/\bcomo porcentaje (?:de|del) (.+)$/);
  const expression = percent ? text.slice(0, percent.index) : text;
  const terms = compileSignedExpression(expression);
  const percentageOf = percent ? familiesInPhrase(percent[1]) : [];
  if (!terms || percent && percentageOf.length !== 1) return null;
  return { terms, ...(percent ? { percentageOf: percentageOf[0] } : {}) };
}

/** Read-only arithmetic; null operands and division by zero cannot become fabricated figures. */
export function calculateBusinessResult(derived: NonNullable<MultiBusinessPlan["derived"]>, values: (number | null)[]): { value: number | null; format: "dop" | "percent"; issue?: string } {
  const format = derived.kind === "ratioPercent" || derived.denominator !== undefined ? "percent" : "dop";
  const indices = derived.kind === "ratioPercent" ? [derived.numerator, derived.denominator] : [...derived.terms.map((term) => term.metric), ...(derived.denominator === undefined ? [] : [derived.denominator])];
  if (indices.some((index) => !Number.isInteger(index) || index < 0 || index >= values.length || values[index] === null || !Number.isFinite(values[index]))) return { value: null, format, issue: "Faltan operandos verificables" };
  const numerator = derived.kind === "ratioPercent" ? values[derived.numerator]! : derived.terms.reduce((sum, term) => sum + values[term.metric]! * term.coefficient, 0);
  const denominator = derived.denominator === undefined ? undefined : values[derived.denominator];
  if (denominator === 0) return { value: null, format, issue: "Denominador cero" };
  const value = denominator === undefined ? numerator : numerator / denominator! * 100;
  return Number.isFinite(value) ? { value, format } : { value: null, format, issue: "Resultado no finito" };
}

function familyInPhrase(phrase: string): BusinessFamily | null {
  if (/punto de venta|\bpos\b|tickets?/.test(phrase)) return "pos";
  if (/nomina|planilla|salarios?|sueldos?|remuneraciones?|costos? de personal|comisiones?|horas? extras?/.test(phrase)) return "payroll";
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

/** Deterministic plan for explicit, typed ratios; the model is reserved for ambiguous compositions. */
export function deterministicBusinessRatioPlan(intent: string): MultiBusinessPlan | null {
  const ratio = requestedBusinessRatio(intent);
  if (!ratio || !isMultiBusinessQuestion(intent) || requestedComparisonCalendar(intent)) return null;
  const month = requestedComparisonMonth(intent);
  if (!month) return null;
  const sources: Partial<Record<BusinessFamily, Pick<MultiBusinessMetric, "source" | "field" | "label">>> = {
    payroll: { source: "payrollRuns", field: "employerCost", label: "Costo empresa de nómina" },
    expenses: { source: "expenseEntries", field: "amount", label: "Gastos operativos registrados" },
    billing: { source: "customerInvoices", field: "amount", label: "Facturación emitida" },
    purchases: { source: "purchaseOrders", field: "amount", label: "Órdenes de compra" },
    sales: { source: "salesLines", field: "subtotal", label: "Ventas registradas" },
    pos: { source: "posTickets", field: "amount", label: "Ventas POS cobradas" },
  };
  const numerator = sources[ratio.numerator];
  const denominator = sources[ratio.denominator];
  if (!numerator || !denominator) return null;
  const range = requestedComparisonRange(intent);
  const plan: MultiBusinessPlan = {
    month: range?.to ?? month,
    ...(range ? { range } : {}),
    view: requestedMultiView(intent) ?? "bar",
    metrics: [
      { ...numerator, filters: [] },
      { ...denominator, filters: [] },
    ],
    derived: { kind: "ratioPercent", numerator: 0, denominator: 1 },
    title: `${numerator.label} como porcentaje de ${denominator.label.toLowerCase()}`,
  };
  return validateMultiBusinessPlan(plan, intent) ? null : plan;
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
  /nomina|planilla|salarios?|sueldos?|remuneraciones?|costos? de personal|pagos? (?:de|al) personal|costos? laboral(?:es)?|comisiones?|horas? extras?/,
  /gastos?(?!\s+(?:de|en)\s+(?:la\s+)?nomina)|egresos?|logistica|marketing|alquiler/,
  /facturaci[oó]n|facturas? de clientes?/,
  /compras?|proveedores?|suplidores?/,
  /ventas?|ordenes? de venta/,
  /punto de venta|\bpos\b|tickets?/,
  /cuentas? por cobrar|\bcxc\b/,
  /cuentas? por pagar|\bcxp\b|saldo de facturas?|facturas? (?:pendientes?|por pagar)/,
];

const payrollCostMention = (text: string) => /nomina|planilla|salarios?|sueldos?|remuneraciones?|costos? de personal|pagos? (?:de|al) personal|costos? laboral(?:es)?/.test(text);
const operatingExpenseMention = (text: string) => /gastos?|egresos?/.test(text);
const independentExpenses = (intent: string) => /gastos? general(?:es)?|gastos? corriente(?:s)?|gastos? operativo(?:s)?|gastos? operacional(?:es)?|gastos? administrativo(?:s)?|gastos? de administracion|gastos? (?:de|en) operacion(?:es)?|costos? operativo(?:s)?|egresos?|gastos?\s+(?:y|e)\s+(?:la\s+)?(?:nominas?|remuneraciones?)|(?:nominas?|remuneraciones?)\s+(?:y|e)\s+(?:los\s+)?gastos?/.test(normalizeErpQuestion(intent));

export function isMultiBusinessQuestion(intent: string): boolean {
  if (isPosSubsetQuestion(intent)) return false;
  if (hasBusinessArithmetic(intent)) return true;
  if (requestedBusinessRatio(intent)) return true;
  const text = normalizeErpQuestion(intent);
  // Independent operating expenses and payroll costs are different sources even without "vs".
  if (independentExpenses(intent) && payrollCostMention(text)) return true;
  const moduleText = canonicalizeBusinessAliases(text);
  // A temporal comparison must not be consumed by a prepared single-month layout.
  if ((isMonthlyEvolution(intent) || requestedComparisonRange(intent) || requestedComparisonCalendar(intent)) && patterns.filter((pattern) => pattern.test(moduleText)).length >= 2) return true;
  if (requestedComparisonSources(intent).length || isCrossModuleComparison(intent)) return false;
  if (/compras?/.test(text) && /ventas?/.test(text) && !/nomina|planilla|gastos?|facturaci[oó]n|punto de venta|\bpos\b/.test(text)) return false;
  if (!/\b(?:vs|versus|contra|compara|compare|comparar|comparacion)\b|frente a|\by\b|junto|combin|incluy/.test(text)) return false;
  return patterns.filter((pattern) => pattern.test(moduleText)).length >= 2;
}

export function requestedMultiView(intent: string): MultiBusinessPlan["view"] {
  const text = normalizeErpQuestion(intent);
  if (isPieChartQuestion(intent)) return "pie";
  if (/\btabla\b|\blista(?:do)?\b/.test(text)) return "table";
  if (/barras?/.test(text)) return "bar";
  if (isMonthlyEvolution(intent)) return "line";
  return /grafic|barras?/.test(text) ? "bar" : undefined;
}

/** A requested shared entity key is only valid when every selected ERP source exposes it. */
export function requestedSharedDimension(intent: string): string | undefined {
  const text = normalizeErpQuestion(intent);
  if (/(?:por|cada|para cada)\s+(?:los?\s+|las?\s+)?(?:proveedor(?:es)?|suplidor(?:es)?)/.test(text)) return "supplier";
  if (/(?:por|cada|para cada)\s+(?:los?\s+|las?\s+)?clientes?/.test(text)) return "customer";
  if (/(?:por|cada|para cada)\s+(?:los?\s+|las?\s+)?productos?/.test(text)) return "product";
  if (/(?:por|cada|para cada)\s+(?:los?\s+|las?\s+)?departamentos?/.test(text)) return "department";
  return undefined;
}

function isOpenPayablesSnapshot(metric: MultiBusinessMetric, intent: string): boolean {
  return metric.source === "vendorBills"
    && metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente")
    && /saldo|cuentas? por pagar|facturas? pendientes?/.test(normalizeErpQuestion(intent));
}

const monthNames: Record<string, string> = { enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06", julio: "07", agosto: "08", septiembre: "09", octubre: "10", noviembre: "11", diciembre: "12" };
const shiftMonth = (month: string, offset: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + offset, 1)).toISOString().slice(0, 7);
const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const validMonth = (month: string) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(month);

export function isMonthlyEvolution(intent: string): boolean {
  return /lineas?|tendencia|evolucion|mes a mes|por meses|comparacion mensual|ultimos? \d+ meses/.test(normalizeErpQuestion(intent));
}

/** Server-owned calendar range; the model cannot shorten or expand the requested window. */
export function requestedComparisonRange(intent: string, today = demoToday): MultiBusinessPlan["range"] {
  const text = normalizeErpQuestion(intent);
  const iso = [...text.matchAll(/\b(20\d{2}-(?:0[1-9]|1[0-2]))\b/g)].map((match) => match[1]);
  let range: MultiBusinessPlan["range"];
  if (iso.length === 2) range = { from: iso[0], to: iso[1] };
  const named = [...text.matchAll(new RegExp(`\\b(${Object.keys(monthNames).join("|")})(?:\\s+(?:de\\s+)?(20\\d{2}))?\\b`, "g"))];
  if (!range && named.length === 2) {
    const year = named[1][2] ?? named[0][2] ?? today.slice(0, 4);
    range = { from: `${named[0][2] ?? year}-${monthNames[named[0][1]]}`, to: `${named[1][2] ?? year}-${monthNames[named[1][1]]}` };
  }
  if (!range && !isMonthlyEvolution(intent)) return undefined;
  // A date/hour request cannot be rounded into whole months.
  if (/\b(?:hoy|ayer|ultima hora|ultimas? \d+ horas?|por hora|por dia|ultimos? \d+ dias|esta semana|semana pasada)\b|20\d{2}-\d{2}-\d{2}/.test(text)) return undefined;
  if (!range) {
    const end = today.slice(0, 7);
    const count = text.match(/ultimos? (\d+) meses/);
    if (count) range = { from: Number(count[1]) >= 1 && Number(count[1]) <= 24 ? shiftMonth(end, 1 - Number(count[1])) : "invalid", to: end };
    else if (/este ano|ano actual/.test(text)) range = { from: `${today.slice(0, 4)}-01`, to: end };
    else if (/este trimestre|trimestre actual/.test(text)) range = { from: `${today.slice(0, 4)}-${String(Math.floor((Number(end.slice(5)) - 1) / 3) * 3 + 1).padStart(2, "0")}`, to: end };
    else if (iso.length === 1 || named.length === 1 || /este mes|mes actual|mes anterior|mes pasado/.test(text)) {
      const month = named.length === 1 ? `${named[0][2] ?? today.slice(0, 4)}-${monthNames[named[0][1]]}` : requestedComparisonMonth(intent, today);
      if (month) range = { from: month, to: month };
    } else range = { from: shiftMonth(end, -11), to: end };
  }
  return range;
}

export function wantsCategories(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  if (/categorias?|componentes?|rubros?|partidas?|desglos|salarios?.*comisiones?|comisiones?.*horas? extras?/.test(text)) return true;

  // A user can name the payroll slices directly without saying "breakdown" or
  // "categories". Keep these terms scoped to payroll so a mention of taxes or
  // bonuses elsewhere does not turn an unrelated comparison into a category view.
  const namedPayrollSlices = text.match(/\b(?:salarios? base|sueldos? base|comisiones?|horas? extras?|tss|infotep|impuestos? patronales?|aportes? patronales?|bonos?|incentivos?)\b/g) ?? [];
  return payrollCostMention(text) && namedPayrollSlices.length >= 2;
}

/** Fully specified cost composition can be planned without asking a model to guess its sources or grouping. */
export function deterministicCostCompositionPlan(intent: string): MultiBusinessPlan | null {
  const text = normalizeErpQuestion(intent);
  const payroll = payrollCostMention(text);
  const operatingExpense = operatingExpenseMention(text);
  const requestedView = requestedMultiView(intent);
  const asksForShare = /porcentajes?|participacion|distribucion|reparto|como se reparte/.test(text);
  const categories = wantsCategories(intent);
  const parallelShares = /que porcentaje .{0,100}\b(?:y|e)\b.{0,50}que porcentaje/.test(text);
  const view = requestedView ?? (asksForShare ? "pie" : undefined);
  const chartStyle = view === "pie" ? requestedPieChartStyle(intent) : undefined;
  if (!isMultiBusinessQuestion(intent) || !payroll || !operatingExpense) return null;
  if (requestedComparisonCalendar(intent)) return null;
  const fullMonth = /\b20\d{2}-(?:0[1-9]|1[0-2])\b/.test(text)
    || /\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?20\d{2}\b/.test(text);
  if (/\b20\d{2}\b/.test(text) && !fullMonth) return null;
  const range = requestedComparisonRange(intent);
  if (range && range.from !== range.to) return null;
  const month = requestedComparisonMonth(intent);
  if (!month) return null;
  if (!categories) {
    if (view !== "pie" || !parallelShares || requestedBusinessRatio(intent) || requestedBusinessCalculation(intent)) return null;
    const plan: MultiBusinessPlan = {
      month,
      view: "pie",
      chartStyle,
      title: "Participación de nómina y gastos operativos",
      metrics: [
        { source: "payrollRuns", field: "employerCost", label: "Costo empresa de nómina", filters: [] },
        { source: "expenseEntries", field: "amount", label: "Gastos operativos registrados", filters: [] },
      ],
    };
    return validateMultiBusinessPlan(plan, intent) ? null : plan;
  }
  if (!["pie", "table"].includes(view ?? "")) return null;
  const plan: MultiBusinessPlan = {
    month,
    view,
    chartStyle,
    title: view === "pie" ? "Distribución de gastos y nómina por categoría" : "Gastos y nómina por categoría",
    metrics: [
      { source: "expenseEntries", field: "amount", label: "Gastos operativos", filters: [], groupBy: "category" },
      { source: "payrollCostLines", field: "amount", label: "Componentes de nómina", filters: [], groupBy: "category" },
    ],
  };
  return validateMultiBusinessPlan(plan, intent) ? null : plan;
}

/** Source-backed cost atoms reveal overlaps across physical models without hard-coding payroll categories. */
function costAtoms(metric: MultiBusinessMetric, provider: ErpReadProvider, month: string): Set<string> | null {
  if (metric.source === "expenseEntries") return new Set(provider.list(metric.source).filter((row) => metric.filters.every((filter) => row[filter.field] === filter.value)).map((row) => `expense:${row.id}`));
  const lines = provider.list("payrollCostLines").filter((row) => row.period === month);
  if (metric.source === "payrollRuns") {
    const relevant = metric.field === "employerCost" ? lines
      : metric.field === "gross" ? lines.filter((row) => row.basis === "Remuneración bruta")
        : metric.field === "employerTaxes" ? lines.filter((row) => row.basis === "Aporte empresa")
          : metric.field === "tssEmployer" ? lines.filter((row) => /tss/i.test(String(row.category)))
            : metric.field === "infotepEmployer" ? lines.filter((row) => /infotep/i.test(String(row.category)))
              : null;
    return relevant ? new Set(relevant.map((row) => `payroll:${row.category}`)) : null;
  }
  if (metric.source === "payrollCostLines") return new Set(lines.filter((row) => metric.filters.every((filter) => row[filter.field] === filter.value)).map((row) => `payroll:${row.category}`));
  return null;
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
  const requestedRange = requestedComparisonRange(intent);
  const calendar = requestedComparisonCalendar(intent);
  if (calendar) {
    const calendarIssue = comparisonCalendarIssue(calendar);
    if (calendarIssue) return calendarIssue;
    if (plan.calendar?.from !== calendar.from || plan.calendar.to !== calendar.to || plan.calendar.grain !== calendar.grain || plan.range || plan.month !== calendar.to.slice(0, 7)) return "El intervalo y la precisión diaria o semanal no coinciden con la solicitud.";
  } else if (plan.calendar) return "La comparación añadió un calendario diario no solicitado.";
  else if (requestedRange) {
    if (!validMonth(requestedRange.from) || !validMonth(requestedRange.to) || monthNumber(requestedRange.to) - monthNumber(requestedRange.from) < 0 || monthNumber(requestedRange.to) - monthNumber(requestedRange.from) >= 24) return "El intervalo mensual debe estar ordenado y contener entre uno y 24 meses.";
    if (!plan.range || plan.range.from !== requestedRange.from || plan.range.to !== requestedRange.to || plan.month !== requestedRange.to) return "El intervalo mensual no coincide con la solicitud.";
  } else if (plan.range || requestedComparisonMonth(intent) !== plan.month) return "El mes no coincide con la solicitud o el intervalo no es mensual.";
  const view = plan.view ?? "bar";
  if (plan.chartStyle && view !== "pie") return "El estilo de anillo solo se admite en un gráfico circular.";
  if (requestedPieChartStyle(intent) && plan.chartStyle !== requestedPieChartStyle(intent)) return "Se pidió un gráfico de anillo y no se conservó el orificio central.";
  const requestedView = requestedMultiView(intent);
  if (!["bar", "pie", "table", "line"].includes(view) || requestedView && view !== requestedView) return "La visualización no coincide con la tabla, barras, líneas o tarta solicitada.";
  if (view === "line" && !plan.range && !plan.calendar) return "Las líneas requieren un intervalo temporal alineado.";
  if ((plan.range || plan.calendar) && view === "pie") return "Una evolución temporal requiere líneas, barras o tabla, no una tarta que oculte los intervalos.";
  const calculation = requestedBusinessCalculation(intent);
  if (hasBusinessArithmetic(intent) && !calculation) return "La fórmula solicitada no pudo validarse; no se sustituyó el cálculo por una comparación de importes.";
  const ratio = calculation ? null : requestedBusinessRatio(intent);
  const sharedDimension = requestedSharedDimension(intent);
  if (calculation) {
    if (plan.metrics.some((metric) => metric.groupBy) || view === "pie") return "La fórmula necesita importes totales, no categorías ni una tarta de resultados negativos.";
    if (plan.derived?.kind !== "formula" || !Array.isArray(plan.derived.terms) || plan.derived.terms.length !== calculation.terms.length) return "Falta la fórmula solicitada; una comparación de importes no es el resultado del cálculo.";
    const expected = new Map(calculation.terms.map((term) => [term.family, term.coefficient]));
    const seen = new Set<BusinessFamily>();
    for (const term of plan.derived.terms) {
      if (!Number.isInteger(term.metric) || term.metric < 0 || term.metric >= plan.metrics.length || ![1, -1].includes(term.coefficient)) return "La fórmula contiene operandos o signos inválidos.";
      const family = metricFamily(plan.metrics[term.metric]);
      if (!family || seen.has(family) || expected.get(family) !== term.coefficient) return "Los operandos o signos no corresponden a la fórmula solicitada.";
      seen.add(family);
    }
    if (plan.metrics.length !== seen.size + (calculation.percentageOf && !seen.has(calculation.percentageOf) ? 1 : 0)) return "La fórmula añadió una medida no solicitada.";
    if (calculation.percentageOf) {
      if (!Number.isInteger(plan.derived.denominator) || plan.derived.denominator! < 0 || plan.derived.denominator! >= plan.metrics.length || metricFamily(plan.metrics[plan.derived.denominator!]) !== calculation.percentageOf) return "El denominador no corresponde a la base porcentual solicitada.";
    } else if (plan.derived.denominator !== undefined) return "La fórmula solicitada es monetaria, no porcentual.";
  } else if (ratio) {
    if (plan.metrics.some((metric) => metric.groupBy) || view === "pie") return "La proporción requiere dos importes totales, no categorías ni una tarta.";
    if (plan.metrics.length !== 2 || plan.derived?.kind !== "ratioPercent" || !Number.isInteger(plan.derived.numerator) || !Number.isInteger(plan.derived.denominator) || plan.derived.numerator === plan.derived.denominator || ![0, 1].includes(plan.derived.numerator) || ![0, 1].includes(plan.derived.denominator)) return "La proporción requiere exactamente dos medidas y una fórmula porcentual válida.";
    if (metricFamily(plan.metrics[plan.derived.numerator]) !== ratio.numerator || metricFamily(plan.metrics[plan.derived.denominator]) !== ratio.denominator) return "El numerador y el denominador no corresponden a la proporción solicitada.";
  } else if (plan.derived) return "La consulta no solicitó una proporción calculada.";
  const signatures = new Set<string>();
  for (const metric of plan.metrics) {
    if (plan.calendar && !erpFields[metric.source]?.dimensions.includes("date")) return "Una fuente mensual no puede convertirse en importes diarios o semanales sin fechas de detalle.";
    if (!comparableMoneyFields[metric.source]?.includes(metric.field) || metric.label.length < 2 || metric.label.length > 45 || !Array.isArray(metric.filters) || metric.filters.length > 2) return "Una medida no es un importe monetario mensual permitido.";
    if (metric.groupBy === "category" && !wantsCategories(intent)) return "El desglose entre fuentes debe conservar las categorías solicitadas.";
    if (metric.groupBy && metric.groupBy !== "category" && (!sharedDimension || metric.groupBy !== sharedDimension || !erpFields[metric.source]?.dimensions.includes(metric.groupBy))) return "La dimensión compartida no fue solicitada o no existe en todas las fuentes.";
    if (sharedDimension && metric.groupBy !== sharedDimension) return "Todas las medidas deben agruparse por la entidad solicitada para que la comparación sea fiel.";
    if (metric.period === "snapshot" && (!isOpenPayablesSnapshot(metric, intent) || plan.range || plan.calendar)) return "Solo un saldo de facturas pendientes puede consultarse como snapshot vigente, fuera de una evolución temporal.";
    if (isOpenPayablesSnapshot(metric, intent) && metric.period !== "snapshot") return "El saldo de facturas pendientes debe consultarse como snapshot vigente, no limitarse a facturas emitidas este mes.";
    const subplan: BusinessPlan = { source: metric.source, period: "all", ...(metric.period === "snapshot" ? {} : { month: plan.month }), measures: [{ field: metric.field, label: metric.label }], filters: metric.filters, groupBy: metric.groupBy, view: metric.groupBy ? "table" : "summary", limit: 30, title: metric.label };
    if (validateBusinessPlan(subplan)) return "Una medida o filtro no pertenece a su modelo ERP.";
    for (const filter of metric.filters) {
      if (typeof filter.value !== "string" || filter.value.length > 80 || !provider.list(metric.source).some((row) => row[filter.field] === filter.value)) return "El filtro no existe en los registros de su módulo.";
      if (!text.includes(normalizeErpQuestion(filter.value)) && !(filter.field === "status" && /pendiente|por cobrar|pagad/.test(text))) return "La comparación añadió un filtro no solicitado.";
    }
    const signature = `${metric.source}:${metric.field}:${JSON.stringify(metric.filters)}`;
    if (signatures.has(signature)) return "La comparación repite una misma medida.";
    signatures.add(signature);
  }
  if (view === "pie") {
    const occupied = new Set<string>();
    for (const metric of plan.metrics) {
      const atoms = costAtoms(metric, provider, plan.month);
      if (!atoms) return "Una tarta de costos necesita partes de la misma base: gastos operativos y costo de nómina, no ventas, cobros ni impuestos pagados.";
      if ([...atoms].some((atom) => occupied.has(atom))) return "La tarta duplicaría costos presentes en más de una medida.";
      for (const atom of atoms) occupied.add(atom);
    }
  }
  if (wantsCategories(intent)) {
    if (!plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.groupBy === "category") && /nomina|planilla/.test(text)) return "Falta el desglose de componentes de nómina solicitado.";
    if (!plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.groupBy === "category") && independentExpenses(intent)) return "Faltan las categorías de gastos operativos solicitadas.";
  }
  if (/nomina|planilla|salarios?|sueldos?/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollRuns" || metric.source === "payrollCostLines")) return "Falta la medida de nómina.";
  if (/costo de nomina/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollRuns" && metric.field === "employerCost" || metric.source === "payrollCostLines" && !metric.filters.length)) return "El costo de nómina debe incluir bruto y aportes patronales.";
  if (independentExpenses(intent) && !plan.metrics.some((metric) => metric.source === "expenseEntries")) return "Faltan los gastos operativos.";
  if (/facturacion|facturas? de clientes?/.test(text) && !plan.metrics.some((metric) => metric.source === "customerInvoices")) return "Falta la facturación emitida.";
  if (/compras?/.test(text) && !plan.metrics.some((metric) => metric.source === "purchaseOrders")) return "Las compras solicitadas requieren órdenes de compra, no facturas de proveedor.";
  if (/\bventas?\b/.test(text.replace(/ventas? pos|punto de venta/g, "pos")) && !/comisiones? de ventas?/.test(text) && !plan.metrics.some((metric) => metric.source === "salesOrders" || metric.source === "salesLines")) return "Las ventas solicitadas requieren órdenes o líneas de venta.";
  if (/punto de venta|\bpos\b|tickets?/.test(text) && !plan.metrics.some((metric) => metric.source === "posTickets")) return "Faltan los cobros de punto de venta.";
  if (/cuentas? por cobrar|\bcxc\b/.test(text) && !plan.metrics.some((metric) => metric.source === "customerInvoices" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Por cobrar"))) return "Falta el saldo de facturas por cobrar.";
  if (/cuentas? por pagar|\bcxp\b/.test(text) && !plan.metrics.some((metric) => metric.source === "vendorBills" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente"))) return "Falta el saldo de facturas por pagar.";
  if (/saldo de facturas?|facturas? (?:pendientes?|por pagar)/.test(text) && !plan.metrics.some((metric) => metric.source === "vendorBills" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente"))) return "La solicitud de facturas pendientes requiere el saldo abierto de cuentas por pagar, no otra medida.";
  if (/ordenes? de compra|compras?/.test(text) && /facturas? (?:pendientes?|por pagar)|saldo de facturas?/.test(text) && !plan.metrics.some((metric) => metric.source === "vendorBills" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente"))) return "La comparación solicitada necesita tanto las órdenes de compra como el saldo de facturas de proveedor pendientes.";
  for (const [word, category] of [["logistica", "Logística"], ["marketing", "Marketing"], ["alquiler", "Alquiler"]] as const) {
    if (!wantsCategories(intent) && text.includes(word) && !plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.filters.some((filter) => filter.field === "category" && filter.value === category))) return `Falta filtrar el gasto de ${category.toLowerCase()} solicitado.`;
  }
  if (!wantsCategories(intent) && /comisiones?/.test(text) && /nomina|planilla/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.filters.some((filter) => filter.field === "category" && filter.value === "Comisiones"))) return "Falta filtrar las comisiones de nómina.";
  if (!wantsCategories(intent) && /horas? extras?/.test(text) && /nomina|planilla/.test(text) && !plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.filters.some((filter) => filter.field === "category" && filter.value === "Horas extra"))) return "Falta filtrar las horas extra de nómina.";
  return null;
}

function computedRows(plan: MultiBusinessPlan, provider: ErpReadProvider, today: string, allowMissing = false, dateRange?: { from: string; to: string }) {
  return plan.metrics.flatMap((metric, index) => {
    const subplan: BusinessPlan = { source: metric.source, period: "all", ...(metric.period === "snapshot" ? {} : dateRange ? { dateRange } : { month: plan.month }), measures: [{ field: metric.field, label: metric.label }], filters: metric.filters, groupBy: metric.groupBy, view: metric.groupBy ? "table" : "summary", limit: 30, title: metric.label };
    const result = executeBusinessPlan(subplan, provider, today);
    if (!result.rows.length && !allowMissing) throw new Error("Una de las medidas no tiene registros en el mismo mes; no se sustituyó por otro período.");
    if (metric.groupBy) return result.grouped.map((row) => ({ id: `${index + 1}:${String(row[metric.groupBy!])}`, name: `${String(row[metric.groupBy!])} · ${moduleLabels[metric.source] ?? metric.source}`, value: Number(row[metric.field]), records: result.rows.filter((record) => record[metric.groupBy!] === row[metric.groupBy!]).length, basis: basis[metric.source] ?? metric.source, module: moduleLabels[metric.source] ?? metric.source, source: metric.source }));
    return { id: String(index + 1), name: canonicalLabel(metric), value: result.rows.length ? Number(result.totals[metric.field]) : null, records: result.rows.length, basis: basis[metric.source] ?? metric.source, module: moduleLabels[metric.source] ?? metric.source, source: metric.source };
  });
}

function buildSharedDimensionSpec(plan: MultiBusinessPlan, provider: ErpReadProvider, today: string): DashboardSpec {
  const dimension = plan.metrics[0].groupBy!;
  const sharedLabel = (metric: MultiBusinessMetric) => metric.source === "purchaseOrders"
    ? "Monto de órdenes de compra"
    : metric.source === "vendorBills" && metric.filters.some((filter) => filter.field === "status" && filter.value === "Pendiente")
      ? "Saldo de facturas pendientes"
      : metric.label;
  const results = plan.metrics.map((metric) => executeBusinessPlan({
    source: metric.source,
    period: "all",
    ...(metric.period === "snapshot" ? {} : { month: plan.month }),
    measures: [{ field: metric.field, label: metric.label }],
    filters: metric.filters,
    groupBy: dimension,
    view: "table",
    limit: 30,
    title: metric.label,
  }, provider, today));
  if (results.some((result) => !result.rows.length)) throw new Error("Una de las medidas no tiene registros verificables; no se sustituyó por otro período.");

  const identities = [...new Set(results.flatMap((result) => result.grouped.map((row) => String(row[dimension]))))];
  const metricKeys = plan.metrics.map((_, index) => `metric${index}`);
  const rows = identities.map((identity) => ({
    id: identity,
    [dimension]: identity,
    ...Object.fromEntries(results.map((result, index) => {
      const group = result.grouped.find((row) => String(row[dimension]) === identity);
      return [metricKeys[index], group ? Number(group[plan.metrics[index].field]) : null];
    })),
  }));
  const dimensionLabel: Record<string, string> = { supplier: "Proveedor", customer: "Cliente", product: "Producto", department: "Departamento" };
  const basisDisclosure = plan.metrics.map((metric) => `${sharedLabel(metric)}: ${metric.period === "snapshot" ? `saldo abierto vigente al ${today}` : `movimientos de ${plan.month}`}`).join(" · ");
  const currency = new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 });
  const columns = [
    { key: dimension, label: dimensionLabel[dimension] ?? dimension },
    ...plan.metrics.map((metric, index) => ({ key: metricKeys[index], label: sharedLabel(metric), format: "dop" })),
  ];
  const element = (type: string, props: Record<string, unknown>): DashboardElement => ({ type, props, children: [] });
  const chartData = rows;
  return {
    root: "root",
    state: { multiBusiness: { plan, source: "demo", today } },
    elements: {
      root: { type: "AnalysisGrid", props: { title: plan.title, subtitle: `${basisDisclosure} · RD$ · datos simulados`, periodLabel: plan.month }, children: [...metricKeys, ...(plan.view === "table" ? [] : ["chart"]), "records"] },
      ...Object.fromEntries(plan.metrics.map((metric, index) => [metricKeys[index], element("MetricCard", {
        label: sharedLabel(metric),
        value: currency.format(Number(results[index].totals[metric.field])),
        helper: metric.period === "snapshot" ? `Saldo abierto al ${today}` : `Órdenes registradas en ${plan.month}`,
        tone: "neutral",
        span: "half",
      })])),
      ...(plan.view === "table" ? {} : { chart: element("BarChartCard", {
        title: `${plan.title} por ${dimensionLabel[dimension]?.toLowerCase() ?? dimension}`,
        description: `${basisDisclosure}. Cada serie mantiene su base; una orden de compra no se presenta como pago ni se concilia automáticamente con una factura.`,
        data: chartData,
        xKey: dimension,
        series: plan.metrics.map((metric, index) => ({ key: metricKeys[index], label: sharedLabel(metric), format: "dop" })),
        format: "dop",
        span: "wide",
      }) }),
      records: element("DataTable", {
        title: `Comparación por ${dimensionLabel[dimension]?.toLowerCase() ?? dimension}`,
        description: `${basisDisclosure}. Los espacios vacíos indican que no hay registros para esa entidad y medida. Las órdenes y los saldos pendientes no son una conciliación uno-a-uno.`,
        data: rows,
        columns,
        currency: "DOP",
        span: "wide",
      }),
    },
  };
}

function comparisonBuckets(plan: MultiBusinessPlan, provider: ErpReadProvider, today: string) {
  if (plan.calendar) return comparisonCalendarBuckets(plan.calendar).map(({ key, from, to }) => ({ month: key, rows: computedRows(plan, provider, today, true, { from, to }) }));
  const months = plan.range ? Array.from({ length: monthNumber(plan.range.to) - monthNumber(plan.range.from) + 1 }, (_, index) => shiftMonth(plan.range!.from, index)) : [plan.month];
  return months.map((month) => ({ month, rows: computedRows({ ...plan, month }, provider, today, true) }));
}
const bucketLabel = (plan: MultiBusinessPlan) => plan.calendar?.grain === "day" ? "Día" : plan.calendar ? "Semana (inicio lunes)" : "Mes";
const comparisonPeriod = (plan: MultiBusinessPlan) => plan.calendar ? `${plan.calendar.from} – ${plan.calendar.to}` : plan.range ? `${plan.range.from} – ${plan.range.to}` : plan.month;

function buildDerivedSpec(plan: MultiBusinessPlan, intent: string, provider: ErpReadProvider, today: string): DashboardSpec {
  const derived = plan.derived!;
  const buckets = comparisonBuckets(plan, provider, today);
  if (!buckets.some((bucket) => bucket.rows.some((row) => row.records))) throw new Error("No hay operandos verificables para el cálculo solicitado.");
  const results = buckets.map(({ month, rows }) => {
    const result = calculateBusinessResult(derived, plan.metrics.map((_, index) => rows.find((row) => row.id === String(index + 1))?.value ?? null));
    return { id: month, month, value: result.value, format: result.format, coverage: result.issue ?? "Cálculo verificado" };
  });
  const names = buckets[0].rows.map((row) => row.name);
  const expression = derived.kind === "ratioPercent" ? `${names[derived.numerator]} ÷ ${names[derived.denominator]} × 100` : derived.terms.map((term, index) => `${index === 0 ? term.coefficient === -1 ? "− " : "" : term.coefficient === -1 ? " − " : " + "}${names[term.metric]}`).join("") + (derived.denominator === undefined ? "" : `; dividido entre ${names[derived.denominator]} × 100`);
  const role = (index: number) => {
    if (derived.kind === "ratioPercent") return index === derived.numerator ? "Numerador" : "Denominador";
    const term = derived.terms.find((item) => item.metric === index);
    if (!term) return "Base porcentual";
    return `${term.coefficient === -1 ? "Restar" : "Sumar"}${derived.denominator === index ? " · Base porcentual" : ""}`;
  };
  const evidence = buckets.flatMap(({ month, rows }) => rows.map((row, index) => ({ ...row, id: `${month}:${row.id}`, month, role: role(index), coverage: row.records ? "Con registros" : "Sin registros" })));
  const element = (type: string, props: Record<string, unknown>): DashboardElement => ({ type, props, children: [] });
  const format = results[0].format;
  const display = (value: number | null) => value === null ? "—" : format === "percent" ? `${value.toFixed(2)}%` : new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 2 }).format(value);
  const period = comparisonPeriod(plan);
  const temporal = Boolean(plan.range || plan.calendar);
  const showChart = plan.view !== "table" && (temporal || /grafic|barras?/.test(normalizeErpQuestion(intent)));
  const tableResult = temporal || plan.view === "table";
  const primary = tableResult ? "results" : "result";
  return { root: "root", state: { multiBusiness: { plan, source: "demo", today } }, elements: {
    root: { type: "AnalysisGrid", props: { title: plan.title, subtitle: `${period} · fórmula calculada en servidor · datos simulados`, periodLabel: period }, children: [...(showChart ? ["chart"] : []), primary, "records"] },
    ...(showChart ? { chart: element(plan.view === "line" ? "LineChartCard" : "BarChartCard", { title: "Resultado de la fórmula solicitada", description: expression, data: results.map(({ month, value }) => ({ month, value })), xKey: "month", series: [{ key: "value", label: "Resultado calculado", format }], format, span: "wide" }) } : {}),
    ...(tableResult ? { results: element("DataTable", { title: temporal ? `Resultado por ${bucketLabel(plan).toLowerCase()}` : "Resultado del cálculo", description: `${expression}. Si falta un operando o el denominador es cero, no se inventa un resultado.`, data: results, columns: [{ key: "month", label: bucketLabel(plan) }, { key: "value", label: "Resultado", format }, { key: "coverage", label: "Validación" }], currency: "DOP", span: "wide" }) } : { result: element("MetricCard", { label: "Resultado de la fórmula solicitada", value: display(results[0].value), helper: `${expression} · ${results[0].coverage}`, tone: "neutral", span: "wide" }) }),
    records: element("DataTable", { title: "Operandos y fuentes del cálculo", description: "Cálculo analítico sobre las bases indicadas; no equivale automáticamente a utilidad contable ni flujo de caja.", data: evidence, columns: [...(temporal ? [{ key: "month", label: bucketLabel(plan) }] : []), { key: "name", label: "Medida" }, { key: "role", label: "Operación" }, { key: "value", label: "Importe", format: "dop" }, { key: "coverage", label: "Cobertura" }, { key: "basis", label: "Base contable" }], currency: "DOP", span: "wide" }),
  } };
}

/** Align independently queried sources on calendar buckets, never filling missing records with zero. */
function buildMonthlySpec(plan: MultiBusinessPlan, provider: ErpReadProvider, today: string): DashboardSpec {
  const results = comparisonBuckets(plan, provider, today);
  const period = comparisonPeriod(plan);
  const label = bucketLabel(plan);
  if (!results.some((result) => result.rows.some((row) => row.records))) throw new Error("No hay registros verificables para las medidas dentro del intervalo solicitado.");
  const definitions = new Map(results.flatMap((result) => result.rows.map((row) => [row.id, row] as const)));
  if (definitions.size > 12) throw new Error("La comparación temporal admite hasta 12 series identificables; reduce las categorías o usa una tabla de detalle.");
  const series = [...definitions.values()].map((row, index) => ({ key: `measure${index}`, label: row.name, format: "dop" as const }));
  const evidence = results.flatMap(({ month, rows }) => [...definitions.values()].map((definition) => {
    const row = rows.find((candidate) => candidate.id === definition.id);
    return { ...definition, id: `${month}:${definition.id}`, month, value: row?.value ?? null, records: row?.records ?? 0, coverage: row?.records ? "Con registros" : "Sin registros" };
  }));
  const data = results.map(({ month, rows }) => ({ month, ...Object.fromEntries([...definitions.values()].map((definition, index) => [`measure${index}`, rows.find((row) => row.id === definition.id)?.value ?? null])) }));
  const gaps = evidence.filter((row) => !row.records).length;
  if (plan.calendar) evidence.sort((a, b) => Number(Boolean(b.records)) - Number(Boolean(a.records)) || a.month.localeCompare(b.month));
  const showChart = plan.view !== "table";
  const element = (type: string, props: Record<string, unknown>): DashboardElement => ({ type, props, children: [] });
  return { root: "root", state: { multiBusiness: { plan, source: "demo", today } }, elements: {
    root: { type: "AnalysisGrid", props: { title: plan.title, subtitle: `${period} · series por ${label.toLowerCase()} en RD$ · datos simulados`, periodLabel: period }, children: [...(showChart ? ["chart"] : []), "records"] },
    ...(showChart ? { chart: element(plan.view === "bar" ? "BarChartCard" : "LineChartCard", { title: `Evolución por ${label.toLowerCase()} entre áreas`, description: `Cada serie conserva su definición contable.${plan.calendar?.grain === "week" ? " Semanas recortadas al intervalo solicitado." : ""}${gaps ? ` ${gaps} celdas sin registros: se muestran como huecos, no como cero.` : " Mismos intervalos y moneda."}`, data, xKey: "month", series, format: "dop", span: "wide" }) } : {}),
    records: element("DataTable", { title: `Importes y cobertura por ${label.toLowerCase()}`, description: `${plan.calendar ? "Importes con registros primero; los intervalos sin datos se conservan al final. " : ""}Un importe vacío indica ausencia de registros, no actividad cero. No se suman bases contables distintas.`, data: evidence, columns: [{ key: "month", label }, { key: "name", label: "Medida" }, { key: "value", label: "Importe", format: "dop" }, { key: "coverage", label: "Cobertura" }, { key: "records", label: "Registros" }, { key: "basis", label: "Base de cálculo" }], currency: "DOP", span: "wide" }),
  } };
}

export function buildMultiBusinessSpec(plan: MultiBusinessPlan, intent: string, provider: ErpReadProvider = demoErpProvider, today = demoToday): DashboardSpec {
  const issue = validateMultiBusinessPlan(plan, intent, provider);
  if (issue) throw new Error(issue);
  if (plan.derived && (plan.range || plan.calendar || plan.derived.kind === "formula")) return buildDerivedSpec(plan, intent, provider, today);
  if (plan.range || plan.calendar) return buildMonthlySpec(plan, provider, today);
  if (plan.metrics[0].groupBy && plan.metrics[0].groupBy !== "category") return buildSharedDimensionSpec(plan, provider, today);
  const rows = computedRows(plan, provider, today).map((row) => ({ ...row, value: Number(row.value) }));
  if (plan.view === "pie" && (rows.some((row) => row.value < 0) || rows.reduce((sum, row) => sum + row.value, 0) <= 0)) throw new Error("La tarta requiere importes no negativos y un total positivo.");
  if (rows.some((row) => !row.records)) throw new Error("Una de las medidas no tiene registros en el mismo mes; no se sustituyó por otro período.");
  const ratioPlan = plan.derived?.kind === "ratioPercent" ? plan.derived : undefined;
  const numerator = ratioPlan ? rows[ratioPlan.numerator] : null;
  const denominator = ratioPlan ? rows[ratioPlan.denominator] : null;
  if (denominator && denominator.value === 0) throw new Error("El denominador es cero; no existe un porcentaje verificable.");
  const evidence = ratioPlan ? rows.map((row, index) => ({ ...row, role: index === ratioPlan.numerator ? "Numerador" : "Denominador" })) : rows;
  const showChart = plan.view !== "table" && (!plan.derived || /grafic|barras?|visualiza/.test(normalizeErpQuestion(intent)));
  const composition = plan.view === "pie";
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const chartRows = composition && rows.length > 12
    ? (() => {
      const ranked = [...rows].sort((left, right) => right.value - left.value);
      const visible = ranked.slice(0, 11).map(({ name, value }) => ({ name, value }));
      const remaining = ranked.slice(11);
      return [...visible, { name: `Otros (${remaining.length} categorías)`, value: remaining.reduce((sum, row) => sum + row.value, 0) }];
    })()
    : rows;
  const chartDescription = rows.length > 12
    ? `Gastos operativos y nómina del mismo mes · ${rows.length} categorías; los rubros restantes se agrupan en “Otros” · detalle completo en la tabla · datos simulados`
    : "Gastos operativos y nómina del mismo mes · categorías sin duplicar · datos simulados";
  const month = plan.month;
  const element = (type: string, props: Record<string, unknown>): DashboardElement => ({ type, props, children: [] });
  return { root: "root", state: { multiBusiness: { plan, source: "demo", today } }, elements: {
    root: { type: "AnalysisGrid", props: { title: plan.title, subtitle: `${month} · importes en RD$ de fuentes distintas · datos simulados`, periodLabel: month }, children: [...(plan.derived ? ["ratio"] : []), ...(showChart ? ["chart"] : []), "records"] },
    ...(numerator && denominator ? { ratio: element("MetricCard", { label: `${numerator.name} como proporción de ${denominator.name.toLowerCase()}`, value: `${(numerator.value / denominator.value * 100).toFixed(2)}%`, tone: "neutral", helper: `${new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(numerator.value)} ÷ ${new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(denominator.value)} × 100`, span: "wide" }) } : {}),
    ...(showChart ? { chart: composition ? element("PieChartCard", { title: "Composición de los costos solicitados", description: chartDescription, data: chartRows, nameKey: "name", valueKey: "value", chartStyle: plan.chartStyle, format: "dop", unitLabel: "Total de costos seleccionados", span: "wide" }) : element("BarChartCard", { title: "Comparación entre áreas", description: "Mismo mes y moneda; cada barra conserva su definición contable. No son partes de un único total.", data: rows, xKey: "name", series: [{ key: "value", label: "Importe", format: "dop" }], format: "dop", horizontal: true, span: "wide" }) } : {}),
    records: element("DataTable", { title: "Base de cada medida", description: "Origen, definición y número de registros usados para cada importe", data: composition ? evidence.map((row) => ({ ...row, share: row.value / total * 100 })) : evidence, columns: [...(plan.derived ? [{ key: "role", label: "Fórmula" }] : []), { key: "name", label: "Medida" }, { key: "value", label: "Importe", format: "dop" }, ...(composition ? [{ key: "share", label: "% del total seleccionado", format: "percent" }] : []), { key: "basis", label: "Base de cálculo" }, { key: "records", label: "Registros" }, { key: "module", label: "Módulo" }], currency: "DOP", ...(composition ? { total } : {}), span: "wide" }),
  } };
}

/** Apply the canvas month to a single-month cross-module plan only when its dates align exactly. */
export function applyMultiBusinessContextPeriod(plan: MultiBusinessPlan, intent: string, context?: BusinessContextPeriod): MultiBusinessPlan {
  if (!context || hasExplicitBusinessTimeScope(intent) || plan.range || plan.calendar) return plan;
  const month = fullCalendarMonthFromContext(context);
  return month ? { ...plan, month } : plan;
}

export function multiBusinessContextPeriodIssue(plan: MultiBusinessPlan, intent: string, context?: BusinessContextPeriod): string | null {
  if (!context || hasExplicitBusinessTimeScope(intent) || plan.range || plan.calendar || fullCalendarMonthFromContext(context)) return null;
  const monthlySources = new Set<ErpCollection>(["payrollRuns", "payrollCostLines", "payrollCostAllocations", "payrollTaxPayments"]);
  return plan.metrics.some((metric) => monthlySources.has(metric.source))
    ? "La nómina de muestra solo tiene detalle mensual y no se puede prorratear honestamente a esos días. Elige un mes calendario completo o pide por separado los gastos del rango y la nómina mensual."
    : null;
}

export function buildContextualMultiBusinessSpec(plan: MultiBusinessPlan, intent: string, context?: BusinessContextPeriod, provider: ErpReadProvider = demoErpProvider, today = demoToday): DashboardSpec {
  return buildMultiBusinessSpec(applyMultiBusinessContextPeriod(plan, intent, context), intent, provider, today);
}

export function multiBusinessFidelityIssue(intent: string, spec: DashboardSpec, provider: ErpReadProvider = demoErpProvider): string | null | undefined {
  if (!isMultiBusinessQuestion(intent)) return undefined;
  const marker = spec.state?.multiBusiness as { plan?: MultiBusinessPlan; today?: string } | undefined;
  if (!marker?.plan) return "La vista no compara las medidas de los módulos solicitados.";
  const issue = validateMultiBusinessPlan(marker.plan, intent, provider);
  if (issue) return issue;
  try {
    const expected = buildMultiBusinessSpec(marker.plan, intent, provider, marker.today ?? demoToday);
    return JSON.stringify(spec.elements) === JSON.stringify(expected.elements) ? null : "Los importes o el gráfico no coinciden con los registros de cada módulo.";
  } catch {
    return "Faltan registros comparables para una de las medidas solicitadas.";
  }
}
