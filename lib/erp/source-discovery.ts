import { demoErpProvider, type ErpCollection } from "@/lib/erp/demo";
import { isPieChartQuestion, normalizeErpQuestion } from "@/lib/erp/question-language";
import { isMeasureRatioQuestion } from "@/lib/erp/measure-ratio";
import { isGrossMarginQuestion } from "./sales-financials";

export const businessSources = ["purchaseOrders", "purchaseLines", "salesOrders", "salesLines", "vendorBills", "customerInvoices", "creditNotes", "posTickets", "expenseEntries", "journalEntries", "stock", "payroll", "payrollRuns", "payrollCostLines", "payrollCostAllocations", "payrollTaxPayments", "attendance"] as const satisfies readonly ErpCollection[];

/** Descriptions are semantic context, not authorization to fabricate missing fields or data. */
export const sourceDescriptions: Record<ErpCollection, string> = {
  purchaseOrders: "Órdenes de compra a proveedores; compromiso de compra, no pago ni factura.",
  purchaseLines: "Líneas de órdenes de compra con producto y SKU identificables, proveedor, orden padre, fecha, cantidad, costo unitario y subtotal. Cada subtotal de línea suma exactamente al importe de su orden; costo unitario no es aditivo.",
  salesOrders: "Órdenes de venta a clientes con vendedor responsable; amount es valor comprometido de la orden, no necesariamente cobrado ni facturado.",
  salesLines: "Líneas vendidas por producto, SKU, cliente, vendedor responsable y fecha; quantity y subtotal. unitCostAtSale es el costo histórico simulado de esa venta, NO costo actual de stock. costOfSales=quantity*unitCostAtSale y grossProfit=subtotal-costOfSales se calculan por línea antes de sumar. Utilidad BRUTA, no neta ni cierre contable.",
  vendorBills: "Facturas recibidas de proveedores; importe, estado y fecha de vencimiento.",
  customerInvoices: "Facturas emitidas a clientes; facturación, estado de cobro y vencimiento.",
  creditNotes: "Notas de crédito emitidas a clientes; importe, aplicado y remanente.",
  posTickets: "Tickets de punto de venta cobrados; fecha, hora exacta, cajera identificada, caja y medio de pago. Son cobros POS, no facturas emitidas.",
  expenseEntries: "Gastos registrados; categoría, descripción e importe.",
  journalEntries: "Asientos contables; cuenta, débito y crédito, sin cierre financiero completo.",
  stock: "Existencias actuales por producto y almacén; disponible, mínimo y costo unitario.",
  payroll: "Empleados con departamento y nómina bruta, deducciones y neta; SIN fecha ni período.",
  payrollRuns: "Nóminas mensuales cerradas; bruto, neto, aportes y costo empresa; SIN departamento ni empleado.",
  payrollCostLines: "Detalle mensual de partidas aditivas del costo empresarial de nómina, con categoría, importe y base contable. Las categorías disponibles dependen de la fuente conectada; la muestra incluye salario base, comisiones, horas extra, TSS e INFOTEP patronales, pero esos nombres no son un catálogo cerrado. En la muestra, el total mensual reconcilia con employerCost de payrollRuns. No incluye retenciones del empleado ni gastos generales.",
  payrollCostAllocations: "Costo empresarial mensual de nómina por departamento y categoría. En esta muestra, las categorías se asignan proporcionalmente al salario bruto de cada departamento; sus sumas reconcilian con payrollCostLines y payrollRuns. No equivale a importes reales de empleados ni a una atribución contable de Odoo.",
  payrollTaxPayments: "Pagos mensuales de TSS e INFOTEP patronal; fecha, estado e importe.",
  attendance: "Marcaciones de empleados por fecha y departamento; estado de puntualidad.",
};

export function isMonthlyPayrollDepartmentQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  if (!/nomina|planilla|salarios?|sueldos?|remuneracion|costo de personal/.test(text) || !/departamentos?/.test(text)) return false;
  if (/\bnet[oa]\b|\bbrut[oa]\b/.test(text)) return false;
  const asksDistribution = /distribu|repart|participacion|anillo|tarta|pie|donut|categorias?|componentes?/.test(text);
  const asksComponentTable = /\b(?:tabla|lista|listado)\b/.test(text) && /\b(?:salario|comisiones?|horas?\s+extra|impuestos?|tss|infotep|rubros?|partidas?)\b/.test(text);
  const asksPeriod = /este mes|mes actual|mes anterior|mes pasado|por mes|mes a mes|mensual|trimestre|trimestral|por ano|anual|evolucion|tendencia|20\d{2}-(?:0[1-9]|1[0-2])|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre/.test(text);
  const asksEmployerCost = /costo(?:s)?(?: empresarial| patronal)? de nomina|costo de personal|aportes? patronales?|cargas sociales|costo empresa/.test(text);
  return (asksDistribution || asksComponentTable) && (asksPeriod || asksEmployerCost || !/\b(?:hoy|ayer)\b/.test(text));
}

export function requestedPayrollComponentCategories(intent: string): string[] {
  const text = normalizeErpQuestion(intent);
  const categories: string[] = [];
  if (/salario base|sueldo base|salarios?|sueldos?/.test(text)) categories.push("Salario base");
  if (/comisiones?/.test(text)) categories.push("Comisiones");
  if (/horas? extras?|sobretiempo|horas extraordinarias/.test(text)) categories.push("Horas extra");
  if (/\btss\b/.test(text)) categories.push("TSS patronal");
  if (/infotep/.test(text)) categories.push("INFOTEP patronal");
  if (/impuestos?|aportes?|cargas sociales/.test(text) && !categories.some((category) => ["TSS patronal", "INFOTEP patronal"].includes(category))) categories.push("TSS patronal", "INFOTEP patronal");
  return [...new Set(categories)];
}

export type BusinessTimeGrain = "day" | "week" | "month" | "quarter" | "year";

export function requestedMatrixView(intent: string): "matrix" | "heatmap" | undefined {
  const text = normalizeErpQuestion(intent);
  if (/mapa de calor|heat\s?map/.test(text)) return "heatmap";
  if (/tabla dinamica|tabla cruzada|matriz|pivot/.test(text)) return "matrix";
  return undefined;
}

export function requestedBusinessTimeGrain(intent: string): BusinessTimeGrain | undefined {
  const text = normalizeErpQuestion(intent);
  if (/crec|variacion/.test(text)) return undefined;
  if (/por trimestre|cada trimestre|trimestral/.test(text)) return "quarter";
  if (/por semana|cada semana|semanal/.test(text)) return "week";
  if (/por ano|cada ano|anual/.test(text)) return "year";
  if (/por mes|cada mes|mes a mes|mensual/.test(text)) return "month";
  if (/por dia|cada dia|diari[oa]/.test(text)) return "day";
  return undefined;
}

export function isPayrollTaxPaymentQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return /\b(?:tss|infotep)\b/.test(text) && /\b(?:pagos?|pagado|pagada|pagaron|desembolsos?|abonos?)\b/.test(text);
}

export function isMonthlyPayrollTaxPaymentTrend(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return isPayrollTaxPaymentQuestion(intent)
    && /\btss\b.*\binfotep\b|\binfotep\b.*\btss\b/.test(text)
    && requestedBusinessTimeGrain(intent) === "month";
}

export function isLateArrivalQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return /\b(?:tardanzas?\w*|llegadas?\s+tarde|llegaron\s+tarde|llegar\s+tarde)\b/.test(text);
}

export function isAttendanceAbsenceQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return /\b(?:ausencias?|ausentismo|inasistencias?)\b/.test(text)
    || /\bfaltas?\b/.test(text) && /emplead|personal|trabajador|laboral|asistencia|departamento/.test(text);
}

/** Explicit breakdown dimensions and explicitly requested table identity columns. */
export function requestedBusinessDimensions(intent: string): string[] {
  const text = normalizeErpQuestion(intent);
  const marker = text.match(/\bpor\b|cada|segun|desglos|distribu|repart|composicion/);
  const breakdown = marker ? text.slice(marker.index) : /\b(?:filas?|columnas?)\b/.test(text) ? text : "";
  const columns = text.match(/\b(?:con|incluye|incluyendo|que muestre|mostrando)\b(.+)$/)?.[1] ?? "";
  const aliases: [string, RegExp][] = [
    ["employee", /\b(?:empleados?|trabajadores?|personas?)\b/], ["department", /\bdepartamentos?\b/], ["category", /\b(?:categorias?|rubros?|componentes?)\b/],
    ["salesperson", /vendedor(?:es)?|vendedora(?:s)?|representantes? comerciales?|ejecutivos? de cuenta/],
    ["cashier", /cajer[oa]s?/], ["register", /cajas? (?:registradoras?|del punto de venta|pos)/], ["paymentMethod", /metodos? de pago|formas? de pago/],
    ["warehouse", /almacenes|almacen/], ["product", /productos?|articulos?/],
    ["customer", /clientes?/], ["supplier", /proveedor(?:es)?|suplidor(?:es)?/], ["account", /cuentas?(?: contables?)?/],
    ["status", /estados?/], ["date", /por (?:dia|fecha)|cada dia|diari[oa]/],
    ["type", /\btss\b.*\binfotep\b|\binfotep\b.*\btss\b|por tipo de impuesto/],
    ["period", /por mes|cada mes|mes a mes|mensual/],
    ["week", /por semana|cada semana|semanal/], ["quarter", /por trimestre|cada trimestre|trimestral/],
    ["year", /por ano|cada ano|anual/],
  ];
  const grain = requestedBusinessTimeGrain(intent);
  const dimensions = new Set(aliases.filter(([field, pattern]) => (!["period", "week", "quarter", "year"].includes(field) || Boolean(grain)) && pattern.test(["date", "period", "week", "quarter", "year"].includes(field) ? text : breakdown)).map(([field]) => field));
  if (/\blineas? de (?:ordenes? de )?compras?\b/.test(text)) {
    for (const [field, pattern] of aliases) if (["product", "supplier"].includes(field) && pattern.test(columns)) dimensions.add(field);
  }
  if (/\btss\b.*\binfotep\b|\binfotep\b.*\btss\b/.test(text)) dimensions.add("type");
  if (dimensions.has("salesperson")) dimensions.delete("employee");
  if (/\bnombres?\b/.test(columns) && (/\b(?:empleados?|trabajadores?|personas?|personal)\b/.test(text) || /\bdepartamentos?\b/.test(columns))) dimensions.add("employee");
  if (/\b(?:departamentos?|areas?)\b/.test(columns)) dimensions.add("department");
  return aliases.map(([field, pattern]) => ({ field, index: pattern.exec(breakdown)?.index ?? pattern.exec(text)?.index ?? Number.MAX_SAFE_INTEGER }))
    .filter(({ field }) => dimensions.has(field))
    .sort((left, right) => left.index - right.index)
    .map(({ field }) => field);
}

export function isPayrollCostBreakdownQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  if (!/nomina|planilla|payroll|salarios?|sueldos?|remuneraciones?|costos? de personal/.test(text) || /\b(?:vs|versus)\b|compras?.*ventas?|ventas?.*compras?/.test(text)) return false;
  if (/distribu|composicion|desglose|repart/.test(text) && !/departamentos?|empleados?|net[oa]|retenciones|descuentos/.test(text)) return true;
  if (/\bpor\s+(?:rubros?|categorias?|partidas?|componentes?)\b/.test(text)) return true;
  const mentions = [/salarios?|sueldos?/, /comisiones?/, /horas? extras?/, /impuestos?|aportes?|tss|infotep/].filter((pattern) => pattern.test(text)).length;
  return mentions >= 2 || mentions > 0 && /categorias?|rubros?|partidas?|componentes?|desglose|distribu|composicion|participacion|repart/.test(text) || /gastos?|costos?/.test(text) && /categorias?|rubros?|partidas?|componentes?|desglose|distribu|composicion/.test(text);
}

/** Components only present in the monthly payroll-cost ledger, not employee gross/net rows. */
export function payrollCostDetailCategory(intent: string, availableCategories: readonly string[] = [...new Set(demoErpProvider.list("payrollCostLines").map((row) => String(row.category ?? "")).filter(Boolean))]): string | null {
  const text = normalizeErpQuestion(intent);
  if (!/nomina|planilla|payroll/.test(text) || /departamentos?|empleados?|\b(?:vs|versus)\b|compras?|ventas?|crecim|variacion/.test(text)) return null;
  const commission = /comisiones?/.test(text);
  const overtime = /horas? extras?/.test(text);
  const matches = new Set<string>();
  if (commission) matches.add("Comisiones");
  if (overtime) matches.add("Horas extra");

  // Resolve a specific component from the source's real category catalog. Requiring
  // the entire normalized label avoids accidentally matching generic words such as
  // "base", "aporte" or "beneficios" to an unrelated payroll component.
  for (const category of new Set(availableCategories)) {
    const normalizedCategory = normalizeErpQuestion(category).trim();
    if (normalizedCategory.length >= 4 && text.includes(normalizedCategory)) matches.add(category);
  }
  return matches.size === 1 ? [...matches][0] : null;
}

/** Restrict obvious requests, but give the planner the whole catalog for novel wording. */
export function discoverBusinessSources(intent: string, payrollCategories?: readonly string[]): ErpCollection[] {
  const text = normalizeErpQuestion(intent);
  if (/ventas?|vend/.test(text) && /vendedor(?:es)?|vendedora(?:s)?|representantes? comerciales?|ejecutivos? de cuenta/.test(text)) return /productos?|articulos?|skus?/.test(text) ? ["salesLines"] : ["salesOrders"];
  if (isGrossMarginQuestion(intent)) return ["salesLines"];
  if (/costos? (?:de (?:las )?)?ventas?|costos?.*productos? vendidos?/.test(text)) return ["salesLines"];
  if (isMeasureRatioQuestion(intent) && /nomina|salarios?|sueldos?|personal/.test(text) && /aportes?|patronal|impuestos?|tss|infotep/.test(text)) return ["payrollRuns"];
  if (isMonthlyPayrollDepartmentQuestion(intent)) return ["payrollCostAllocations"];
  if (isPayrollCostBreakdownQuestion(intent)) return ["payrollCostLines"];
  if (payrollCostDetailCategory(intent, payrollCategories)) return ["payrollCostLines"];
  const purchaseLineItems = /lineas? de (?:ordenes? de )?compras?|productos? (?:comprados?|adquiridos?)|articulos? comprados?/.test(text)
    || /compras?/.test(text) && /costo(?:s)? unitario|precio unitario/.test(text) && /productos?|articulos?|cantidad/.test(text);
  const purchaseLineChart = /grafic(?:o|a|ar)?\s+(?:de\s+)?lineas?\s+de\s+compras?/.test(text);
  if (purchaseLineItems && !purchaseLineChart) return ["purchaseLines"];
  if (/\bordenes? de compra\b/.test(text)) return ["purchaseOrders"];
  if (/cajer[oa]s?/.test(text) || /ventas? de la ultima hora|ventas? en la ultima hora/.test(text)) return ["posTickets"];
  if (/notas? de credito|devolucion(?:es)? de factur/.test(text)) return ["creditNotes"];
  if (isPayrollTaxPaymentQuestion(intent)) return ["payrollTaxPayments"];
  if (/\b(?:tss|infotep)\b/.test(text)) return ["payrollTaxPayments", "payrollRuns"];
  if (/impuesto|aportes?|patronal/.test(text) && /nomina|salarios?|sueldos?|personal/.test(text)) return ["payrollTaxPayments", "payrollRuns"];
  if (/nomina|salarios?|sueldos?|remuneracion|personal/.test(text) && /departamentos?|empleados?/.test(text)) return ["payroll"];
  if (/nomina|salarios?|sueldos?|remuneracion/.test(text) && /crec|variacion|mes anterior|mes pasado|mensual/.test(text)) return ["payrollRuns"];
  if (/nomina|salarios?|sueldos?|remuneracion/.test(text)) return ["payroll", "payrollRuns"];
  if (/gastos?|egresos?|desembolsos?/.test(text)) return ["expenseEntries"];
  if (/punto de venta|\bpos\b|tickets?|cajas? registrador/.test(text)) return ["posTickets"];
  if (/sin stock|inventario|existencias?|almac[eé]n(?:es)?/.test(text)) return ["stock"];
  if (/asistencia|marcaciones?|ponches?|puntualidad/.test(text) || isLateArrivalQuestion(intent) || isAttendanceAbsenceQuestion(intent)) return ["attendance"];
  if (/empleados?|trabajadores?/.test(text)) return ["payroll"];
  if (/unidades?|cantidades?|volumen/.test(text) && /ventas?|vend/.test(text)) return ["salesLines"];
  if (/productos?|articulos?|skus?/.test(text) && /vendid|ventas?/.test(text)) return ["salesLines"];
  if (/productos?|articulos?|skus?/.test(text)) return ["stock", "salesLines"];
  if (/proveedores?|suplidores?/.test(text) && /factur|cuentas? por pagar|deudas?/.test(text)) return ["vendorBills"];
  if (/compras?|proveedores?|suplidores?/.test(text)) return ["purchaseOrders", "vendorBills"];
  if (/clientes?|usuarios?/.test(text) && /factur|cuentas? por cobrar|deudas?/.test(text)) return ["customerInvoices"];
  if (/facturas?/.test(text) && /pagad|cobrad|emitid/.test(text)) return ["customerInvoices", "vendorBills"];
  if (/ventas?/.test(text)) return ["salesOrders", "salesLines", "customerInvoices"];
  if (/asientos?|contab|libro diario|balance de comprobacion|trial balance|saldos? (?:deudores?|acreedores?)/.test(text)) return ["journalEntries"];
  return [...businessSources];
}

export function looksLikeBusinessQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  if (/\b(?:mrr|churn|cohort|retention|retencion|lifetime value|l[t]?v)\b|clientes?.*riesgo|riesgo.*clientes?/.test(text)) return false;
  // Visualization names and direct catalog-domain phrases must reach semantic planning,
  // even when users omit an introductory verb such as "muéstrame" or "gráfico".
  if (isPieChartQuestion(intent) || /\b(?:matriz|pivot|heatmap)\b|notas? de credito|asientos?|libro diario|balance de comprobacion|trial balance|saldos? (?:deudores?|acreedores?)|ponches?|marcaciones?/.test(text)) return true;
  return /\b(?:muestr\w*|ensen\w*|dame|quiero|necesito|grafic\w*|tabla|lista|top|cuanto\w*|cual\w*|quien\w*|como|que|compar\w*|analiz\w*|distribucion|porcentaje|participacion|tendencia|evolucion|total|promedio|ultim\w*|ventas?|compras?|nomina|inventario|facturas?|clientes?|proveedores?|suplidores?|productos?|gastos?|contabilidad|asistencia|ausentismo|inasistencias?|faltas?|stock|tardanzas?|tss|infotep|cajer[oa]s?)\b/.test(text);
}
