import { demoErpProvider, demoToday, type ErpCollection, type ErpReadProvider, type ErpRecord } from "@/lib/erp/demo";
import { erpFields } from "@/lib/erp/query";
import { isPieChartQuestion, normalizeErpQuestion, requestedPieChartStyle } from "@/lib/erp/question-language";
import { discoverBusinessSources, isAttendanceAbsenceQuestion, isLateArrivalQuestion, isMonthlyPayrollDepartmentQuestion, isMonthlyPayrollTaxPaymentTrend, isPayrollCostBreakdownQuestion, payrollCostDetailCategory, requestedBusinessDimensions, requestedBusinessTimeGrain, requestedPayrollComponentCategories, type BusinessTimeGrain } from "@/lib/erp/source-discovery";
import type { DashboardElement, DashboardSpec } from "@/types/analytics";
import { requestedMatrixView } from "@/lib/erp/source-discovery";
import { compareBusinessRows, requestedBusinessOrder, requestedOrderMode, type BusinessOrder } from "@/lib/erp/business-order";
import { isMeasureRatioQuestion, measureRatioRequestIssue } from "@/lib/erp/measure-ratio";
import { isMeasureDifferenceQuestion, measureDifferenceRequestIssue } from "@/lib/erp/measure-difference";
import { buildRowProductSpec, isInventoryValueQuestion, rowProductRequestIssue, validateRowProduct } from "@/lib/erp/row-product";
import { calculateSalesFinancials, grossMarginDisclosure, grossMarginRequestIssue, isGrossMarginPercentage, isGrossMarginQuestion, resolveSalesProfitabilityPlan, salesFinancialFields } from "./sales-financials";
import { accountingPieRequestIssue, accountingRatioPartition, assertAccountingPartitionRecords } from "./ratio-partition";
import { requestedScatterView } from "./scatter";
import { explicitMeasureRequestIssue, resolveExplicitMeasures } from "./measure-intent";
import { assertRelatedGroupIdentity, businessFields, enrichBusinessRows, relatedFields, relationships, requestedRelationships, validateRelationships, type RelationshipId } from "./relationships";

export type BusinessPlan = {
  source: ErpCollection;
  relations?: RelationshipId[];
  period: "today" | "yesterday" | "thisMonth" | "previousMonth" | "all";
  dateRange?: { from: string; to: string };
  timeRange?: { from: string; to: string };
  month?: string;
  measures: { field: string; label: string; as?: string; filters?: BusinessFilter[]; aggregation?: "sum" | "average" | "min" | "max" | "distinctCount"; axis?: "left" | "right" }[];
  derived?: { kind: "ratioPercent" | "difference" | "rowProduct"; numerator: string; denominator: string; label: string };
  accountingBalance?: "periodMovements";
  filters?: BusinessFilter[];
  groupBy?: string;
  seriesBy?: string;
  timeGrain?: BusinessTimeGrain;
  comparePreviousMonth?: boolean;
  orderBy?: BusinessOrder;
  view: "summary" | "bar" | "pie" | "line" | "table" | "matrix" | "heatmap" | "scatter";
  chartStyle?: "donut";
  limit: number;
  title: string;
};

export type BusinessFilter = { field: string; op?: "eq" | "lt" | "lte" | "gt" | "gte"; value: string | number };
export const businessMeasureKey = (measure: BusinessPlan["measures"][number]) => measure.as ?? measure.field;
export function matchesBusinessFilters(row: ErpRecord, filters: readonly BusinessFilter[] = []): boolean {
  return filters.every((filter) => {
    const value = row[filter.field];
    if (value === undefined) return false;
    if (filter.op === "lt") return value < filter.value;
    if (filter.op === "lte") return value <= filter.value;
    if (filter.op === "gt") return value > filter.value;
    if (filter.op === "gte") return value >= filter.value;
    return value === filter.value;
  });
}

const dateFields: Partial<Record<ErpCollection, string>> = {
  purchaseOrders: "date", purchaseLines: "date", salesOrders: "date", salesLines: "date", vendorBills: "date", customerInvoices: "date",
  creditNotes: "date", posTickets: "date", expenseEntries: "date", journalEntries: "date", payrollRuns: "period", payrollCostLines: "period", payrollCostAllocations: "period", payrollTaxPayments: "date", attendance: "date",
};
const normal = normalizeErpQuestion;
const money = (value: number) => new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(value);
const number = (value: number) => new Intl.NumberFormat("es-DO", { maximumFractionDigits: 2 }).format(value);
const moneyFields = new Set(["amount", "appliedAmount", "remainingAmount", "subtotal", "gross", "deductions", "net", "employerCost", "employerTaxes", "tssEmployer", "infotepEmployer", "debit", "credit", "unitCost", "unitPrice", ...salesFinancialFields, ...Object.values(relationships).flatMap((relation) => Object.entries(relation.fields).filter(([, field]) => field.monetary).map(([key]) => key))]);
const groupLabels: Record<string, string> = { customer: "cliente", supplier: "proveedor", product: "producto", warehouse: "almacén", productId: "SKU", purchaseOrderId: "orden de compra", id: "Referencia", account: "cuenta", category: "categoría", date: "día", period: "mes", type: "tipo de impuesto", paymentMethod: "método de pago", status: "estado", department: "departamento", cashier: "cajera", register: "caja", salesperson: "vendedor" };
const demoNow = new Date(`${demoToday}T15:40:00-04:00`);
const timeLabels: Record<BusinessTimeGrain, string> = { day: "día", week: "semana (inicio lunes)", month: "mes", quarter: "trimestre", year: "año" };
const timeDimensions: Record<BusinessTimeGrain, string> = { day: "date", week: "week", month: "period", quarter: "quarter", year: "year" };
export const businessPlanDimensions = (plan: BusinessPlan) => [plan.groupBy, plan.seriesBy].filter(Boolean).map((field) => plan.timeGrain && ["date", "period"].includes(field!) ? timeDimensions[plan.timeGrain] : field === "stockWarehouse" ? "warehouse" : ["orderStatus", "invoiceStatus", "stockStatus"].includes(field!) ? "status" : field);

/** Calendar buckets retain the source's precision; a monthly record cannot become a daily one. */
function timeBucket(value: unknown, grain: BusinessTimeGrain): string {
  const text = String(value ?? "");
  if (!/^\d{4}-(?:0[1-9]|1[0-2])(?:-\d{2})?$/.test(text)) throw new Error("El registro no contiene una fecha válida para la agrupación temporal.");
  const [year, month] = text.split("-").map(Number);
  if (grain === "year") return String(year);
  if (grain === "quarter") return `${year}-T${Math.ceil(month / 3)}`;
  if (grain === "month") return text.slice(0, 7);
  if (text.length !== 10 || !Number.isFinite(Date.parse(`${text}T12:00:00Z`)) || new Date(`${text}T12:00:00Z`).toISOString().slice(0, 10) !== text) throw new Error("La fecha no tiene precisión diaria válida.");
  if (grain === "day") return text;
  const date = new Date(`${text}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}
const sourceLabels: Partial<Record<ErpCollection, string>> = { customerInvoices: "facturas emitidas", creditNotes: "notas de crédito", posTickets: "tickets POS", expenseEntries: "gastos registrados", journalEntries: "asientos del libro diario", salesOrders: "órdenes de venta", purchaseOrders: "órdenes de compra", purchaseLines: "líneas de compra", salesLines: "líneas de venta", payroll: "empleados de la nómina", payrollRuns: "nóminas cerradas", payrollCostLines: "componentes del costo de nómina", payrollCostAllocations: "asignaciones departamentales simuladas de nómina", attendance: "marcaciones de asistencia", stock: "productos en inventario" };
const node = (type: string, props: Record<string, unknown>): DashboardElement => ({ type, props, children: [] });
const previousMonth = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
};
const yesterday = (today: string) => new Date(new Date(`${today}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
const periodValue = (period: BusinessPlan["period"], today: string) => period === "today" ? today : period === "yesterday" ? yesterday(today) : period === "previousMonth" ? previousMonth(today.slice(0, 7)) : today.slice(0, 7);
const periodLabel = (period: BusinessPlan["period"], today: string) => period === "today" ? `Hoy · ${today}` : period === "yesterday" ? `Ayer · ${yesterday(today)}` : period === "previousMonth" ? `Mes anterior · ${previousMonth(today.slice(0, 7))}` : period === "thisMonth" ? `Mes actual · ${today.slice(0, 7)}` : "Todos los registros disponibles";
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const minusDays = (today: string, days: number) => isoDay(new Date(new Date(`${today}T12:00:00Z`).getTime() - days * 86_400_000));
const dominicanTimeRange = (range: NonNullable<BusinessPlan["timeRange"]>) => {
  const format = (value: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
  const from = format(range.from);
  const to = format(range.to);
  return `${from.slice(0, 10) === to.slice(0, 10) ? "" : `${from.slice(0, 10)} `}${from.slice(11)}–${from.slice(0, 10) === to.slice(0, 10) ? "" : `${to.slice(0, 10)} `}${to.slice(11)} hora RD`;
};

export function requestedDateRange(intent: string, today = demoToday): BusinessPlan["dateRange"] | undefined {
  const text = normal(intent);
  const dates = [...text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((match) => match[1]);
  if (dates.length === 2 && dates[0] <= dates[1]) return { from: dates[0], to: dates[1] };
  if (dates.length === 1) return { from: dates[0], to: dates[0] };
  const months: Record<string, number> = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  const monthNames = Object.keys(months).join("|");
  const daySpan = text.match(new RegExp(`\\bdel\\s+(\\d{1,2})\\s+al\\s+(\\d{1,2})\\s+de\\s+(${monthNames})\\s+(?:de\\s+)?(20\\d{2})\\b`));
  if (daySpan) {
    const [, start, end, monthName, year] = daySpan;
    const month = months[monthName];
    const last = new Date(Date.UTC(Number(year), month, 0)).getUTCDate();
    if (Number(start) >= 1 && Number(end) <= last && Number(start) <= Number(end)) return { from: `${year}-${String(month).padStart(2, "0")}-${String(start).padStart(2, "0")}`, to: `${year}-${String(month).padStart(2, "0")}-${String(end).padStart(2, "0")}` };
  }
  const namedMonth = text.match(new RegExp(`\\b(${monthNames})\\s+(?:de\\s+)?(20\\d{2})\\b`));
  if (namedMonth) {
    const month = months[namedMonth[1]];
    const last = new Date(Date.UTC(Number(namedMonth[2]), month, 0)).getUTCDate();
    return { from: `${namedMonth[2]}-${String(month).padStart(2, "0")}-01`, to: `${namedMonth[2]}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
  }
  const monthOnly = text.match(new RegExp(`\\b(${monthNames})\\b`));
  if (monthOnly) {
    const year = today.slice(0, 4);
    const month = months[monthOnly[1]];
    const last = new Date(Date.UTC(Number(year), month, 0)).getUTCDate();
    return { from: `${year}-${String(month).padStart(2, "0")}-01`, to: `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
  }
  const latestMonths = text.match(/\bultimos?\s+(\d{1,3})\s+mes(?:es)?\b/);
  if (latestMonths) {
    const count = Number(latestMonths[1]);
    if (count < 1 || count > 120) return undefined;
    const [year, month] = today.slice(0, 7).split("-").map(Number);
    const from = new Date(Date.UTC(year, month - count, 1)).toISOString().slice(0, 10);
    return { from, to: today };
  }
  const latestDays = text.match(/\bultimos?\s+(\d{1,3})\s+dias?\b/);
  if (latestDays) {
    const days = Number(latestDays[1]);
    if (days < 1 || days > 366) return undefined;
    return { from: minusDays(today, days - 1), to: today };
  }
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const currentMonday = minusDays(today, (weekday + 6) % 7);
  if (/\besta semana\b/.test(text)) return { from: currentMonday, to: today };
  if (/\bsemana pasada\b/.test(text)) return { from: minusDays(currentMonday, 7), to: minusDays(currentMonday, 1) };
  if (/\b(?:este ano|ano actual)\b/.test(text)) return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (/\b(?:este trimestre|trimestre actual)\b/.test(text)) {
    const month = Number(today.slice(5, 7));
    return { from: `${today.slice(0, 4)}-${String(Math.floor((month - 1) / 3) * 3 + 1).padStart(2, "0")}-01`, to: today };
  }
  return undefined;
}

export function requestedFullMonth(intent: string): string | undefined {
  const range = requestedDateRange(intent);
  if (!range) return undefined;
  const month = range.from.slice(0, 7);
  const [year, number] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return range.from === `${month}-01` && range.to === `${month}-${String(lastDay).padStart(2, "0")}` ? month : undefined;
}

export function requestedTimeRange(intent: string, now = demoNow): BusinessPlan["timeRange"] | undefined {
  const text = normal(intent);
  const match = text.match(/\bultimas?\s+(\d{1,2})?\s*horas?\b/);
  if (!match) return undefined;
  const hours = Number(match[1] ?? 1);
  if (hours < 1 || hours > 24) return undefined;
  const end = Math.floor(now.getTime() / 60_000) * 60_000;
  return { from: new Date(end - hours * 3_600_000).toISOString(), to: new Date(end).toISOString() };
}

export type BusinessContextPeriod = { from: string; to: string; label?: string };

function isIsoDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T12:00:00Z`))
    && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

export function hasExplicitBusinessTimeScope(intent: string): boolean {
  const text = normal(intent);
  return Boolean(requestedDateRange(intent) || requestedTimeRange(intent)
    || /\b(?:hoy|ayer|este mes|mes actual|mes anterior|mes pasado|esta semana|semana pasada|este trimestre|trimestre actual|este ano|ano actual|todos? los registros|todo el historico|historico completo)\b/.test(text)
    || /\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(text));
}

export function fullCalendarMonthFromContext(context?: BusinessContextPeriod): string | undefined {
  if (!context || !isIsoDay(context.from) || !isIsoDay(context.to) || context.from > context.to) return undefined;
  const month = context.from.slice(0, 7);
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return context.from === `${month}-01` && context.to === `${month}-${String(lastDay).padStart(2, "0")}` ? month : undefined;
}

/**
 * Inherit the canvas date selection only when the request itself has no time scope.
 * Day-level ERP sources can honor arbitrary ranges; monthly sources only accept an
 * exact calendar month so we never imply day-level precision for monthly aggregates.
 */
export function applyBusinessContextPeriod(plan: BusinessPlan, intent: string, context?: BusinessContextPeriod): BusinessPlan {
  if (!context || hasExplicitBusinessTimeScope(intent) || !isIsoDay(context.from) || !isIsoDay(context.to) || context.from > context.to) return plan;
  const dateField = dateFields[plan.source];
  if (dateField === "date") {
    return { ...plan, period: "all", dateRange: { from: context.from, to: context.to }, month: undefined, timeRange: undefined };
  }
  if (dateField === "period") {
    const month = fullCalendarMonthFromContext(context);
    if (!month) return plan;
    return { ...plan, period: "all", month, dateRange: undefined, timeRange: undefined };
  }
  return plan;
}

/** Fast plans for common wording; the executor and renderer below are shared with generated plans. */
export function planBusinessQuestion(intent: string): BusinessPlan | null {
  const requestedRelations = requestedRelationships(intent);
  const normalizedIntent = normal(intent);
  if (requestedRelations.includes("sales-stock")
    && /\b(?:tabla|lista|listado)\b/.test(normalizedIntent)
    && /productos?|articulos?/.test(normalizedIntent)
    && /unidades?|cantidad/.test(normalizedIntent)
    && /stock|existencias|inventario/.test(normalizedIntent)) {
    const period = /\bhoy\b/.test(normalizedIntent) ? "today" : /\bayer\b/.test(normalizedIntent) ? "yesterday" : /mes anterior|mes pasado/.test(normalizedIntent) ? "previousMonth" : /este mes|mes actual/.test(normalizedIntent) ? "thisMonth" : "all";
    return {
      source: "salesLines",
      relations: ["sales-stock"],
      period,
      ...(requestedDateRange(intent) ? { dateRange: requestedDateRange(intent) } : {}),
      groupBy: "product",
      measures: [
        { field: "quantity", label: "Unidades vendidas", aggregation: "sum" },
        { field: "stockAvailable", label: "Existencias actuales", aggregation: "max" },
      ],
      ...( /sin stock|agotad|sin existencias/.test(normalizedIntent) ? { filters: [{ field: "stockAvailable", op: "eq" as const, value: 0 }] } : {}),
      view: "table",
      limit: 30,
      title: "Ventas y existencias actuales por producto",
    };
  }
  if (requestedRelations.length) return null;
  if (requestedScatterView(intent)) {
    const text = normal(intent);
    const dateRange = requestedDateRange(intent);
    const unsupportedInterval = /\b(?:esta semana|semana pasada|ultimos? \d+ dias|ano (?:actual|pasado)|este trimestre)\b/.test(text) && !dateRange;
    if (isGrossMarginQuestion(intent) && !isGrossMarginPercentage(intent) && /unidades|cantidad|volumen/.test(text) && /\b(?:utilidad|ganancia)\b/.test(text) && /productos?|articulos?/.test(text) && !requestedBusinessTimeGrain(intent) && !unsupportedInterval) {
      const period = /\bhoy\b/.test(text) ? "today" : /\bayer\b/.test(text) ? "yesterday" : /mes anterior|mes pasado/.test(text) ? "previousMonth" : /este mes|mes actual/.test(text) ? "thisMonth" : "all";
      return resolveSalesProfitabilityPlan({ source: "salesLines", period, ...(dateRange ? { dateRange } : {}), groupBy: "product", measures: [
        { field: "quantity", label: "Unidades vendidas", aggregation: "sum" },
        { field: "grossProfit", label: "Utilidad bruta", aggregation: "sum" },
      ], view: "scatter", limit: 30, title: "Unidades y utilidad bruta por producto" }, intent);
    }
    return null;
  }
  if (isMeasureRatioQuestion(intent) || isMeasureDifferenceQuestion(intent) || isInventoryValueQuestion(intent) || isGrossMarginQuestion(intent)) return null;
  const mode = requestedOrderMode(intent);
  // Existing prepared plans cover descending rankings and recency, not inverse selections.
  if (mode === "lowest" || mode === "earliest") return null;
  const plan = preparedBusinessQuestion(intent);
  if (!plan) return null;
  const chartStyle = plan.view === "pie" ? requestedPieChartStyle(intent) : undefined;
  const styledPlan = resolveExplicitMeasures(chartStyle ? { ...plan, chartStyle } : plan, intent);
  const orderBy = requestedBusinessOrder(intent, styledPlan);
  return orderBy ? { ...styledPlan, orderBy } : styledPlan;
}

function preparedBusinessQuestion(intent: string): BusinessPlan | null {
  if (requestedMatrixView(intent) && requestedBusinessDimensions(intent).length !== 2) return null;
  const text = normal(intent);
  const requestedGrain = requestedBusinessTimeGrain(intent);
  const sources = discoverBusinessSources(intent);
  if (sources.length === 1 && sources[0] === "journalEntries" && /balance de comprobacion|trial balance|saldos? (?:deudores?|acreedores?)/.test(text)) {
    const composed = planCompositionalQuestion(intent);
    if (!composed) return null;
    return {
      ...composed,
      groupBy: "account",
      measures: [{ field: "debit", label: "Débitos" }, { field: "credit", label: "Créditos" }],
      accountingBalance: "periodMovements",
      view: "table",
      title: "Balance por cuenta · movimiento neto",
    };
  }
  if (isMonthlyPayrollTaxPaymentTrend(intent)) return {
    source: "payrollTaxPayments", period: "all",
    ...(requestedDateRange(intent) ? { dateRange: requestedDateRange(intent) } : {}),
    measures: [{ field: "amount", label: "Pago patronal" }],
    groupBy: "date", timeGrain: "month", seriesBy: "type", view: "line", limit: 30,
    title: "Pagos patronales de TSS e INFOTEP por mes",
  };
  const supportsGrain = (source: (typeof sources)[number]) => dateFields[source] === "date"
    || dateFields[source] === "period" && ["month", "quarter", "year"].includes(requestedGrain ?? "");
  if (requestedGrain && (!sources.length || sources.some((source) => !supportsGrain(source)))) return null;
  const requestedDimensions = requestedBusinessDimensions(intent);
  if (isLateArrivalQuestion(intent) && /tabla|lista|nombre|departamento/.test(text) && requestedDimensions.includes("employee") && requestedDimensions.includes("department")) return {
    source: "attendance", period: /\bhoy\b/.test(text) ? "today" : /\bayer\b/.test(text) ? "yesterday" : /este mes|mes actual/.test(text) ? "thisMonth" : "all",
    measures: [{ field: "count", label: "Llegadas tarde" }], filters: [{ field: "status", value: "Tardanza" }],
    groupBy: "employee", seriesBy: "department", view: "table", limit: 30, title: "Llegadas tarde por empleado y departamento",
  };
  if (sources.length === 1 && sources[0] === "purchaseLines" && /lineas? de (?:ordenes? de )?compras?/.test(text)) {
    const limit = Number(text.match(/\b(?:top|ultim[oa]s?|primer[oa]s?)\s+(\d{1,2})\s+lineas? de compras?\b/)?.[1] ?? 30);
    return {
      source: "purchaseLines", period: "all",
      measures: [
        { field: "quantity", label: "Cantidad comprada", aggregation: "sum" },
        { field: "unitPrice", label: "Costo unitario", aggregation: "average" },
      ],
      view: "table", limit, title: "Líneas recientes de compra",
    };
  }
  if (requestedDimensions.length === 1 && ["highest", "lowest"].includes(requestedOrderMode(intent) ?? "") && sources.length === 1) return planCompositionalQuestion(intent);
  if (sources.length === 1 && sources[0] === "journalEntries" && requestedDimensions.includes("account")) return planCompositionalQuestion(intent);
  if (requestedDimensions.length > 1) {
    if (requestedMatrixView(intent) || requestedDimensions.length === 2 && /\b(?:tabla|lista|listado)\b/.test(text)) return planCompositionalQuestion(intent);
    return null;
  }
  if (/ventas?|vend/.test(text) && /vendedor(?:es)?|vendedora(?:s)?|representantes? comerciales?|ejecutivos? de cuenta/.test(text)) return {
    source: "salesOrders", period: /\bhoy\b/.test(text) ? "today" : /\bayer\b/.test(text) ? "yesterday" : /este mes|mes actual/.test(text) ? "thisMonth" : /mes anterior|mes pasado/.test(text) ? "previousMonth" : "all",
    measures: [{ field: "amount", label: "Importe de órdenes de venta" }], groupBy: "salesperson",
    view: isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar",
    limit: Math.min(30, Math.max(1, Number(text.match(/\b(?:top|primer[oa]s?)\s+(\d{1,2})\s+(?:vendedor(?:es)?|vendedora(?:s)?)\b/)?.[1] ?? 30))), title: "Órdenes de venta por vendedor",
  };
  if (isMonthlyPayrollDepartmentQuestion(intent)) {
    const components = requestedPayrollComponentCategories(intent);
    const month = requestedFullMonth(intent);
    const period = month ? "all" as const : /mes anterior|mes pasado/.test(text) ? "previousMonth" as const : "thisMonth" as const;
    if (components.length < 2 || !/\b(?:tabla|lista|listado)\b/.test(text)) {
      if (/\bnet[oa]\b|\bbrut[oa]\b/.test(text)) {
        const net = /\bnet[oa]\b/.test(text);
        const view = isPieChartQuestion(intent) || /distribu|porcent|participacion|repart/.test(text) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar";
        return { source: "payroll", period: "all", measures: [{ field: net ? "net" : "gross", label: net ? "Nómina neta" : "Nómina bruta" }], groupBy: "department", view, limit: 30, title: `${net ? "Nómina neta" : "Nómina bruta"} por departamento` };
      }
      if (/evolucion|tendencia|mes a mes|por mes|trimestr|anual/.test(text) || requestedDateRange(intent) && !month) return null;
      if (components.length > 1) return null;
      return {
        source: "payrollCostAllocations", period, ...(month ? { month } : {}),
        measures: [{ field: "amount", label: components[0] ?? (/\bbrut[oa]\b/.test(text) ? "Nómina bruta" : "Costo de nómina") }],
        ...(components.length === 1 ? { filters: [{ field: "category", value: components[0] }] } : /\bbrut[oa]\b/.test(text) ? { filters: [{ field: "basis", value: "Remuneración bruta" }] } : {}),
        groupBy: "department", view: isPieChartQuestion(intent) || /distribu|porcent|participacion|repart/.test(text) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar",
        limit: 30, title: "Costo de nómina por departamento",
      };
    }
    return {
      source: "payrollCostAllocations", period, ...(month ? { month } : {}),
      measures: components.map((category) => ({ field: "amount", as: `payroll_${category.toLowerCase().replaceAll(" ", "_")}`, label: category, filters: [{ field: "category", value: category }] })),
      groupBy: "department", view: "table", limit: 30, title: "Componentes de nómina por departamento",
    };
  }
  if (isPayrollCostBreakdownQuestion(intent)) return {
    source: "payrollCostLines", period: /mes anterior|mes pasado/.test(text) ? "previousMonth" : "thisMonth",
    measures: [{ field: "amount", label: "Costo empresa de nómina" }], groupBy: "category",
    view: isPieChartQuestion(intent) || /porcent|distribu|participacion|repart/.test(text) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar",
    limit: 20, title: "Composición del costo de nómina",
  };
  const payrollCategory = payrollCostDetailCategory(intent);
  if (payrollCategory && !isPieChartQuestion(intent)) return {
    source: "payrollCostLines", period: /mes anterior|mes pasado/.test(text) ? "previousMonth" : /tendencia|evolucion|por meses|mes a mes/.test(text) ? "all" : "thisMonth",
    measures: [{ field: "amount", label: payrollCategory }], filters: [{ field: "category", value: payrollCategory }],
    ...(/tendencia|evolucion|por meses|mes a mes/.test(text) ? { groupBy: "period" } : {}),
    view: /tendencia|evolucion|por meses|mes a mes/.test(text) ? "line" : "summary", limit: 12,
    title: `${payrollCategory} de nómina`,
  };
  const timeRange = requestedTimeRange(intent);
  if (timeRange && /ventas?|cobros?|tickets?|punto de venta|\bpos\b/.test(text)) {
    const cashierBreakdown = /cajer[oa]s?/.test(text);
    return {
      source: "posTickets", period: "all", timeRange, measures: [{ field: "amount", label: "Ventas POS cobradas" }],
      ...(cashierBreakdown ? { groupBy: "cashier" } : {}),
      view: cashierBreakdown ? (isPieChartQuestion(intent) ? "pie" : /tabla|lista|nombres?/.test(text) ? "table" : "bar") : "summary",
      limit: 30, title: cashierBreakdown ? "Ventas POS por cajera en la última hora" : "Ventas cobradas en la última hora",
    };
  }
  if (/cajer[oa]s?/.test(text) && /factur|vend|ventas?|cobr|ingres/.test(text)) return {
    source: "posTickets", period: /\bhoy\b/.test(text) ? "today" : /\bayer\b/.test(text) ? "yesterday" : /este mes|mes actual/.test(text) ? "thisMonth" : /mes anterior|mes pasado/.test(text) ? "previousMonth" : "all", measures: [{ field: "amount", label: "Cobrado en POS" }], groupBy: "cashier",
    view: isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar",
    limit: 20, title: "Cobros de punto de venta por cajera",
  };
  if (sources[0] === "posTickets" && requestedDimensions.includes("register") && /(?:\bpor|\bcada)\b/.test(text)) {
    const composed = planCompositionalQuestion(intent);
    if (composed) return composed;
  }
  if (/\b(?:promedio|media|average|unicos?|distintos?|diferentes?|unique)\b/.test(text) || requestedDateRange(intent)) return planCompositionalQuestion(intent);
  if (/pagadas?|pagaron/.test(text) && /\bhoy\b|\bayer\b/.test(text)) return null;
  if (/cuentas? por cobrar/.test(text) && /cuentas? por pagar/.test(text) && /vs|versus|compara|comparacion/.test(text)) return null;
  const requestedPeriod = /\bhoy\b/.test(text) ? "today" as const : /\bayer\b/.test(text) ? "yesterday" as const : /este mes|mes actual/.test(text) ? "thisMonth" as const : "all" as const;
  const explicitChart = /grafic/.test(text) || isPieChartQuestion(intent);
  const invoiceGrouping = /por clientes?/.test(text) ? "customer" as const : /por proveedores?/.test(text) ? "supplier" as const : /por (?:fecha|d[ií]a)/.test(text) ? "date" as const : undefined;
  const invoiceView = isPieChartQuestion(intent) ? "pie" as const : /lineas?|tendencia|evolucion/.test(text) ? "line" as const : "bar" as const;
  if (/facturas?/.test(text) && explicitChart && invoiceView === "line" && invoiceGrouping !== "date") return null;
  if (/gastos?|egresos?/.test(text) && /categor[ií]a|tipo|concepto/.test(text)) return {
    source: "expenseEntries", period: /hoy/.test(text) ? "today" : /ayer/.test(text) ? "yesterday" : "thisMonth",
    measures: [{ field: "amount", label: "Gastos registrados" }], groupBy: "category", view: isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar", limit: 20, title: "Gastos por categoría",
  };
  if (/tardanzas?|llegadas? tarde/.test(text) && /departamento|[aá]rea/.test(text)) return {
    source: "attendance", period: "all", measures: [{ field: "count", label: "Tardanzas" }], filters: [{ field: "status", value: "Tardanza" }], groupBy: "department", view: /tabla|lista/.test(text) ? "table" : "bar", limit: 20, title: "Tardanzas por departamento",
  };
  if (/nomina|salarios?|sueldos?/.test(text) && /departamentos?/.test(text) && !/crecim|variacion|aumento|disminucion|\bhoy\b|\bayer\b/.test(text)) {
    const net = /net[oa]/.test(text);
    const share = /porcent|participacion|del total|distribucion|repart/.test(text);
    const view = isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : /barras?/.test(text) ? "bar" : share ? "pie" : "bar";
    return { source: "payroll", period: "all", measures: [{ field: net ? "net" : "gross", label: net ? "Nómina neta" : "Nómina bruta" }], groupBy: "department", view, limit: 30, title: `${share ? "Participación de la " : ""}${net ? "nómina neta" : "nómina bruta"} por departamento` };
  }
  if (/productos?|inventario|stock/.test(text) && /sin stock|agotad|sin existencias?/.test(text) && /por almac[eé]n/.test(text)) return {
    source: "stock", period: "all", measures: [{ field: "count", label: "Productos sin stock" }], filters: [{ field: "available", value: 0 }], groupBy: "warehouse", view: isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar", limit: 20, title: "Productos sin stock por almacén",
  };
  if (/facturas?|cuentas? por pagar/.test(text) && /proveedores?|compras?|por pagar/.test(text) && /vencid|atrasad|pendient|por pagar|pagadas?/.test(text) && !(explicitChart && !invoiceGrouping)) {
    const overdue = /vencid|atrasad/.test(text);
    const paid = /pagadas?/.test(text) && !/por pagar/.test(text);
    return { source: "vendorBills", period: requestedPeriod, measures: [{ field: "amount", label: paid ? "Facturas pagadas" : overdue ? "Importe vencido" : "Saldo por pagar" }], filters: [{ field: "status", value: paid ? "Pagada" : "Pendiente" }, ...(overdue ? [{ field: "due", op: "lt" as const, value: demoToday }] : [])], ...(invoiceGrouping ? { groupBy: invoiceGrouping } : {}), view: explicitChart ? invoiceView : "table", limit: 30, title: paid ? "Facturas de proveedores pagadas" : overdue ? "Facturas de proveedores vencidas" : "Cuentas por pagar" };
  }
  if (/facturas?.*pagadas?/.test(text) && !/proveedores?|compras?/.test(text) && !(explicitChart && !invoiceGrouping)) return {
    source: "customerInvoices", period: requestedPeriod, measures: [{ field: "amount", label: "Facturas pagadas" }], filters: [{ field: "status", value: "Pagada" }], ...(invoiceGrouping ? { groupBy: invoiceGrouping } : {}), view: explicitChart ? invoiceView : "table", limit: 30, title: "Facturas de clientes pagadas",
  };
  if (/facturas?|cuentas? por cobrar|clientes?/.test(text) && /vencid|atrasad|moros/.test(text) && !/proveedor|compras?|por pagar/.test(text) && !(explicitChart && !invoiceGrouping)) return {
    source: "customerInvoices", period: "all", measures: [{ field: "amount", label: "Importe vencido" }], filters: [{ field: "status", value: "Por cobrar" }, { field: "due", op: "lt", value: demoToday }], ...(invoiceGrouping ? { groupBy: invoiceGrouping } : {}), view: explicitChart ? invoiceView : "table", limit: 30, title: "Facturas de clientes vencidas",
  };
  if (/cuentas? por cobrar|facturas? pendientes? de clientes?|facturas? por cobrar/.test(text) && !/proveedor|compras?|por pagar|grafic|por cliente/.test(text) && !isPieChartQuestion(intent)) return {
    source: "customerInvoices", period: "all", measures: [{ field: "amount", label: "Saldo por cobrar" }], filters: [{ field: "status", value: "Por cobrar" }], view: "table", limit: 30, title: "Cuentas por cobrar",
  };
  if (/clientes?|usuarios?/.test(text) && /factur/.test(text) && /este mes|mes actual/.test(text) && /mas|mayor|top/.test(text)) {
    const limit = Number(text.match(/\b(?:top|primeros?|las?|los?)?\s*(\d{1,2})\s+clientes?\b/)?.[1] ?? 10);
    return { source: "customerInvoices", period: "thisMonth", measures: [{ field: "amount", label: "Facturado" }], groupBy: "customer", view: isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar", limit, title: `Clientes que más facturaron este mes` };
  }
  if (/punto de venta|\bpos\b|tickets? pos/.test(text) && /ayer/.test(text)) return {
    source: "posTickets", period: "yesterday", measures: [{ field: "amount", label: "Ventas cobradas" }], view: "table", limit: 30, title: "Tickets POS de ayer",
  };
  if (/punto de venta|\bpos\b|tickets? pos/.test(text) && /metodo de pago|forma de pago/.test(text) && (/grafic|por metodo|por forma/.test(text) || isPieChartQuestion(intent))) return {
    source: "posTickets", period: "thisMonth", measures: [{ field: "amount", label: "Ventas cobradas" }], groupBy: "paymentMethod",
    view: isPieChartQuestion(intent) ? "pie" : "bar", limit: 12, title: "Ventas POS por método de pago",
  };
  if (/punto de venta|\bpos\b|tickets? pos/.test(text) && /\b(?:ultimos?\s+\d{1,2}\s+tickets?|\d{1,2}\s+ultimos?\s+tickets?|tickets?\s+(?:pos\s+)?(?:mas\s+)?recientes?)\b/.test(text) && !/promedio|media|ultimos?\s+\d+\s+dias?/.test(text)) {
    const limit = Number(text.match(/\b(\d{1,2})\s+(?:ultimos?\s+)?tickets?\b|\bultimos?\s+(\d{1,2})\s+tickets?\b/)?.[1] ?? text.match(/\bultimos?\s+(\d{1,2})\s+tickets?\b/)?.[1] ?? 10);
    return { source: "posTickets", period: "all", measures: [{ field: "amount", label: "Importe cobrado" }], view: "table", limit, title: `Últimos ${limit} tickets POS` };
  }
  if (/nomina|salarios?|sueldos?|payroll/.test(text) && /porcent|crecim|variacion|aumento|disminucion/.test(text) && /mes anterior|mes pasado|mes actual|este mes/.test(text)) return {
    source: "payrollRuns", period: "thisMonth", measures: [
      /\bnet[oa]\b/.test(text) ? { field: "net", label: "Nómina neta" } : /\bbrut[oa]\b/.test(text) ? { field: "gross", label: "Nómina bruta" } : { field: "employerCost", label: "Costo de nómina" },
    ], comparePreviousMonth: true,
    view: "summary", limit: 2, title: "Crecimiento mensual de nómina",
  };
  if (/notas? de credito/.test(text) && /este mes|mes actual/.test(text) && /monto|cuanto|consum|aplicad|utilizad|emitid/.test(text)) return {
    source: "creditNotes", period: "thisMonth", measures: [
      { field: "amount", label: "Notas de crédito emitidas" },
      { field: "appliedAmount", label: "Importe aplicado" },
      { field: "remainingAmount", label: "Saldo disponible" },
    ], view: "summary", limit: 30, title: "Notas de crédito del mes",
  };
  if (/clientes?|usuarios?/.test(text) && /factur/.test(text) && /hoy/.test(text) && /mas|mayor|top/.test(text)) {
    const limit = Number(text.match(/\b(?:top|primeros?|las?|los?)?\s*(\d{1,2})\s+clientes?\b/)?.[1] ?? 10);
    return { source: "customerInvoices", period: "today", measures: [{ field: "amount", label: "Facturado" }], groupBy: "customer", view: isPieChartQuestion(intent) ? "pie" : /tabla|lista/.test(text) ? "table" : "bar", limit, title: "Clientes que más facturaron hoy" };
  }
  return null;
}

/** A small typed visual grammar, composed from source + measure + time + aggregation + view. */
function planCompositionalQuestion(intent: string): BusinessPlan | null {
  const text = normal(intent);
  const sources = discoverBusinessSources(intent);
  if (sources.length !== 1) return null;
  const source = sources[0];
  const matrixView = requestedMatrixView(intent);
  const timeGrain = requestedBusinessTimeGrain(intent);
  const range = requestedDateRange(intent);
  const period: BusinessPlan["period"] = range ? "all" : /\bhoy\b/.test(text) ? "today" : /\bayer\b/.test(text) ? "yesterday" : /este mes|mes actual/.test(text) ? "thisMonth" : /mes anterior|mes pasado/.test(text) ? "previousMonth" : "all";
  if ((period !== "all" || range) && (!dateFields[source] || range && dateFields[source] === "period")) return null;
  const fields = erpFields[source];
  const requestedDimensions = requestedBusinessDimensions(intent);
  const rawPurchaseLines = source === "purchaseLines" && /lineas? de (?:ordenes? de )?compras?/.test(text);
  const groupedDimensions = !rawPurchaseLines && requestedDimensions.length === 2 && requestedDimensions.every((dimension) => fields.dimensions.includes(dimension))
    && (Boolean(matrixView) || /\b(?:tabla|lista|listado)\b/.test(text))
    ? requestedDimensions
    : undefined;
  const wantsLine = /\b(?:tendencia|evolucion)\b|\bgrafic(?:o|a|ar)?\s+(?:de\s+)?lineas?\b|\blineas?\s+(?:por|mes a mes|a lo largo)\b/.test(text);
  const groupedDimension = wantsLine && timeGrain && fields.dimensions.includes("date") ? "date"
    : wantsLine && timeGrain && fields.dimensions.includes("period") ? "period"
    : /(?:\bpor|\bcada|\bentre)\s+(?:los?\s+|las?\s+)?(?:departamentos?|areas?)\b/.test(text) ? "department"
    : /(?:\bpor|\bcada|\bentre)\s+(?:los?\s+|las?\s+)?(?:productos?|articulos?)\b/.test(text) ? "product"
    : /(?:\bpor|\bcada|\bentre)\s+(?:los?\s+|las?\s+)?(?:clientes?|usuarios?)\b/.test(text) ? "customer"
    : /(?:\bpor|\bcada|\bentre)\s+(?:los?\s+|las?\s+)?(?:proveedores?|suplidores?)\b/.test(text) ? "supplier"
    : /(?:\bpor|\bcada)\s+(?:las?\s+)?cuentas?(?:\s+contables?)?\b/.test(text) ? "account"
    : /(?:\bpor|\bcada|\bentre)\s+(?:los?\s+|las?\s+)?(?:categorias?|rubros?)\b/.test(text) ? "category"
    : /(?:\bpor|\bcada)\s+(?:los?\s+|las?\s+)?(?:almacenes?|bodegas?)\b/.test(text) ? "warehouse"
    : /(?:\bpor|\bcada)\s+(?:los?\s+|las?\s+)?(?:estados?|estatus)\b/.test(text) ? "status"
    : /(?:\bpor|\bcada)\s+(?:los?\s+|las?\s+)?(?:dias?|fechas?)\b/.test(text) ? "date"
    : /(?:\bpor|\bcada)\s+(?:los?\s+|las?\s+)?(?:meses?)\b/.test(text) ? "period"
    : /(?:\bpor|\bcada)\s+(?:los?\s+|las?\s+)?(?:cajas?)\b/.test(text) ? "register"
    : /(?:\bpor|\bcada)\s+(?:los?\s+|las?\s+)?(?:metodos?|formas?)\s+de\s+pago\b/.test(text) ? "paymentMethod" : undefined;
  const groupBy = groupedDimensions?.[0] ?? (groupedDimension && fields.dimensions.includes(groupedDimension) ? groupedDimension : undefined);
  const seriesBy = groupedDimensions?.[1];
  if (groupedDimension && !groupBy) return null;
  const wantsPie = isPieChartQuestion(intent);
  const wantsBar = /\bbarras?\b/.test(text);
  if ((wantsPie || wantsLine || wantsBar) && !groupBy) return null;
  const wantsRecords = /\b(?:lista|listado|tabla|registros?|recientes?|nombres?|detalles?|lineas?)\b/.test(text) || /\bultimos?\s+\d{1,2}\s+(?:tickets?|facturas?|productos?|clientes?|proveedores?|ordenes?|lineas? de compras?)\b/.test(text);
  const view: BusinessPlan["view"] = matrixView ?? (wantsPie ? "pie" : wantsLine ? "line" : wantsBar ? "bar" : wantsRecords ? "table" : groupBy ? "bar" : "summary");
  if (wantsLine && !["date", "period"].includes(groupBy ?? "")) return null;
  const aggregation: BusinessPlan["measures"][number]["aggregation"] = /\b(?:promedio|media|average)\b/.test(text) ? "average" : /\b(?:unicos?|distintos?|diferentes?|unique)\b/.test(text) ? "distinctCount" : "sum";
  const measureBySource: Partial<Record<ErpCollection, string>> = {
    posTickets: /\b(?:cuantos?|numero|cantidad)\s+(?:de\s+)?tickets?\b/.test(text) ? "count" : "amount",
    expenseEntries: "amount", creditNotes: /sin consum|no consum|pendiente|disponible|restante|remanente/.test(text) ? "remainingAmount" : /consumid|aplicad|utilizad/.test(text) ? "appliedAmount" : "amount",
    payroll: /\bnet[oa]\b/.test(text) ? "net" : "gross", payrollCostAllocations: "amount", attendance: "count",
    stock: /\bcosto\b/.test(text) ? "unitCost" : /cuantos?|cantidad|sin stock|agotad/.test(text) ? "count" : "available",
    salesLines: /unidades?|cantidad|volumen/.test(text) ? "quantity" : "subtotal",
    purchaseLines: /unidades?|cantidad/.test(text) ? "quantity" : /costo(?:s)? unitario|precio unitario/.test(text) ? "unitPrice" : "subtotal",
    journalEntries: /credito|haber/.test(text) ? "credit" : "debit",
    customerInvoices: "amount", vendorBills: "amount", purchaseOrders: "amount", salesOrders: "amount",
  };
  const distinctField = aggregation === "distinctCount" ? /emplead|persona|trabajador/.test(text) && fields.dimensions.includes("employee") ? "employee" : /clientes?|usuarios?/.test(text) && fields.dimensions.includes("customer") ? "customer" : /productos?|articulos?/.test(text) && fields.dimensions.includes("product") ? "product" : /proveedores?|suplidores?/.test(text) && fields.dimensions.includes("supplier") ? "supplier" : undefined : undefined;
  const measureField = distinctField ?? measureBySource[source];
  if (!measureField || aggregation === "distinctCount" && !distinctField) return null;
  if (wantsPie && aggregation !== "sum") return null;
  const filters: BusinessPlan["filters"] = [];
  if (source === "stock" && /sin stock|agotad|sin existencias?/.test(text)) filters.push({ field: "available", value: 0 });
  if (source === "attendance" && isLateArrivalQuestion(intent)) filters.push({ field: "status", value: "Tardanza" });
  if (source === "creditNotes" && /aplicadas?|consumidas?/.test(text) && !/cuanto|monto|total/.test(text)) filters.push({ field: "status", value: "Aplicada" });
  const count = text.match(/\b(?:top|ultim[oa]s?|primer[oa]s?)\s+(\d{1,2})\s+(?:clientes?|tickets?|facturas?|registros?|productos?|proveedores?|ordenes?|lineas? de compras?)\b/);
  const limit = count ? Number(count[1]) : 30;
  const label = aggregation === "distinctCount" ? measureField === "employee" ? "Empleados distintos" : measureField === "customer" ? "Clientes distintos" : measureField === "product" ? "Productos distintos" : "Entidades distintas" : aggregation === "average" ? source === "posTickets" && measureField === "amount" ? "Ticket promedio" : source === "purchaseLines" && measureField === "unitPrice" ? "Costo unitario promedio" : `Promedio de ${measureField === "amount" ? "importe" : measureField}` : measureField === "count" ? source === "attendance" ? "Marcaciones" : "Cantidad" : measureField === "gross" ? "Nómina bruta" : measureField === "net" ? "Nómina neta" : measureField === "amount" && source === "payrollCostAllocations" ? "Costo de nómina" : measureField === "amount" ? "Importe" : measureField === "unitPrice" ? "Costo unitario" : measureField;
  const title = source === "posTickets" ? aggregation === "average" ? "Ticket promedio de punto de venta" : "Punto de venta" : source === "attendance" ? "Asistencia" : source === "stock" ? "Inventario" : source === "expenseEntries" ? "Gastos" : source === "payroll" ? "Nómina" : source === "creditNotes" ? "Notas de crédito" : source === "salesLines" ? "Ventas por producto" : source === "purchaseLines" ? "Líneas de compra" : source === "customerInvoices" ? "Facturación de clientes" : source === "vendorBills" ? "Facturas de proveedores" : source === "purchaseOrders" ? "Órdenes de compra" : source === "salesOrders" ? "Órdenes de venta" : "Libro diario";
  const matrixTitle = matrixView && groupBy && seriesBy
    ? `${label} por ${timeGrain && ["date", "period"].includes(groupBy) ? timeLabels[timeGrain] : groupLabels[groupBy] ?? groupBy} y ${timeGrain && ["date", "period"].includes(seriesBy) ? timeLabels[timeGrain] : groupLabels[seriesBy] ?? seriesBy}`
    : title;
  const matrixGrain = matrixView && [groupBy, seriesBy].some((dimension) => ["date", "period"].includes(dimension ?? "")) ? timeGrain : undefined;
  const measures = source === "journalEntries" && /\b(?:debito|debe|saldo deudor)\b/.test(text) && /\b(?:credito|haber|saldo acreedor)\b/.test(text)
    ? [{ field: "debit", label: "Débito" }, { field: "credit", label: "Crédito" }]
    : [{ field: measureField, label, aggregation }];
  const contextualTitle = source === "journalEntries" && groupBy === "account" ? "Débitos y créditos por cuenta" : matrixTitle;
  const plan: BusinessPlan = { source, period, ...(range ? { dateRange: range } : {}), measures, filters, ...(groupBy ? { groupBy } : {}), ...(seriesBy ? { seriesBy } : {}), ...(matrixGrain ? { timeGrain: matrixGrain } : wantsLine && timeGrain && ["date", "period"].includes(groupBy ?? "") ? { timeGrain } : {}), view, limit, title: contextualTitle };
  return validateBusinessPlan(plan) ? null : plan;
}

export function validateBusinessPlan(plan: BusinessPlan): string | null {
  if (!Object.hasOwn(erpFields, plan.source)) return "El origen no está autorizado.";
  if (plan.accountingBalance && (plan.accountingBalance !== "periodMovements" || plan.source !== "journalEntries" || plan.groupBy !== "account" || !plan.measures.some((measure) => measure.field === "debit") || !plan.measures.some((measure) => measure.field === "credit") || plan.view !== "table")) return "El saldo contable por cuenta requiere movimientos de débito y crédito agrupados en una tabla.";
  if (plan.chartStyle && plan.view !== "pie") return "El estilo de anillo solo se admite en un gráfico circular.";
  const relationshipIssue = validateRelationships(plan);
  if (relationshipIssue) return relationshipIssue;
  if (plan.source === "salesLines" && plan.measures.some((measure) => measure.field === "unitCostAtSale" && !["average", "min", "max"].includes(measure.aggregation ?? "sum"))) return "El costo unitario histórico no es aditivo; usa promedio, mínimo o máximo, no la suma de precios unitarios.";
  if (plan.source === "purchaseLines" && plan.measures.some((measure) => measure.field === "unitPrice" && !["average", "min", "max"].includes(measure.aggregation ?? "sum"))) return "El costo unitario de compra no es aditivo; conserva el valor por línea o usa promedio, mínimo o máximo.";
  const rowProductIssue = validateRowProduct(plan);
  if (rowProductIssue) return rowProductIssue;
  if (!["summary", "bar", "pie", "line", "table", "matrix", "heatmap", "scatter"].includes(plan.view)) return "La visualización no está soportada.";
  if (plan.view === "scatter" && (plan.measures.length !== 2 || plan.measures[0].field === plan.measures[1].field || plan.derived || plan.comparePreviousMonth || plan.seriesBy || !plan.groupBy || plan.measures.some((measure) => !businessFields(plan).measures.includes(measure.field)))) return "La dispersión requiere dos medidas numéricas distintas y una identidad de agrupación verificable, sin cálculo derivado.";
  if (plan.view === "scatter" && plan.source === "stock" && plan.measures.some((measure) => measure.field === "unitCost" && !["average", "min", "max"].includes(measure.aggregation ?? "sum"))) return "El costo unitario no es aditivo: usa promedio, mínimo o máximo.";
  if (["matrix", "heatmap"].includes(plan.view) && (!plan.groupBy || !plan.seriesBy || plan.measures.length !== 1)) return "La matriz requiere dos dimensiones y una sola medida.";
  const fields = businessFields(plan);
  const numerator = plan.measures.find((measure) => businessMeasureKey(measure) === plan.derived?.numerator);
  const denominator = plan.measures.find((measure) => businessMeasureKey(measure) === plan.derived?.denominator);
  const subsetPie = plan.view === "pie" && (numerator?.field === denominator?.field && (numerator?.filters?.length ?? 0) > 0 && !denominator?.filters?.length || Boolean(accountingRatioPartition(plan)));
  const distinctRatio = numerator?.aggregation === "distinctCount" && denominator?.aggregation === "distinctCount" && numerator.field === denominator.field && fields?.dimensions.includes(numerator.field);
  if (plan.derived?.kind === "difference" && (!["summary", "bar", "line", "table"].includes(plan.view) || plan.comparePreviousMonth || plan.derived.label.length < 2 || plan.derived.label.length > 45 || plan.measures.length !== 2 || !numerator || !denominator || numerator.field === denominator.field || [numerator, denominator].some((measure) => !fields?.measures.includes(measure.field) || measure.aggregation && measure.aggregation !== "sum") || moneyFields.has(numerator.field) !== moneyFields.has(denominator.field))) return "La resta requiere dos campos numéricos distintos de unidades compatibles; no puede representarse como tarta.";
  if (plan.derived && !["difference", "rowProduct"].includes(plan.derived.kind) && (plan.derived.kind !== "ratioPercent" || !["summary", "bar", "line", "table", ...(subsetPie ? ["pie"] : [])].includes(plan.view) || plan.comparePreviousMonth || plan.derived.label.length < 2 || plan.derived.label.length > 45 || plan.derived.numerator === plan.derived.denominator || plan.measures.length !== 2 || !numerator || !denominator || !distinctRatio && [numerator, denominator].some((measure) => ![...(fields?.measures ?? []), "count"].includes(measure.field) || measure.aggregation && measure.aggregation !== "sum") || moneyFields.has(numerator.field) !== moneyFields.has(denominator.field))) return "El porcentaje requiere sumas compatibles o conteos únicos de la misma entidad; una tarta exige un subconjunto y su total sin filtro.";
  if (!fields || (plan.period !== "all" && !dateFields[plan.source])) return "El origen no tiene fechas consultables en esta muestra.";
  if (plan.dateRange && (!dateFields[plan.source] || dateFields[plan.source] === "period" || plan.period !== "all" || !/^\d{4}-\d{2}-\d{2}$/.test(plan.dateRange.from) || !/^\d{4}-\d{2}-\d{2}$/.test(plan.dateRange.to) || plan.dateRange.from > plan.dateRange.to)) return "El rango de fechas no es válido para este modelo.";
  if (plan.timeRange && (plan.source !== "posTickets" || plan.period !== "all" || plan.dateRange || !Number.isFinite(Date.parse(plan.timeRange.from)) || !Number.isFinite(Date.parse(plan.timeRange.to)) || plan.timeRange.from > plan.timeRange.to)) return "El intervalo horario requiere tickets POS con hora exacta.";
  if (plan.month && (plan.period !== "all" || plan.dateRange || plan.timeRange || !dateFields[plan.source] || !/^\d{4}-(0[1-9]|1[0-2])$/.test(plan.month))) return "El mes explícito no es válido para este modelo.";
  if (!plan.measures.length || plan.measures.length > 5 || plan.measures.some((measure) => ![...fields.measures, ...fields.dimensions, "count"].includes(measure.field) || measure.label.length < 2 || measure.label.length > 45 || (measure.aggregation && !["sum", "average", "min", "max", "distinctCount"].includes(measure.aggregation)) || (measure.field === "count" && measure.aggregation && measure.aggregation !== "sum") || (fields.dimensions.includes(measure.field) && measure.aggregation !== "distinctCount"))) return "La medida no pertenece al modelo solicitado.";
  if (plan.measures.some((measure) => measure.as && (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(measure.as) || ["constructor", "prototype", "id", "rank", "value", "name", "share", "ratioPercent", "difference", "rowProduct", ...fields.dimensions].includes(measure.as)))) return "El alias de medida no es seguro o colisiona con la identidad del registro.";
  const allFilters = [plan.filters ?? [], ...plan.measures.map((measure) => measure.filters ?? [])];
  if (allFilters.some((filters) => filters.length > 3 || filters.some((filter) => (!fields.dimensions.includes(filter.field) && !fields.measures.includes(filter.field)) || ![undefined, "eq", "lt", "lte", "gt", "gte"].includes(filter.op) || String(filter.value).length > 80 || typeof filter.value === "number" && !Number.isFinite(filter.value) || (filter.op && filter.op !== "eq" && !["date", "due", "period", ...fields.measures].includes(filter.field))))) return "El filtro no pertenece al modelo solicitado.";
  if (plan.groupBy && !fields.dimensions.includes(plan.groupBy)) return "La agrupación no pertenece al modelo solicitado.";
  if (plan.orderBy && (!["asc", "desc"].includes(plan.orderBy.direction) || !(plan.groupBy ? [plan.groupBy, ...plan.measures.map(businessMeasureKey), ...(plan.derived ? [plan.derived.kind] : [])] : [...fields.dimensions, ...fields.measures, ...(plan.derived ? [plan.derived.kind] : [])]).includes(plan.orderBy.field))) return "El orden debe usar un campo disponible en el resultado consultado.";
  if (plan.view === "line" && plan.orderBy && (plan.orderBy.field !== plan.groupBy || plan.orderBy.direction !== "asc")) return "Una evolución temporal debe conservar el orden cronológico ascendente.";
  const temporalFields = [plan.groupBy, plan.seriesBy].filter((field) => ["date", "period"].includes(field ?? ""));
  if (plan.timeGrain && (!Object.hasOwn(timeLabels, plan.timeGrain) || temporalFields.length !== 1 || temporalFields.includes("period") && ["day", "week"].includes(plan.timeGrain))) return "La agrupación temporal requiere una fecha real con la precisión solicitada.";
  if (plan.seriesBy && (!plan.groupBy || !fields.dimensions.includes(plan.seriesBy) || plan.seriesBy === plan.groupBy)) return "La segunda dimensión debe pertenecer al modelo y ser distinta del eje principal.";
  if (plan.seriesBy && (plan.view === "summary" || plan.view !== "table" && plan.measures.length !== (plan.derived ? 2 : 1))) return "El desglose bidimensional requiere una medida o cálculo y una tabla o gráfico.";
  if (plan.seriesBy && plan.orderBy && plan.orderBy.field === plan.measures[0].field && plan.measures[0].aggregation && plan.measures[0].aggregation !== "sum") return "El ranking de grupos cruzados requiere una medida aditiva para no sumar promedios ni conteos distintos.";
  if (plan.seriesBy && plan.measures[0].aggregation === "distinctCount" && plan.view === "pie" && !subsetPie) return "Las entidades distintas pueden repetirse entre categorías; no forman partes aditivas de una tarta.";
  if (plan.comparePreviousMonth && (plan.period !== "thisMonth" || plan.groupBy || plan.measures.length !== 1)) return "La comparación requiere una medida mensual sin agrupación.";
  if ((plan.view === "pie" || plan.view === "bar" || plan.view === "line") && !plan.groupBy && !subsetPie) return "El gráfico requiere una agrupación.";
  if (plan.view === "pie" && plan.measures.length !== 1 && !subsetPie && plan.derived?.kind !== "rowProduct") return "La tarta requiere una sola medida.";
  if (plan.view === "pie" && plan.measures[0].aggregation && !["sum", "distinctCount"].includes(plan.measures[0].aggregation)) return "Una tarta debe mostrar partes de un total aditivo.";
  if (new Set(plan.measures.map(businessMeasureKey)).size !== plan.measures.length) return "Cada serie necesita una medida o alias distinto.";
  if (plan.measures.some((measure) => measure.axis !== undefined && !["left", "right"].includes(measure.axis))) return "El eje de la medida no es válido.";
  if (plan.measures.some((measure) => measure.axis) && plan.view !== "line") return "Los ejes independientes solo se admiten en gráficos de líneas.";
  const mixesMoneyAndCounts = plan.derived?.kind !== "rowProduct" && plan.groupBy && plan.measures.some((measure) => moneyFields.has(measure.field) !== moneyFields.has(plan.measures[0].field));
  if (mixesMoneyAndCounts && plan.view === "bar") return "Un solo eje no puede mezclar importes y conteos; usa líneas con ejes independientes.";
  if (mixesMoneyAndCounts && plan.view === "line" && plan.measures.some((measure) => measure.axis !== (moneyFields.has(measure.field) ? "right" : "left"))) return "Las líneas con importes y conteos requieren importes a la derecha y conteos a la izquierda.";
  if (plan.view === "line" && !["date", "period"].includes(plan.groupBy ?? "")) return "Una línea requiere fechas o meses en el eje horizontal.";
  if (!Number.isInteger(plan.limit) || plan.limit < 1 || plan.limit > 30 || plan.title.length < 3 || plan.title.length > 80) return "El límite o título no es válido.";
  return null;
}

export function executeBusinessPlan(plan: BusinessPlan, provider: ErpReadProvider = demoErpProvider, today = demoToday) {
  const issue = validateBusinessPlan(plan);
  if (issue) throw new Error(issue);
  const field = dateFields[plan.source];
  const target = periodValue(plan.period, today);
  const matchesFilters = (row: ErpRecord) => matchesBusinessFilters(row, plan.filters);
  const inPeriod = (row: ErpRecord) => plan.timeRange ? String(row.soldAt ?? "") >= plan.timeRange.from && String(row.soldAt ?? "") <= plan.timeRange.to : plan.dateRange ? String(row[field!] ?? "") >= plan.dateRange.from && String(row[field!] ?? "") <= plan.dateRange.to : plan.month ? String(row[field!] ?? "").startsWith(plan.month) : plan.period === "all" || String(row[field!] ?? "").startsWith(target);
  const financialSales = plan.source === "salesLines" && [...plan.measures.map((measure) => measure.field), ...(plan.filters?.map((filter) => filter.field) ?? []), ...plan.measures.flatMap((measure) => measure.filters?.map((filter) => filter.field) ?? [])].some((key) => salesFinancialFields.includes(key));
  const enriched = enrichBusinessRows(plan, provider);
  const sourceRows = (period: (row: ErpRecord) => boolean) => enriched.filter(period).filter((row) => matchesBusinessFilters(row, plan.filters?.filter((filter) => !salesFinancialFields.includes(filter.field)))).map((row) => financialSales ? calculateSalesFinancials(row) : row).filter(matchesFilters);
  const rows = sourceRows(inPeriod);
  assertAccountingPartitionRecords(plan, rows);
  const aggregate = (allRecords: readonly ErpRecord[], measure: BusinessPlan["measures"][number]) => {
    const records = measure.filters?.length ? allRecords.filter((row) => matchesBusinessFilters(row, measure.filters)) : allRecords;
    if (relatedFields(plan).some(([field, metadata]) => field === measure.field && metadata.kind === "snapshot") && records.some((row) => typeof row[measure.field] !== "number" || !Number.isFinite(row[measure.field]))) throw new Error("Falta un valor numérico relacionado verificable; no se sustituyó por cero.");
    if (plan.derived?.kind === "difference" && records.some((row) => typeof row[measure.field] !== "number" || !Number.isFinite(row[measure.field]))) throw new Error("Falta un operando numérico verificable para calcular la diferencia.");
    if (measure.field === "count") return records.length;
    if (measure.aggregation === "distinctCount") return new Set(records.filter((row) => row[measure.field] !== undefined && row[measure.field] !== "").map((row) => String(row[measure.field]))).size;
    const values = records.map((row) => Number(row[measure.field] ?? 0));
    if (!values.length) return 0;
    if (measure.aggregation === "average") return values.reduce((sum, value) => sum + value, 0) / values.length;
    if (measure.aggregation === "min") return Math.min(...values);
    if (measure.aggregation === "max") return Math.max(...values);
    return values.reduce((sum, value) => sum + value, 0);
  };
  const totals = Object.fromEntries(plan.measures.map((measure) => [businessMeasureKey(measure), aggregate(rows, measure)]));
  const previous = plan.comparePreviousMonth ? sourceRows((row) => String(row[field!] ?? "").startsWith(previousMonth(today.slice(0, 7)))) : [];
  const previousTotal = plan.comparePreviousMonth ? aggregate(previous, plan.measures[0]) : null;
  const groups = new Map<string, ErpRecord[]>();
  const groupValue = (row: ErpRecord, field = plan.groupBy!) => plan.timeGrain && ["date", "period"].includes(field) ? timeBucket(row[field], plan.timeGrain) : String(row[field] ?? "");
  if (plan.groupBy) for (const row of rows) {
    const key = JSON.stringify([groupValue(row), ...(plan.seriesBy ? [groupValue(row, plan.seriesBy)] : [])]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const records of groups.values()) assertRelatedGroupIdentity(plan, records);
  const grouped = [...groups.values()].map((records) => ({ [plan.groupBy!]: groupValue(records[0]), ...(plan.seriesBy ? { [plan.seriesBy]: groupValue(records[0], plan.seriesBy) } : {}), ...Object.fromEntries(plan.measures.map((measure) => [businessMeasureKey(measure), aggregate(records, measure)])) })).sort((a, b) => compareBusinessRows(a, b, plan.orderBy ?? { field: plan.view === "line" ? plan.groupBy! : businessMeasureKey(plan.measures[0]), direction: plan.view === "line" ? "asc" : "desc" }));
  return { rows, totals, previous, previousTotal, grouped, aggregate, groupValue };
}

export function buildBusinessSpec(plan: BusinessPlan, provider: ErpReadProvider = demoErpProvider, today = demoToday): DashboardSpec {
  const spec = buildBusinessView(plan, provider, today);
  if (plan.source === "salesLines" && plan.measures.some((measure) => salesFinancialFields.includes(measure.field))) {
    const profit = plan.measures.some((measure) => measure.field === "grossProfit") || plan.derived?.kind === "difference" && plan.measures.some((measure) => measure.field === "subtotal") && plan.measures.some((measure) => measure.field === "costOfSales");
    spec.elements.root.props.subtitle = `${spec.elements.root.props.subtitle} · ${profit ? grossMarginDisclosure : "Costo histórico de las líneas vendidas · no costo actual del inventario · datos simulados"}`;
    if (plan.derived?.kind === "ratioPercent" && spec.elements.records && plan.measures.find((measure) => businessMeasureKey(measure) === plan.derived!.numerator)?.field === "grossProfit" && plan.measures.find((measure) => businessMeasureKey(measure) === plan.derived!.denominator)?.field === "subtotal") {
      const ratio = plan.derived;
      const table = spec.elements.records.props;
      table.data = (table.data as Record<string, unknown>[]).map((row) => ({ ...row, costOfSales: Number(row[ratio.denominator]) - Number(row[ratio.numerator]) }));
      const columns = table.columns as { key: string; label: string; format?: string }[];
      table.columns = [...columns.slice(0, -1), { key: "costOfSales", label: "Costo de ventas", format: "dop" }, columns.at(-1)!];
    }
  }
  return spec;
}

export function buildContextualBusinessSpec(plan: BusinessPlan, intent: string, context?: BusinessContextPeriod, provider: ErpReadProvider = demoErpProvider, today = demoToday): DashboardSpec {
  const contextualPlan = applyBusinessContextPeriod(plan, intent, context);
  const spec = buildBusinessSpec(contextualPlan, provider, today);
  spec.state = {
    ...spec.state,
    business: {
      ...(spec.state?.business as Record<string, unknown> | undefined),
      plan: contextualPlan,
      ...(context ? { contextPeriod: context } : {}),
    },
  };
  return spec;
}

function buildBusinessView(plan: BusinessPlan, provider: ErpReadProvider, today: string): DashboardSpec {
  const result = executeBusinessPlan(plan, provider, today);
  if (plan.accountingBalance === "periodMovements") return buildAccountMovementBalanceSpec(plan, result, today);
  if (plan.source === "salesLines" && plan.view === "pie" && plan.measures.some((measure) => measure.field === "grossProfit") && result.grouped.some((row) => Number(row[businessMeasureKey(plan.measures.find((measure) => measure.field === "grossProfit")!)]) < 0)) throw new Error("La utilidad negativa no forma partes de una tarta; se debe conservar su signo en una tabla o gráfico de barras.");
  if (plan.derived?.kind === "rowProduct") return buildRowProductSpec(plan, result, today);
  if (plan.derived?.kind === "difference") return buildDifferenceSpec(plan, result, today);
  if (plan.derived) return buildRatioSpec(plan, result, today);
  const monetary = plan.measures.every((measure) => moneyFields.has(measure.field) && measure.aggregation !== "distinctCount");
  const format = monetary ? "dop" : "number";
  const display = monetary ? money : number;
  const scope = plan.source === "payroll" ? `${result.rows.length} empleados de muestra · sin período asignado · ${monetary ? "RD$" : "unidades"} · datos simulados` : `${plan.timeRange ? `Última hora · ${dominicanTimeRange(plan.timeRange)}` : plan.dateRange ? `${plan.dateRange.from} – ${plan.dateRange.to}` : plan.month ? `Mes ${plan.month}` : periodLabel(plan.period, today)} · ${monetary ? "RD$" : "unidades"} · datos simulados`;
  const elements: Record<string, DashboardElement> = {};
  const children: string[] = [];
  const add = (id: string, type: string, props: Record<string, unknown>) => { elements[id] = node(type, props); children.push(id); };
  if (plan.comparePreviousMonth) {
    const current = Number(result.totals[businessMeasureKey(plan.measures[0])]);
    const previous = Number(result.previousTotal);
    if (!result.rows.length || !result.previous.length || !previous) return emptySpec(plan, "No hay dos meses con nóminas cerradas o el mes anterior es cero; no se puede calcular un porcentaje fiable.", scope);
    const growth = (current - previous) / previous * 100;
    const currentMonth = today.slice(0, 7);
    const priorMonth = previousMonth(currentMonth);
    const evidence = [{ id: priorMonth, period: priorMonth, amount: previous }, { id: currentMonth, period: currentMonth, amount: current }];
    add("growth", "MetricCard", { label: `Variación de ${plan.measures[0].label.toLowerCase()}`, value: `${growth >= 0 ? "+" : ""}${growth.toFixed(2)}%`, tone: growth >= 0 ? "positive" : "negative", helper: `(${money(current)} − ${money(previous)}) ÷ ${money(previous)}` });
    add("current", "MetricCard", { label: `Mes actual · ${currentMonth}`, value: money(current), tone: "neutral", helper: plan.measures[0].field === "employerCost" ? "Bruto + aportes patronales" : plan.measures[0].label });
    add("previous", "MetricCard", { label: `Mes anterior · ${priorMonth}`, value: money(previous), tone: "neutral", helper: "Misma definición de nómina" });
    add("evidence", "DataTable", { title: "Base de la comparación", description: "Dos nóminas mensuales cerradas · misma medida y moneda", data: evidence, columns: [{ key: "period", label: "Mes" }, { key: "amount", label: plan.measures[0].label, format: "dop" }], currency: "DOP", span: "wide" });
  } else if (!result.rows.length) return emptySpec(plan, `No hay registros de ${plan.source} para ${periodLabel(plan.period, today).toLowerCase()}. No se sustituyó por datos de otro período.`, scope);
  else if (plan.view === "scatter") {
    const identityLabel = ({ employee: "Empleado", product: "Producto", warehouse: "Almacén", customer: "Cliente", supplier: "Proveedor" } as Record<string, string>)[plan.groupBy!] ?? groupLabels[plan.groupBy!] ?? plan.groupBy!;
    const selected: ErpRecord[] = result.grouped.slice(0, plan.limit).map((row, index) => ({ ...row, id: String(row[plan.groupBy!]), rank: index + 1 }));
    const [x, y] = plan.measures;
    const axisFormat = (measure: BusinessPlan["measures"][number]) => moneyFields.has(measure.field) ? "dop" : "number";
    const data = selected.map((row) => ({ id: String(row.id), name: String(row.id), rank: Number(row.rank), x: Number(row[businessMeasureKey(x)]), y: Number(row[businessMeasureKey(y)]) }));
    add("chart", "ScatterChartCard", { title: plan.title, description: `${data.length} de ${result.grouped.length} entidades · ejes independientes · datos simulados`, data, xLabel: x.label, yLabel: y.label, xFormat: axisFormat(x), yFormat: axisFormat(y), span: "wide" });
    add("records", "DataTable", { title: "Identidad y valores de cada punto", description: "Los números de los puntos corresponden a esta tabla; no se normalizan los valores", data: selected, columns: [{ key: "rank", label: "Punto" }, { key: plan.groupBy!, label: identityLabel }, ...plan.measures.map((measure) => ({ key: businessMeasureKey(measure), label: measure.label, format: axisFormat(measure) }))], identityKey: plan.groupBy!, span: "wide" });
  } else if (plan.source === "attendance" && plan.view === "table" && plan.groupBy === "employee" && plan.seriesBy === "department" && plan.filters?.some((filter) => filter.field === "status" && filter.value === "Tardanza")) {
    const records = result.rows.slice(0, plan.limit);
    add("records", "DataTable", {
      title: plan.title,
      description: `${records.length} marcaciones · fecha, empleado, departamento y estado verificables · datos simulados`,
      data: records,
      columns: [
        { key: "date", label: "Fecha" },
        { key: "employee", label: "Empleado" },
        { key: "department", label: "Departamento" },
        { key: "checkIn", label: "Entrada" },
        { key: "status", label: "Estado" },
      ],
      span: "wide",
    });
  } else if (plan.groupBy && plan.seriesBy) {
    const measure = plan.measures[0];
    const measureKey = businessMeasureKey(measure);
    const primary = plan.groupBy;
    const secondary = plan.seriesBy;
    const groupLabel = plan.timeGrain && ["date", "period"].includes(primary) ? timeLabels[plan.timeGrain] : groupLabels[primary] ?? primary;
    const seriesLabel = plan.timeGrain && ["date", "period"].includes(secondary) ? timeLabels[plan.timeGrain] : groupLabels[secondary] ?? secondary;
    const buckets = new Map<string, ErpRecord[]>();
    for (const row of result.grouped) {
      const key = String(row[primary]);
      buckets.set(key, [...(buckets.get(key) ?? []), row]);
    }
    const matrixView = plan.view === "matrix" || plan.view === "heatmap";
    const primaryOrder = plan.orderBy;
    const keys = [...buckets.keys()].sort((a, b) => primaryOrder ? compareBusinessRows({ [primary]: a, [measureKey]: buckets.get(a)!.reduce((sum, row) => sum + Number(row[measureKey]), 0) }, { [primary]: b, [measureKey]: buckets.get(b)!.reduce((sum, row) => sum + Number(row[measureKey]), 0) }, primaryOrder) : plan.view === "line" || ["date", "period"].includes(primary) ? a.localeCompare(b) : matrixView && measure.aggregation && measure.aggregation !== "sum" ? a.localeCompare(b) : buckets.get(b)!.reduce((sum, row) => sum + Number(row[measureKey]), 0) - buckets.get(a)!.reduce((sum, row) => sum + Number(row[measureKey]), 0)).slice(0, plan.limit);
    const selected = keys.flatMap((key) => buckets.get(key)!);
    const values = [...new Set(selected.map((row) => String(row[secondary])))].sort();
    const disclosure = plan.source === "payrollCostAllocations" ? "Asignación demo proporcional al salario bruto · " : "";
    if (!matrixView && plan.view !== "table" && (values.length > 12 || plan.view === "pie" && keys.length > 12)) throw new Error("El desglose contiene demasiadas series para un solo lienzo legible; reduce el intervalo o filtra grupos.");
    const selectedTotal = selected.reduce((sum, row) => sum + Number(row[measureKey]), 0);
    for (const row of selected) {
      if (measure.field !== "id") row.id = JSON.stringify([row[primary], row[secondary]]);
      if (plan.view === "pie") {
        const groupTotal = buckets.get(String(row[primary]))!.reduce((sum, item) => sum + Number(item[measureKey]), 0);
        row.share = groupTotal ? Number(row[measureKey]) / groupTotal * 100 : 0;
      }
    }
    if (matrixView) {
      if (values.length > 100) throw new Error("La matriz supera 100 columnas; filtra el desglose para conservar su legibilidad.");
      const additive = !measure.aggregation || measure.aggregation === "sum";
      const cells = new Map(selected.map((row) => [JSON.stringify([row[primary], row[secondary]]), Number(row[measureKey])]));
      const data = keys.map((key) => ({ label: key, values: values.map((value) => cells.get(JSON.stringify([key, value])) ?? null) }));
      add("matrix", "MatrixCard", { title: `${measure.label} por ${groupLabel} y ${seriesLabel}`, description: `${disclosure}${keys.length} de ${buckets.size} grupos de ${groupLabel} · ${values.length} grupos de ${seriesLabel} · datos simulados`, rowLabel: groupLabel, columnLabel: seriesLabel, measureLabel: measure.label, columns: values, rows: data, format, mode: plan.view, ...(additive ? { rowTotals: data.map((row) => row.values.reduce<number>((sum, value) => sum + (value ?? 0), 0)), columnTotals: values.map((_, index) => data.reduce((sum, row) => sum + (row.values[index] ?? 0), 0)), total: selectedTotal } : {}), span: "wide" });
    } else if (plan.view === "pie") {
      for (const [index, key] of keys.entries()) add(`chart${index}`, "PieChartCard", {
        title: `${key} · ${measure.label}`, description: `${disclosure}Participación dentro de ${key}; no del total general · datos simulados`,
        data: buckets.get(key)!.map((row) => ({ name: String(row[secondary]), value: Number(row[measureKey]) })), nameKey: "name", valueKey: "value", format,
        unitLabel: `Total de ${measure.label.toLowerCase()}`, span: keys.length % 2 && index === keys.length - 1 ? "wide" : "half",
      });
    } else if (plan.view !== "table") {
      const series = values.map((value, index) => ({ key: `series${index}`, label: value, format }));
      const chartData = keys.map((key) => ({ name: key, ...Object.fromEntries(values.map((value, index) => {
        const row = buckets.get(key)!.find((item) => String(item[secondary]) === value);
        return [`series${index}`, row ? Number(row[measureKey]) : !measure.aggregation || measure.aggregation === "sum" ? 0 : null];
      })) }));
      add("chart", plan.view === "line" ? "LineChartCard" : "BarChartCard", { title: `${measure.label} por ${groupLabel} y ${seriesLabel}`, description: `${disclosure}Una serie por ${seriesLabel}${plan.view === "line" && keys.length === 1 ? " · solo un intervalo con registros; no permite inferir una tendencia" : ""} · datos simulados`, data: chartData, xKey: "name", series, format, ...(plan.view === "bar" ? { horizontal: true } : {}), span: "wide" });
    }
    if (!matrixView) {
      const measureColumns = plan.measures.map((selectedMeasure) => ({
        key: businessMeasureKey(selectedMeasure),
        label: selectedMeasure.label,
        format: moneyFields.has(selectedMeasure.field) ? "dop" : "number",
      }));
      const totals = plan.source !== "stock" && plan.view === "table" && keys.length === buckets.size && plan.measures.length > 1 && plan.measures.every((selectedMeasure) => !selectedMeasure.aggregation || selectedMeasure.aggregation === "sum")
        ? Object.fromEntries(plan.measures.map((selectedMeasure) => [businessMeasureKey(selectedMeasure), selected.reduce((sum, row) => sum + Number(row[businessMeasureKey(selectedMeasure)] ?? 0), 0)]))
        : undefined;
      add("records", "DataTable", { title: `Detalle por ${groupLabel} y ${seriesLabel}`, description: `${disclosure}${keys.length} grupos y ${selected.length} combinaciones · datos simulados`, data: selected,
        columns: [{ key: primary, label: groupLabel[0].toUpperCase() + groupLabel.slice(1) }, { key: secondary, label: seriesLabel[0].toUpperCase() + seriesLabel.slice(1) }, ...measureColumns, ...(plan.view === "pie" ? [{ key: "share", label: "% dentro del grupo", format: "percent" }] : [])],
        ...(plan.measures.some((selectedMeasure) => moneyFields.has(selectedMeasure.field)) ? { currency: "DOP" } : {}),
        ...(totals ? { totals } : !plan.derived && plan.measures.length === 1 && (!measure.aggregation || measure.aggregation === "sum") ? { total: selectedTotal } : {}), span: "wide" });
    }
  } else if (plan.groupBy) {
    const selected: ErpRecord[] = result.grouped.slice(0, plan.limit).map((row, index) => ({ id: String(row[plan.groupBy!] ?? index), rank: index + 1, ...row }));
    const measure = plan.measures[0];
    const measureKey = businessMeasureKey(measure);
    const selectedTotal = selected.reduce((sum, row) => sum + Number(row[measureKey] ?? 0), 0);
    if (plan.view === "pie" || plan.groupBy === "cashier") for (const row of selected) row.share = selectedTotal ? Number(row[measureKey] ?? 0) / selectedTotal * 100 : 0;
    const chartData = selected.map((row) => ({ name: String(row[plan.groupBy!] ?? ""), ...Object.fromEntries(plan.measures.map((series) => [businessMeasureKey(series), Number(row[businessMeasureKey(series)] ?? 0)])), value: Number(row[measureKey] ?? 0) }));
    const groupLabel = plan.timeGrain ? timeLabels[plan.timeGrain] : groupLabels[plan.groupBy] ?? plan.groupBy;
    if (plan.view !== "table") add("chart", plan.view === "pie" ? "PieChartCard" : plan.view === "line" ? "LineChartCard" : "BarChartCard", plan.view === "pie"
      ? { title: plan.source === "payrollCostAllocations" ? "Participación del costo mensual de nómina" : `${measure.label} por ${groupLabel}`, description: plan.source === "payrollCostLines" ? "Salario + comisiones + horas extra = bruto; TSS e INFOTEP son aportes patronales, no ISR retenido · datos simulados" : plan.source === "payrollCostAllocations" ? "Asignación demo proporcional al salario bruto; suma igual al costo empresarial mensual · datos simulados" : `Cada porción muestra su porcentaje del total · ${plan.source === "payroll" ? "bruto o neto según la medida · " : ""}datos simulados`, data: chartData, nameKey: "name", valueKey: "value", chartStyle: plan.chartStyle, format, unitLabel: `Total de ${measure.label.toLowerCase()}`, span: "wide" }
      : { title: `${plan.measures.map((series) => series.label).join(" vs ")} por ${groupLabel}`, description: plan.view === "line" ? selected.length === 1 ? "Solo un intervalo con registros; no permite inferir una tendencia" : "Evolución cronológica de las medidas" : "Mayor valor de la primera medida primero · detalle exacto en la tabla", data: chartData, xKey: "name", series: plan.measures.map((series) => ({ key: businessMeasureKey(series), label: series.label, format: moneyFields.has(series.field) && series.aggregation !== "distinctCount" ? "dop" : "number", ...(series.axis ? { axis: series.axis } : {}) })), format, ...(plan.view === "bar" ? { horizontal: true } : {}), span: "wide" });
    const sourceDisclosure = plan.source === "payrollCostAllocations" ? "Asignación demo proporcional al salario bruto; no es un costo real por centro contable" : `${sourceLabels[plan.source] ?? "registros ERP"} · datos simulados`;
    add("records", "DataTable", { title: `Detalle por ${groupLabel}`, description: `${selected.length} grupos · ${sourceDisclosure}`, data: selected, columns: [{ key: "rank", label: "#" }, { key: plan.groupBy, label: groupLabel[0].toUpperCase() + groupLabel.slice(1) }, ...plan.measures.map((series) => ({ key: businessMeasureKey(series), label: series.label, ...(moneyFields.has(series.field) && series.aggregation !== "distinctCount" ? { format: "dop" } : {}) })), ...(plan.view === "pie" || plan.groupBy === "cashier" ? [{ key: "share", label: "% del total", format: "percent" }] : [])], ...(monetary && plan.measures.length === 1 && (!measure.aggregation || measure.aggregation === "sum") ? { currency: "DOP", total: selectedTotal } : monetary ? { currency: "DOP" } : {}), span: "wide" });
  } else {
    const rows = [...result.rows].sort((a, b) => plan.orderBy ? compareBusinessRows(a, b, plan.orderBy) : String(b.soldAt ?? b.date ?? b.period).localeCompare(String(a.soldAt ?? a.date ?? a.period))).slice(0, plan.limit);
    for (const [index, measure] of (plan.relations?.length && plan.view === "table" || plan.source === "purchaseLines" && plan.view === "table" ? [] : plan.measures).entries()) {
      const value = plan.view === "table" && (!measure.aggregation || measure.aggregation === "sum") ? result.aggregate(rows, measure) : Number(result.totals[businessMeasureKey(measure)]);
      add(`metric${index}`, "MetricCard", { label: measure.label, value: display(value), tone: "neutral", helper: plan.view === "table" ? `${rows.length} registros visibles` : `${result.rows.length} registros del período` });
    }
    const preferred = plan.source === "creditNotes" ? ["id", "date", "customer", "invoiceId", "amount", "appliedAmount", "remainingAmount", "status"] : plan.source === "posTickets" ? ["id", "date", "soldAtLocal", "cashier", "register", "paymentMethod", "amount", "status"] : plan.source === "payrollCostLines" ? ["period", "category", "basis", "amount"] : plan.source === "purchaseLines" ? ["id", "date", "purchaseOrderId", "productId", "product", "supplier", "quantity", "unitPrice", "subtotal"] : Object.keys(rows[0]).slice(0, 8);
    if (plan.source === "salesLines" && plan.measures.some((measure) => salesFinancialFields.includes(measure.field))) preferred.splice(0, preferred.length, "id", "productId", "product", "date", "customer", "quantity", "subtotal", "unitCostAtSale", "costOfSales", "grossProfit");
    const labels: Record<string, string> = { id: plan.source === "posTickets" ? "Ticket" : plan.source === "attendance" ? "Marcación" : plan.source === "stock" ? "SKU" : plan.source === "creditNotes" ? "Nota" : "Referencia", date: "Fecha", due: "Vencimiento", soldAtLocal: "Hora RD", cashier: "Cajera", period: "Mes", basis: "Base contable", category: "Categoría", customer: "Cliente", supplier: "Proveedor", employee: "Empleado", department: "Departamento", product: "Producto", invoiceId: "Factura", register: "Caja", paymentMethod: "Medio de pago", checkIn: "Entrada", checkOut: "Salida", items: "Ítems", amount: plan.source === "posTickets" ? "Cobrado" : plan.source === "creditNotes" ? "Emitido" : "Importe", gross: "Bruto", net: "Neto", deductions: "Descuentos", available: "Disponible", minimum: "Mínimo", appliedAmount: "Consumido", remainingAmount: "Disponible", status: "Estado" };
    Object.assign(labels, { productId: "SKU", purchaseOrderId: "Orden de compra", quantity: "Unidades", subtotal: plan.source === "purchaseLines" ? "Subtotal" : "Ventas", unitPrice: "Costo unitario", unitCostAtSale: "Costo unitario histórico", costOfSales: "Costo de ventas", grossProfit: "Utilidad bruta" });
    if (plan.relations?.length) {
      const identities = businessFields(plan).dimensions.filter((key) => ["id", "productId", "product", "orderId", "invoiceId", "customer", "date"].includes(key));
      preferred.splice(0, preferred.length, ...new Set([...identities, ...plan.measures.map((measure) => measure.field), ...relatedFields(plan).filter(([, field]) => field.kind === "dimension").map(([key]) => key)]));
      Object.assign(labels, Object.fromEntries(relatedFields(plan).map(([key, field]) => [key, field.label])));
    }
    add("records", "DataTable", { title: plan.source === "creditNotes" ? "Notas emitidas y consumo individual" : plan.source === "purchaseLines" ? "Detalle de líneas de compra" : plan.measures[0].aggregation === "average" ? "Registros usados para el promedio" : plan.measures[0].aggregation === "distinctCount" ? "Registros usados para contar entidades únicas" : "Registros que respaldan el total", description: plan.source === "creditNotes" ? `${rows.length} notas · aplicado + disponible = importe emitido` : `${rows.length} registros · ${sourceLabels[plan.source] ?? "ERP"}`, data: rows, columns: preferred.map((key) => ({ key, label: labels[key] ?? key, ...(moneyFields.has(key) ? { format: key === "unitPrice" ? "dopPrecise" : "dop" } : {}) })), currency: "DOP", span: "wide" });
    if (plan.relations?.length) {
      elements.records.props.title = plan.relations.includes("credit-invoice") ? "Notas y facturas originales" : "Registros relacionados";
      elements.records.props.description = `${rows.length} registros · relaciones por ID · sin sumar importes repetidos`;
    }
  }
  if (elements.records) {
    const columns = elements.records.props.columns as { key: string }[];
    const measure = plan.measures[0];
    const primaryKey = [businessMeasureKey(measure), measure.field].find((key) => columns.some((column) => column.key === key));
    if (primaryKey) elements.records.props.primaryValueKey = primaryKey;
  }
  elements.root = { type: plan.groupBy ? "TableFocus" : "AnalysisGrid", props: { title: plan.title, subtitle: scope, periodLabel: plan.timeRange ? "Última hora" : plan.dateRange ? `${plan.dateRange.from} – ${plan.dateRange.to}` : plan.month ?? periodLabel(plan.period, today) }, children };
  if (plan.relations?.length) elements.root.props.subtitle = `${scope} · ${plan.relations.map((id) => relationships[id].meaning).join(" ")}`;
  if (plan.orderBy && plan.view === "bar" && elements.chart) elements.chart.props.description = `Orden ${plan.orderBy.direction === "asc" ? "ascendente: menor valor primero" : "descendente: mayor valor primero"} antes de seleccionar ${plan.limit} grupos · detalle exacto en la tabla`;
  return { root: "root", state: { business: { plan, today, source: "demo" } }, elements };
}

/** Aggregate operands first, never average or sum individual percentages. */
function buildAccountMovementBalanceSpec(plan: BusinessPlan, result: ReturnType<typeof executeBusinessPlan>, today: string): DashboardSpec {
  const scope = `${periodLabel(plan.period, today)} · datos simulados`;
  if (!result.rows.length) return emptySpec(plan, "No hay asientos para calcular los saldos netos de este período.", scope);
  const rows = result.grouped.map((row) => {
    const debit = Number(row.debit ?? 0);
    const credit = Number(row.credit ?? 0);
    const net = debit - credit;
    return { account: String(row.account), debit, credit, debitBalance: Math.max(net, 0), creditBalance: Math.max(-net, 0) };
  }).sort((a, b) => a.account.localeCompare(b.account));
  const description = "Saldo neto del período = débitos − créditos por cuenta. No incluye saldos iniciales ni asientos de cierre; no equivale a un balance oficial. Datos simulados.";
  const elements: Record<string, DashboardElement> = {
    root: { type: "AnalysisGrid", props: { title: "Balance por cuenta · movimiento neto", subtitle: `${scope} · sin saldos iniciales ni cierre formal` }, children: ["debits", "credits", "records"] },
    debits: node("MetricCard", { label: "Débitos del período", value: money(Number(result.totals.debit ?? 0)), tone: "neutral", helper: "Movimientos del libro diario" }),
    credits: node("MetricCard", { label: "Créditos del período", value: money(Number(result.totals.credit ?? 0)), tone: "neutral", helper: "Movimientos del libro diario" }),
    records: node("DataTable", {
      title: "Saldo neto por cuenta", description, data: rows,
      columns: [
        { key: "account", label: "Cuenta" },
        { key: "debit", label: "Débitos", format: "dop" },
        { key: "credit", label: "Créditos", format: "dop" },
        { key: "debitBalance", label: "Saldo deudor", format: "dop" },
        { key: "creditBalance", label: "Saldo acreedor", format: "dop" },
      ],
      currency: "DOP", span: "wide",
    }),
  };
  return { root: "root", state: { business: { plan, today, source: "demo" } }, elements };
}

function buildDifferenceSpec(plan: BusinessPlan, result: ReturnType<typeof executeBusinessPlan>, today: string): DashboardSpec {
  const derived = plan.derived!;
  const left = plan.measures.find((measure) => businessMeasureKey(measure) === derived.numerator)!;
  const right = plan.measures.find((measure) => businessMeasureKey(measure) === derived.denominator)!;
  const format = moneyFields.has(left.field) ? "dop" : "number";
  const formula = `${left.label} − ${right.label}`;
  const selectedPeriod = plan.source === "stock" ? "Inventario actual" : plan.source === "payroll" ? "Empleados sin período asignado" : plan.dateRange ? `${plan.dateRange.from} – ${plan.dateRange.to}` : plan.month ?? periodLabel(plan.period, today);
  const scope = `${selectedPeriod} · datos simulados`;
  if (!result.rows.length) return emptySpec(plan, "No hay registros para calcular la diferencia solicitada.", scope);
  const calculate = (row: Record<string, string | number>): Record<string, string | number> => ({ ...row, difference: Number(row[derived.numerator]) - Number(row[derived.denominator]) });
  const raw = result.rows.map((row) => calculate({ ...row, ...Object.fromEntries(plan.measures.map((measure) => [businessMeasureKey(measure), result.aggregate([row], measure)])) }));
  const order = plan.orderBy ?? { field: plan.view === "line" ? plan.groupBy! : "difference", direction: plan.view === "line" ? "asc" as const : "desc" as const };
  let data = plan.groupBy ? result.grouped.map(calculate) : plan.view === "summary" ? [calculate(result.totals)] : raw;
  if (plan.groupBy) {
    const values = [...new Set(data.map((row) => String(row[plan.groupBy!])))].map((name) => {
      const records = result.rows.filter((row) => result.groupValue(row) === name);
      return calculate({ [plan.groupBy!]: name, ...Object.fromEntries(plan.measures.map((measure) => [businessMeasureKey(measure), result.aggregate(records, measure)])) });
    }).sort((a, b) => compareBusinessRows(a, b, order)).slice(0, plan.limit);
    const keys = values.map((row) => String(row[plan.groupBy!]));
    data = keys.flatMap((key) => data.filter((row) => String(row[plan.groupBy!]) === key));
  } else data = data.sort((a, b) => compareBusinessRows(a, b, order)).slice(0, plan.limit);
  const elements: Record<string, DashboardElement> = {};
  const children: string[] = [];
  const add = (id: string, type: string, props: Record<string, unknown>) => { elements[id] = node(type, props); children.push(id); };
  if (plan.view === "summary") add("difference", "MetricCard", { label: derived.label, value: format === "dop" ? money(Number(data[0].difference)) : number(Number(data[0].difference)), helper: formula, tone: "neutral" });
  if (["bar", "line"].includes(plan.view)) {
    const categories = plan.seriesBy ? [...new Set(data.map((row) => String(row[plan.seriesBy!])))].sort() : [];
    if (categories.length > 12) throw new Error("Demasiadas series para mostrar una diferencia legible.");
    const keys = [...new Set(data.map((row) => String(row[plan.groupBy!])))];
    const chartData = categories.length ? keys.map((name) => ({ name, ...Object.fromEntries(categories.map((category, index) => [`series${index}`, data.find((row) => String(row[plan.groupBy!]) === name && String(row[plan.seriesBy!]) === category)?.difference ?? null])) })) : data.map((row) => ({ name: String(row[plan.groupBy!]), difference: row.difference }));
    add("chart", plan.view === "line" ? "LineChartCard" : "BarChartCard", { title: plan.title, description: `${formula} · signo conservado · datos simulados`, data: chartData, xKey: "name", series: categories.length ? categories.map((label, index) => ({ key: `series${index}`, label, format })) : [{ key: "difference", label: derived.label, format }], format, ...(plan.view === "bar" ? { horizontal: true } : {}), span: "wide" });
  }
  const identities = plan.groupBy ? [plan.groupBy, ...(plan.seriesBy ? [plan.seriesBy] : [])] : plan.view === "table" ? erpFields[plan.source].dimensions.filter((field) => ["id", "productId", "product", "warehouse", "employee", "customer", "supplier", "date", "period", "department"].includes(field)) : [];
  add("records", "DataTable", { title: plan.title, description: `${formula} · ${data.length} resultados visibles · valores negativos conservados`, data, columns: [...identities.map((key) => ({ key, label: key === "id" && plan.source === "stock" ? "SKU" : key === "product" ? "Producto" : key === "warehouse" ? "Almacén" : groupLabels[key] ?? key })), ...plan.measures.map((measure) => ({ key: businessMeasureKey(measure), label: measure.label, format })), { key: "difference", label: derived.label, format }], span: "wide", ...(format === "dop" ? { currency: "DOP" } : {}) });
  elements.records.props.primaryValueKey = "difference";
  if (plan.view === "summary" && !plan.groupBy) elements.records.props.rowLabel = "Total del período solicitado";
  elements.root = { type: "TableFocus", props: { title: plan.title, subtitle: scope, periodLabel: selectedPeriod }, children };
  return { root: "root", state: { business: { plan, today, source: "demo" } }, elements };
}

function buildRatioSpec(plan: BusinessPlan, result: ReturnType<typeof executeBusinessPlan>, today: string): DashboardSpec {
  const derived = plan.derived!;
  const percentage = (row: Record<string, unknown>): number | null => {
    const numerator = Number(row[derived.numerator]), denominator = Number(row[derived.denominator]);
    return Number.isFinite(numerator) && Number.isFinite(denominator) && denominator !== 0 ? numerator / denominator * 100 : null;
  };
  const scope = plan.source === "payroll" ? "Nómina de empleados · sin período asignado · datos simulados" : `${plan.dateRange ? `${plan.dateRange.from} – ${plan.dateRange.to}` : plan.month ?? periodLabel(plan.period, today)} · datos simulados`;
  if (!result.rows.length) return emptySpec(plan, "No hay registros con el período y filtros solicitados para calcular el porcentaje.", scope);
  const elements: Record<string, DashboardElement> = {};
  const children: string[] = [];
  const add = (id: string, type: string, props: Record<string, unknown>) => { elements[id] = node(type, props); children.push(id); };
  const numeratorMeasure = plan.measures.find((measure) => businessMeasureKey(measure) === derived.numerator)!;
  const denominatorMeasure = plan.measures.find((measure) => businessMeasureKey(measure) === derived.denominator)!;
  const formula = `${numeratorMeasure.label} ÷ ${denominatorMeasure.label} × 100`;
  const totalPercentage = percentage(result.totals);
  const order = plan.orderBy ?? { field: plan.view === "line" ? plan.groupBy! : "ratioPercent", direction: plan.view === "line" ? "asc" as const : "desc" as const };
  const groupName = (field: string) => plan.timeGrain && ["date", "period"].includes(field) ? timeLabels[plan.timeGrain] : groupLabels[field] ?? field;
  type RatioRow = Record<string, string | number | null>;
  const rawRows = result.rows.map((row): RatioRow => {
    const operands = Object.fromEntries(plan.measures.map((measure) => [businessMeasureKey(measure), result.aggregate([row], measure)]));
    return { ...row, ...operands, ratioPercent: percentage(operands) };
  }).sort((a, b) => plan.orderBy ? compareBusinessRows(a, b, plan.orderBy) : String(b.date ?? b.period ?? b.id).localeCompare(String(a.date ?? a.period ?? a.id))).slice(0, plan.limit);
  const distinctEntities = plan.measures.some((measure) => measure.aggregation === "distinctCount");
  let data: RatioRow[] = (plan.groupBy ? result.grouped : plan.view === "table" && !distinctEntities ? rawRows : [result.totals]).map((row, index) => ({ ...row, id: String(row.id ?? (plan.groupBy ? [row[plan.groupBy], ...(plan.seriesBy ? [row[plan.seriesBy]] : [])].join(" · ") : plan.view === "summary" || plan.view === "pie" || distinctEntities ? "Total del período" : index + 1)), ratioPercent: percentage(row) }));
  if (plan.groupBy) {
    const groups = new Map<string, RatioRow[]>();
    for (const row of data) { const key = String(row[plan.groupBy]); groups.set(key, [...(groups.get(key) ?? []), row]); }
    const keys = [...groups.keys()].sort((a, b) => {
      const value = (key: string) => {
        const records = result.rows.filter((row) => result.groupValue(row) === key);
        const operands = Object.fromEntries(plan.measures.map((measure) => [businessMeasureKey(measure), result.aggregate(records, measure)]));
        return { [plan.groupBy!]: key, ...operands, ratioPercent: percentage(operands) };
      };
      return compareBusinessRows(value(a), value(b), order);
    }).slice(0, plan.limit);
    data = keys.flatMap((key) => groups.get(key)!);
    if (["bar", "line"].includes(plan.view)) {
      const categories = plan.seriesBy ? [...new Set(data.map((row) => String(row[plan.seriesBy!])))].sort() : [];
      if (categories.length > 12) throw new Error("Hay demasiadas series para un gráfico legible; filtra el desglose solicitado.");
      const series = categories.length ? categories.map((label, index) => ({ key: `series${index}`, label, format: "percent" })) : [{ key: "ratioPercent", label: derived.label, format: "percent" }];
      const chartData = categories.length ? keys.map((key) => ({ name: key, ...Object.fromEntries(categories.map((category, index) => [`series${index}`, data.find((row) => String(row[plan.groupBy!]) === key && String(row[plan.seriesBy!]) === category)?.ratioPercent ?? null])) })) : data.map((row) => ({ name: String(row[plan.groupBy!]), ratioPercent: row.ratioPercent }));
      add("chart", plan.view === "line" ? "LineChartCard" : "BarChartCard", { title: plan.title, description: `${formula} · calculado después de agrupar${plan.view === "line" && keys.length === 1 ? " · solo un intervalo disponible; no permite inferir una tendencia" : ""} · denominador cero = sin porcentaje`, data: chartData, xKey: "name", series, format: "percent", ...(plan.view === "bar" ? { horizontal: true } : {}), span: "wide" });
    }
  }
  if (plan.view === "pie") {
    const partition = accountingRatioPartition(plan);
    if (data.length > 12) throw new Error("Hay demasiadas tartas para un lienzo legible; filtra el desglose.");
    for (const [index, row] of data.entries()) {
      const numerator = Number(row[derived.numerator]), denominator = Number(row[derived.denominator]);
      if (numerator < 0 || denominator < 0 || numerator > denominator || !Number.isFinite(numerator) || !Number.isFinite(denominator)) throw new Error("Las porciones deben ser importes aditivos no negativos del mismo total.");
      if (!denominator) continue;
      add(`pie${index}`, "PieChartCard", { title: plan.groupBy ? `${row.id} · ${derived.label}` : plan.title, description: `${numeratorMeasure.label} frente a ${partition?.label.toLowerCase() ?? `lo restante de ${denominatorMeasure.label.toLowerCase()}`} · partes del mismo total · datos simulados`, data: [{ name: numeratorMeasure.label, value: numerator }, { name: partition?.label ?? "Resto", value: denominator - numerator }], nameKey: "name", valueKey: "value", format: moneyFields.has(numeratorMeasure.field) ? "dop" : "number", unitLabel: denominatorMeasure.label, span: data.length > 1 && (data.length % 2 === 0 || index !== data.length - 1) ? "half" : "wide" });
    }
    if (!children.length) return emptySpec(plan, "El total solicitado es cero; no existe una distribución verificable para dibujar la tarta.", scope);
  }
  if (plan.view === "summary") add("ratio", "MetricCard", { label: derived.label, value: totalPercentage === null ? "—" : `${number(totalPercentage)}%`, tone: "neutral", helper: totalPercentage === null ? "Denominador cero; porcentaje no definido" : formula });
  const dimensionFields = plan.groupBy ? [plan.groupBy, ...(plan.seriesBy ? [plan.seriesBy] : [])] : plan.view === "table" && !distinctEntities ? erpFields[plan.source].dimensions.filter((field) => ["id", "productId", "customer", "employee", "department", "date", "period", "product", "supplier"].includes(field)) : [];
  add("records", "DataTable", { title: plan.groupBy ? `Base del cálculo por ${dimensionFields.map(groupName).join(" y ")}` : "Base del cálculo", description: `${formula} · ${result.rows.length} registros coincidentes · cero en la base = —, nunca 0%`, data,
    columns: [...dimensionFields.map((key) => ({ key, label: key === "id" ? "Referencia" : key === "employee" ? "Empleado" : groupName(key) })), ...plan.measures.map((measure) => ({ key: businessMeasureKey(measure), label: measure.label, format: moneyFields.has(measure.field) ? "dop" : "number" })), { key: "ratioPercent", label: derived.label, format: "percent" }], ...(moneyFields.has(numeratorMeasure.field) ? { currency: "DOP" } : {}), span: "wide" });
  elements.records.props.primaryValueKey = "ratioPercent";
  if (!plan.groupBy && !dimensionFields.length) elements.records.props.rowLabel = "Porcentaje solicitado";
  elements.root = { type: plan.groupBy ? "TableFocus" : "AnalysisGrid", props: { title: plan.title, subtitle: scope, periodLabel: plan.source === "payroll" ? "Sin período asignado" : plan.dateRange ? `${plan.dateRange.from} – ${plan.dateRange.to}` : plan.month ?? periodLabel(plan.period, today) }, children };
  return { root: "root", state: { business: { plan, today, source: "demo" } }, elements };
}

function emptySpec(plan: BusinessPlan, reason: string, scope: string): DashboardSpec {
  return { root: "root", state: { business: { plan, source: "demo", empty: true } }, elements: {
    root: { type: "AnalysisGrid", props: { title: plan.title, subtitle: scope }, children: ["empty"] },
    empty: node("FindingCard", { label: "Sin datos del período", title: "No hay una cifra verificable", body: reason, value: "—", valueLabel: "Sin resultado" }),
  } };
}

export function businessFidelityIssue(intent: string, spec: DashboardSpec): string | null | undefined {
  const plan = planBusinessQuestion(intent);
  const marker = spec.state?.business as { plan?: BusinessPlan; today?: string; contextPeriod?: BusinessContextPeriod } | undefined;
  if (marker?.plan) {
    const explicitMeasuresIssue = explicitMeasureRequestIssue(marker.plan, intent);
    if (explicitMeasuresIssue) return explicitMeasuresIssue;
  }
  const availabilityIssue = businessSourceAvailabilityIssue(intent);
  if (availabilityIssue) return availabilityIssue;
  const partitionIssue = accountingPieRequestIssue(marker?.plan, intent);
  if (partitionIssue) return partitionIssue;
  const marginIssue = grossMarginRequestIssue(marker?.plan, intent);
  if (marginIssue) return marginIssue;
  const ratioIssue = measureRatioRequestIssue(marker?.plan, intent);
  if (ratioIssue) return ratioIssue;
  const differenceIssue = measureDifferenceRequestIssue(marker?.plan, intent);
  if (differenceIssue) return differenceIssue;
  const productIssue = rowProductRequestIssue(marker?.plan, intent);
  if (productIssue) return productIssue;
  if (!plan && !marker?.plan) return undefined;
  const requested = normal(intent);
  const contextualPlan = plan && marker?.contextPeriod ? applyBusinessContextPeriod(plan, intent, marker.contextPeriod) : plan;
  const selected = contextualPlan ?? marker?.plan;
  if (selected && (isPieChartQuestion(intent) && selected.view !== "pie" || requestedPieChartStyle(intent) && selected.chartStyle !== requestedPieChartStyle(intent) || /grafic[oa].*barras?|barras?.*grafic[oa]/.test(requested) && selected.view !== "bar" || /grafic[oa].*lineas?|lineas?.*grafic[oa]/.test(requested) && selected.view !== "line")) return "La visualización no coincide con el gráfico solicitado.";
  if (!plan && marker?.plan) {
    const issue = validateBusinessPlan(marker.plan);
    if (issue) return issue;
    const expected = buildBusinessSpec(marker.plan, demoErpProvider, marker.today ?? demoToday);
    return JSON.stringify(spec.elements) === JSON.stringify(expected.elements) ? null : "Las cifras o la visualización no coinciden con los registros consultados.";
  }
  if (!marker?.plan || !contextualPlan || !businessPlansPreserveRequest(contextualPlan, marker.plan)) return "La respuesta no conserva la consulta de negocio solicitada.";
  const expected = buildBusinessSpec(marker.plan, demoErpProvider, marker.today ?? demoToday);
  if (JSON.stringify(withoutPresentationCopy(spec.elements)) !== JSON.stringify(withoutPresentationCopy(expected.elements))) return "Las cifras, filtros o visualizaciones no coinciden con los registros del período.";
  return null;
}

/** Reject requests whose required business evidence is absent before a model can guess another source. */
export function businessSourceAvailabilityIssue(intent: string): string | null {
  if (isAttendanceAbsenceQuestion(intent) && !demoErpProvider.list("attendance").some((row) => normalizeErpQuestion(String(row.status ?? "")) === "ausente")) {
    return "No hay una fuente verificable de ausencias: las marcaciones disponibles no distinguen una falta de un día sin registro. Hace falta cruzar el calendario laboral o el módulo de ausencias; para calcular una tasa también se necesitan jornadas u horas programadas.";
  }
  return null;
}

function withoutPresentationCopy(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutPresentationCopy);
  if (!value || typeof value !== "object") return value;
  const object = value as Record<string, unknown>;
  const presentationKeys = new Set(["title", "description", "helper", "subtitle", "periodLabel", "rowLabel", "columnLabel", "measureLabel"]);
  return Object.fromEntries(Object.entries(object)
    .filter(([key]) => !presentationKeys.has(key) && !(key === "label" && "key" in object && "format" in object))
    .map(([key, item]) => [key, withoutPresentationCopy(item)]));
}

function businessPlansPreserveRequest(expected: BusinessPlan, actual: BusinessPlan): boolean {
  const matrix = ["matrix", "heatmap"].includes(expected.view) && expected.view === actual.view;
  const sameAxes = expected.groupBy === actual.groupBy && expected.seriesBy === actual.seriesBy;
  const transposedAxes = matrix && expected.groupBy === actual.seriesBy && expected.seriesBy === actual.groupBy;
  const sameMeasures = (measures: BusinessPlan["measures"]) => measures.map(({ field, as, aggregation, filters, axis }) => ({ field, as, aggregation: aggregation ?? "sum", filters: filters ?? [], axis: axis ?? null }));
  return expected.source === actual.source
    && expected.period === actual.period
    && expected.month === actual.month
    && JSON.stringify(expected.dateRange) === JSON.stringify(actual.dateRange)
    && JSON.stringify(expected.timeRange) === JSON.stringify(actual.timeRange)
    && JSON.stringify(sameMeasures(expected.measures)) === JSON.stringify(sameMeasures(actual.measures))
    && JSON.stringify(expected.filters ?? []) === JSON.stringify(actual.filters ?? [])
    && (sameAxes || transposedAxes)
    && expected.view === actual.view
    && expected.limit === actual.limit
    && expected.timeGrain === actual.timeGrain
    && JSON.stringify(expected.orderBy) === JSON.stringify(actual.orderBy)
    && JSON.stringify(expected.derived) === JSON.stringify(actual.derived)
    && Boolean(expected.comparePreviousMonth) === Boolean(actual.comparePreviousMonth);
}
