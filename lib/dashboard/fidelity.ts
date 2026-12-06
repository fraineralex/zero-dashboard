import { parseCustomerBillingRanking, parseRecentCustomerBilling } from "@/lib/ui-memory/registry";
import { parseErpIntent } from "@/lib/erp/intent";
import { businessFidelityIssue, businessSourceAvailabilityIssue } from "@/lib/erp/business-question";
import { crossModuleFidelityIssue, dynamicFidelityIssue, semanticFidelityIssue } from "@/lib/erp/query";
import { flexibleComparisonFidelityIssue } from "@/lib/erp/comparison";
import { multiBusinessFidelityIssue } from "@/lib/erp/multi-business";
import { isPieChartQuestion, normalizeErpQuestion, requestedPieChartStyle } from "@/lib/erp/question-language";
import { businessPlanDimensions, requestedDateRange, requestedFullMonth, requestedTimeRange, type BusinessPlan } from "@/lib/erp/business-question";
import { isMonthlyPayrollDepartmentQuestion, requestedBusinessDimensions, requestedBusinessTimeGrain } from "@/lib/erp/source-discovery";
import type { DashboardElement, DashboardSpec } from "@/types/analytics";
import { requestedMatrixView } from "@/lib/erp/source-discovery";
import { requestedOrderMode, requestedBusinessOrder, requestedRankingDimension } from "@/lib/erp/business-order";
import { measureRatioRequestIssue } from "@/lib/erp/measure-ratio";
import { extractAnalyticalViews, splitAnalyticalRequest } from "@/lib/dashboard/compound";
import { measureDifferenceRequestIssue } from "@/lib/erp/measure-difference";
import { rowProductRequestIssue } from "@/lib/erp/row-product";
import { requestedScatterView, scatterRequestIssue } from "@/lib/erp/scatter";
import { relationshipRequestIssue } from "@/lib/erp/relationships";
import { demoErpProvider, demoToday, type ErpReadProvider } from "@/lib/erp/demo";

const normalize = normalizeErpQuestion;
const rows = (element: DashboardElement | undefined) => Array.isArray(element?.props.data) ? element.props.data as Record<string, unknown>[] : [];

export function requestFidelityIssue(intent: string, spec: DashboardSpec, provider: ErpReadProvider = demoErpProvider): string | null {
  const sourceAvailabilityIssue = businessSourceAvailabilityIssue(intent);
  if (sourceAvailabilityIssue) return sourceAvailabilityIssue;
  if (splitAnalyticalRequest(intent).length > 1) {
    const parts = extractAnalyticalViews(intent, spec);
    if (!parts) return "Falta conservar cada una de las vistas solicitadas como un análisis independiente.";
    for (const part of parts) {
      const issue = requestFidelityIssue(part.intent, part.spec, provider);
      if (issue) return issue;
    }
    return null;
  }
  const matrixView = requestedMatrixView(intent);
  const relationshipIssue = relationshipRequestIssue((spec.state?.business as { plan?: BusinessPlan } | undefined)?.plan, intent);
  if (relationshipIssue) return relationshipIssue;
  if (requestedScatterView(intent)) {
    const plan = (spec.state?.business as { plan?: BusinessPlan } | undefined)?.plan;
    const issue = scatterRequestIssue(plan, intent);
    if (issue) return issue;
    if (!Object.values(spec.elements).some((element) => element.type === "ScatterChartCard")) return "Falta el gráfico de dispersión solicitado.";
  }
  if (matrixView && !Object.values(spec.elements).some((element) => element.type === "MatrixCard" && element.props.mode === matrixView)) return "Falta la matriz o el mapa de calor solicitado.";
  const multiIssue = multiBusinessFidelityIssue(intent, spec, provider);
  if (multiIssue !== undefined) return multiIssue;
  const value = normalize(intent);
  const requestsChart = requestedScatterView(intent) || isPieChartQuestion(intent) || /\b(?:grafico|chart|barras?|lineas?)\b/.test(value);
  const tableIsSupplemental = requestsChart && /\b(?:con|incluye|junto|ademas)\b.{0,50}\b(?:tabla|lista|listado)\b/.test(value);
  if (tableIsSupplemental && !Object.values(spec.elements).some((element) => element.type === "DataTable")) return "Se pidió una tabla de respaldo además del gráfico, pero no se incluyó.";
  const asksCohortExplorer = /(?:retencion|retention|churn|abandono)/.test(value)
    && /(?:cada cliente|por cliente|individual|each customer|per customer|customer.*trend|tendencia.*cliente)/.test(value)
    && [/(?:cohort|cohorte|signup|registro|alta)/, /plan/, /(?:country|pais)/].filter((pattern) => pattern.test(value)).length >= 2;
  if (asksCohortExplorer) {
    const explorer = Object.values(spec.elements).find((element) => element.type === "RetentionExplorer");
    const customers = Array.isArray(explorer?.props.data) ? explorer.props.data as Record<string, unknown>[] : [];
    if (!explorer || !customers.length) return "La vista debe incluir el explorador interactivo de clientes, no solo métricas agregadas.";
    const requiredDimensions = [
      [/(?:cohort|cohorte|signup|registro|alta)/, "cohort"],
      [/plan/, "plan"],
      [/(?:country|pais)/, "country"],
    ] as const;
    for (const [pattern, key] of requiredDimensions) {
      if (pattern.test(value) && customers.some((customer) => typeof customer[key] !== "string" || !customer[key])) return `Falta conservar la dimensión solicitada: ${key}.`;
    }
    if (customers.some((customer) => typeof customer.id !== "string" || typeof customer.name !== "string" || !Array.isArray(customer.history) || customer.history.length !== 12)) return "El explorador debe identificar cada cliente y conservar sus doce puntos mensuales.";
    if (customers.some((customer) => (customer.history as Record<string, unknown>[]).some((point) => typeof point.month !== "string" || point.retained !== null && typeof point.retained !== "boolean"))) return "El historial individual de retención no conserva meses elegibles y no elegibles correctamente.";
  }
  const erpScoped = Boolean(spec.state?.erp || spec.state?.business);
  const expectedRange = requestedDateRange(intent);
  const fullMonth = requestedFullMonth(intent);
  const businessPlan = (spec.state?.business as { plan?: BusinessPlan } | undefined)?.plan;
  const ratioIssue = measureRatioRequestIssue(businessPlan, intent);
  if (ratioIssue) return ratioIssue;
  const differenceIssue = measureDifferenceRequestIssue(businessPlan, intent);
  if (differenceIssue) return differenceIssue;
  const productIssue = rowProductRequestIssue(businessPlan, intent);
  if (productIssue) return productIssue;
  const orderMode = requestedOrderMode(intent);
  const hasValidatedLegacyRanking = Object.values(spec.elements).some((element) => element.type === "CustomerRanking" || element.type === "BillingLedger");
  if (orderMode && (businessPlan || ["lowest", "earliest"].includes(orderMode) && !hasValidatedLegacyRanking)) {
    if (!businessPlan) return "La selección solicitada requiere una consulta con orden explícito, no una vista preparada con otro ranking.";
    const order = requestedBusinessOrder(intent, businessPlan);
    if (!order || businessPlan.orderBy?.field !== order.field || businessPlan.orderBy?.direction !== order.direction) return "El orden de los resultados no coincide con el ranking solicitado.";
    const dimension = requestedRankingDimension(intent, businessPlan);
    if (dimension && !businessPlanDimensions(businessPlan).includes(dimension)) return "El ranking no identifica y agrupa a las entidades solicitadas.";
  }
  const requestedGrain = requestedBusinessTimeGrain(intent);
  const nativeErp = spec.state?.erp as { purpose?: string; collection?: string } | undefined;
  const nativeGrain = nativeErp?.purpose === "payrollMonthly" && nativeErp.collection === "payrollRuns" ? "month" : undefined;
  const asksJournalByAccount = /\b(?:asientos? contables?|libro diario|movimientos? contables?)\b/.test(value) && /\bpor cuentas?(?: contables?)?\b/.test(value);
  if (erpScoped && asksJournalByAccount && (businessPlan?.source !== "journalEntries" || businessPlan.groupBy !== "account")) return "La consulta contable debe agrupar los movimientos por cuenta, no mostrar una lista genérica de asientos.";
  if (erpScoped && /\b(?:asientos? contables?|libro diario|movimientos? contables?)\b/.test(value) && /\b(?:este mes|mes actual)\b/.test(value) && (!businessPlan || businessPlan.period !== "thisMonth" && businessPlan.month !== demoToday.slice(0, 7) && businessPlan.dateRange?.from !== `${demoToday.slice(0, 7)}-01`)) return "La consulta del libro diario debe respetar el período mensual solicitado.";
  if (erpScoped && /\b(?:asientos? contables?|libro diario|movimientos? contables?)\b/.test(value) && /\b(?:debito|debe)\b/.test(value) && /\b(?:credito|haber)\b/.test(value) && (businessPlan?.source !== "journalEntries" || !businessPlan.measures.some((measure) => measure.field === "debit") || !businessPlan.measures.some((measure) => measure.field === "credit"))) return "La vista debe conservar débito y crédito como medidas separadas del libro diario.";
  if (erpScoped && /balance de comprobacion|trial balance|saldos? deudores?|saldos? acreedores?/.test(value)) {
    const table = Object.values(spec.elements).find((element) => element.type === "DataTable");
    const columns = table?.props.columns as { key?: unknown }[] | undefined;
    const accountRows = table ? rows(table) : [];
    if (businessPlan?.source !== "journalEntries" || businessPlan.accountingBalance !== "periodMovements" || businessPlan.groupBy !== "account") return "El saldo contable debe agrupar los movimientos por cuenta.";
    if (!columns?.some((column) => column.key === "debitBalance") || !columns.some((column) => column.key === "creditBalance") || !accountRows.length || accountRows.some((row) => typeof row.debitBalance !== "number" || typeof row.creditBalance !== "number")) return "Faltan los saldos deudor y acreedor calculados por cuenta.";
    if (!String(table?.props.description ?? "").includes("No incluye saldos iniciales ni asientos de cierre")) return "La vista debe aclarar que el saldo es solo el movimiento neto del período.";
  }
  if (requestedGrain && (businessPlan?.timeGrain ?? ([businessPlan?.groupBy, businessPlan?.seriesBy].includes("period") ? "month" : [businessPlan?.groupBy, businessPlan?.seriesBy].includes("date") ? "day" : nativeGrain)) !== requestedGrain) return "La vista no agrupa los registros en la granularidad temporal solicitada.";
  const requestedDimensions = requestedBusinessDimensions(intent);
  const rawPurchaseLineColumns = businessPlan?.source === "purchaseLines" && businessPlan.view === "table" && !businessPlan.groupBy && !businessPlan.seriesBy
    && /lineas? de (?:ordenes? de )?compras?/.test(value)
    && Object.values(spec.elements).some((element) => element.type === "DataTable" && requestedDimensions.every((field) => ((element.props.columns as { key: string }[] | undefined) ?? []).some((column) => column.key === field)));
  if (requestedDimensions.length > 1 && requestedDimensions.some((field) => !businessPlan || !businessPlanDimensions(businessPlan).includes(field)) && !rawPurchaseLineColumns) return "La vista omite una dimensión del desglose solicitado.";
  const expectedTime = requestedTimeRange(intent);
  if (isMonthlyPayrollDepartmentQuestion(intent) && (businessPlan?.source !== "payrollCostAllocations" || ![businessPlan.groupBy, businessPlan.seriesBy].includes("department") || businessPlan.measures[0]?.field !== "amount")) return "La vista no distribuye el costo de nómina del período entre departamentos.";
  if (erpScoped && expectedTime && (businessPlan?.source !== "posTickets" || businessPlan.timeRange?.from !== expectedTime.from || businessPlan.timeRange?.to !== expectedTime.to)) return "La vista no filtra tickets POS por la hora exacta solicitada.";
  if (erpScoped && /cajer[oa]s?/.test(value)) {
    const cashierBreakdown = /por cajer[oa]s?|cada cajer[oa]|cajer[oa].*(?:mas|menos|mejor|peor)|compar.*cajer[oa]/.test(value);
    const identifiedTickets = !cashierBreakdown && businessPlan?.source === "posTickets" && businessPlan.view === "table" && !businessPlan.groupBy && Object.values(spec.elements).some((element) => element.type === "DataTable" && rows(element).length > 0 && rows(element).every((row) => Boolean(row.cashier)));
    if (!identifiedTickets && (businessPlan?.source !== "posTickets" || ![businessPlan.groupBy, businessPlan.seriesBy].includes("cashier"))) return "La vista no identifica ni compara a las cajeras.";
  }
  if (erpScoped && /ventas?|vend/.test(value) && /vendedor(?:es)?|vendedora(?:s)?|representantes? comerciales?|ejecutivos? de cuenta/.test(value)) {
    const salesLineBreakdown = businessPlan?.source === "salesLines" && requestedBusinessDimensions(value).includes("product");
    const sellerIsGrouped = businessPlan?.groupBy === "salesperson" || businessPlan?.seriesBy === "salesperson";
    if (!salesLineBreakdown && (businessPlan?.source !== "salesOrders" || businessPlan.groupBy !== "salesperson")) return "La vista debe agrupar los importes de órdenes por vendedor identificado.";
    if (salesLineBreakdown && !sellerIsGrouped) return "La vista debe conservar el vendedor junto con el detalle de producto vendido.";
    const table = Object.values(spec.elements).find((element) => element.type === "DataTable");
    if (!rows(table).length || !rows(table).every((row) => Boolean(row.salesperson)) || !table?.props.columns || !(table.props.columns as { label?: unknown }[]).some((column) => /vendedor/i.test(String(column.label)))) return "Falta mostrar el nombre del vendedor en los resultados.";
  }
  if (erpScoped && expectedRange && (fullMonth && businessPlan?.month === fullMonth && businessPlan?.period === "all" ? false : businessPlan?.dateRange?.from !== expectedRange.from || businessPlan?.dateRange?.to !== expectedRange.to)) return "La vista no aplica el rango de fechas solicitado a los registros.";
  if (erpScoped && /\b(?:promedio|media|average)\b/.test(value) && businessPlan?.measures[0]?.aggregation !== "average") return "La vista no calcula el promedio de los registros solicitados.";
  if (erpScoped && /\b(?:unicos?|distintos?|diferentes?|unique)\b/.test(value) && businessPlan?.measures[0]?.aggregation !== "distinctCount") return "La vista no cuenta las entidades distintas solicitadas.";
  const businessIssue = businessFidelityIssue(intent, spec);
  if (businessIssue !== undefined) return businessIssue;
  const crossModuleIssue = crossModuleFidelityIssue(intent, spec);
  if (crossModuleIssue !== undefined) return crossModuleIssue;
  const flexibleIssue = flexibleComparisonFidelityIssue(intent, spec);
  if (flexibleIssue !== undefined) return flexibleIssue;
  if (/\b(?:punto de venta|terminal(?:es)? de venta|pos)\b/.test(value)) {
    const erp = spec.state?.erp as { collection?: string } | undefined;
    const records = rows(Object.values(spec.elements).find((element) => element.type === "DataTable"));
    if (erp?.collection !== "posTickets" || !records.length || records.some((row) => !row.id || !row.register || typeof row.amount !== "number")) return "Se pidió punto de venta, pero faltan tickets POS identificables con caja e importe.";
    return null;
  }
  const semanticIssue = semanticFidelityIssue(intent, spec);
  if (semanticIssue !== undefined) return semanticIssue;
  const dynamicIssue = dynamicFidelityIssue(intent, spec);
  if (dynamicIssue !== undefined) return dynamicIssue;
  if (/estado de resultados|balance general|balance de comprobacion|utilidad neta|flujo de efectivo/.test(value) && businessPlan?.accountingBalance !== "periodMovements") return "La muestra ERP no contiene un cierre contable completo; no sería correcto presentar un estado financiero formal.";
  const erp = parseErpIntent(intent);
  const preparedCollection = (spec.state?.erp as { collection?: string } | undefined)?.collection;
  if (!erp && preparedCollection === "purchasesBySupplier") {
    const requestedCount = Number(value.match(/\b(?:top|primer[oa]s?|mayores?)\s+(\d{1,2})\b/)?.[1] ?? 0);
    const chart = Object.values(spec.elements).find((element) => element.type === "BarChartCard");
    const records = rows(Object.values(spec.elements).find((element) => element.type === "DataTable"));
    if (requestedCount && (rows(chart).length !== requestedCount || records.length !== requestedCount)) return `Se pidieron ${requestedCount} proveedores, pero la vista muestra otra cantidad.`;
    return null;
  }
  if (!erp && preparedCollection === "salesAndPurchases") return null;
  if (erp) {
    if (/\b(?:202[0-5]|202[7-9])\b|\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|octubre|noviembre|diciembre)\b/.test(value)) return "Los registros ERP simulados cubren solo septiembre de 2026.";
    if (/\b(?:hoy|ayer|today|yesterday|esta semana|semana pasada)\b/.test(value)) return "Los registros ERP simulados no cubren con precisión ese período relativo.";
    const metadata = spec.state?.erp as { collection?: string; mode?: string; asOf?: string } | undefined;
    const table = Object.values(spec.elements).find((element) => element.type === "DataTable");
    const records = rows(table);
    if (metadata?.collection !== erp.collection || !table) return "La respuesta no corresponde al módulo ERP solicitado.";
    const explicitRecordCount = /\b(?:top|ultim[oa]s?|primer[oa]s?)\s+\d{1,2}\b|\b\d{1,2}\s+(?:facturas?|invoices?)\b/.test(value);
    if (records.length !== (erp.mode === "low" || erp.mode === "overdue" && !explicitRecordCount ? records.length : erp.count)) return `Se solicitaron ${erp.count} registros y la vista muestra otra cantidad.`;
    if (erp.collection === "stock" && erp.mode === "low") {
      if (records.some((row) => typeof row.available !== "number" || typeof row.minimum !== "number" || row.available >= row.minimum)) return "La lista de reposición debe excluir productos que ya alcanzaron su mínimo.";
      if (/faltan|faltante|reponer|reposici|minimo/.test(value)) {
        const columns = table.props.columns as { key?: unknown; label?: unknown }[] | undefined;
        if (!columns?.some((column) => column.key === "missingUnits" && /faltantes/i.test(String(column.label))) || records.some((row) => row.missingUnits !== Number(row.minimum) - Number(row.available))) return "Falta calcular las unidades necesarias para alcanzar el mínimo de cada producto.";
      }
    }
    if (["vendorBills", "customerInvoices"].includes(erp.collection) && /vencid|atrasad|past due/.test(value)) {
      const expectedStatus = erp.collection === "vendorBills" ? "Pendiente" : "Por cobrar";
      const asOf = metadata?.asOf ?? demoToday;
      if (metadata?.mode !== "overdue" || records.some((row) => row.status !== expectedStatus || typeof row.due !== "string" || row.due >= asOf)) return "La vista debe incluir únicamente facturas abiertas cuya fecha de vencimiento ya pasó.";
      if (/d[ií]as? de atraso|antig[uü]edad/.test(value)) {
        const columns = table.props.columns as { key?: unknown; label?: unknown }[] | undefined;
        if (!columns?.some((column) => column.key === "daysPastDue" && /d[ií]as de atraso/i.test(String(column.label))) || records.some((row) => row.daysPastDue !== Math.floor((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${String(row.due)}T00:00:00Z`)) / 86_400_000))) return "Falta calcular los días de atraso de cada factura desde su vencimiento hasta la fecha de corte.";
      }
    }
    if (/grafic[oa]|visualizacion/.test(value) && !Object.values(spec.elements).some((element) => ["PieChartCard", "BarChartCard", "LineChartCard", "AreaChartCard", "ComparisonChart"].includes(element.type))) return "Se pidió un gráfico, pero la vista solo muestra una tabla.";
    if (isPieChartQuestion(intent) && !Object.values(spec.elements).some((element) => element.type === "PieChartCard")) return "Se pidió un gráfico de tarta, pero la vista solo muestra registros.";
    if (/grafic[oa].*barras?|barras?.*grafic[oa]/.test(value) && !Object.values(spec.elements).some((element) => element.type === "BarChartCard")) return "Se pidió un gráfico de barras, pero la vista solo muestra registros.";
    if (/grafic[oa].*lineas?|lineas?.*grafic[oa]|tendencia|evolucion/.test(value) && !Object.values(spec.elements).some((element) => element.type === "LineChartCard")) return "Se pidió una evolución temporal, pero la vista solo muestra registros.";
    if (erp.collection === "purchaseOrders" && records.some((row) => !row.supplier || !row.id || !row.date || typeof row.amount !== "number")) return "Faltan proveedor, orden, fecha o importe de compra.";
    if (erp.collection === "journalEntries" && records.some((row) => !row.account || !row.reference || typeof row.debit !== "number" || typeof row.credit !== "number")) return "Faltan cuenta, referencia, débito o crédito en el libro diario.";
    return null;
  }
  if (/\b(proveedor(?:es)?|vendor(?:s)?|nomina|payroll|salario(?:s)?|salary|salaries)\b/.test(value)) return "La solicitud requiere un detalle de ERP aún no disponible en los datos demo.";
  if (/\b(ciudad(?:es)?|cit(?:y|ies))\b/.test(value)) return "Los datos demo incluyen país, pero no ciudad.";
  if (/\b(?:202[0-4]|202[7-9])\b/.test(value)) return "El historial demo solo abarca octubre de 2025 a septiembre de 2026.";
  if (/\b(?:todo el ano|ano completo|full year|annual total)\b/.test(value)) return "El historial demo no contiene un año calendario completo.";
  if (/\b(?:transacciones? reales?|real sales|tickets? de venta)\b/.test(value)) return "Este prototipo no contiene ventas transaccionales reales; solo MRR y registros demo.";
  if (/\b(dispersion|scatter|sankey)\b/.test(value)) return "Ese tipo de gráfico aún no existe en el catálogo visual validado.";
  if (/\b(?:pagaron|paid invoices?|facturas? pagadas?)\b/.test(value) && /\b(clientes?|usuarios?|customers?|users?)\b/.test(value)) return "No hay confirmación de pago por cliente en el historial demo; facturar no equivale a cobrar.";
  if (/\b(clientes?|usuarios?|customers?|users?)\b/.test(value) && /\b(compraron|compras?|purchases?|gastaron|spent)\b/.test(value)) return "No hay compras o gastos transaccionales por cliente en los datos demo.";
  if (/\b(hoy|ayer|today|yesterday|esta semana|last week|semana pasada)\b/.test(value) && /factur|billing|billed|invoice/.test(value)) return "El historial de facturación demo no admite ese filtro relativo de día o semana con precisión.";

  const elements = Object.values(spec.elements);
  const find = (type: string) => elements.find((element) => element.type === type);
  const recent = parseRecentCustomerBilling(intent);
  if (recent) {
    const ledger = rows(find("BillingLedger"));
    if (ledger.length !== recent.count) return `La respuesta debe mostrar exactamente ${recent.count} facturaciones recientes identificables.`;
    if (ledger.some((row) => !row.name || !row.billedAt || typeof row.amount !== "number")) return "Faltan nombre, fecha o importe en la lista de facturaciones.";
    if (ledger.some((row, index) => index > 0 && String(ledger[index - 1].billedAt) < String(row.billedAt))) return "La lista no está ordenada de más reciente a más antigua.";
    return null;
  }
  const ranking = parseCustomerBillingRanking(intent);
  if (ranking) {
    const ranked = rows(find("CustomerRanking"));
    if (ranked.length !== ranking.count) return `La respuesta debe mostrar exactamente ${ranking.count} clientes ordenados por facturación.`;
    if (ranked.some((row) => !row.name || typeof row.value !== "number")) return "Faltan nombres o importes en el ranking.";
    return null;
  }

  const people = /\b(clientes?|usuarios?|customers?|users?|accounts?)\b/.test(value);
  const billing = /factur|billing|revenue|ingreso|mrr/.test(value);
  const individualCustomerTrend = /\bindividual(?:es)?\b|por cliente|por usuario|cada cliente|cada usuario|each customer|each user|per customer|per user|per account|sus tendencias de factur|their (?:billing )?trends/.test(value);
  if (people && /\b(montos?|importes?|amounts?)\b/.test(value) && !billing) return "Se pidió un importe por cliente sin indicar si corresponde a facturación, cobro, deuda u otra medida.";
  const identity = /\b(nombres?|identific|quienes?|who|which|lista|list|tabla|table)\b/.test(value) || people && /\b(sus|their)\b/.test(value);
  if (people && billing && identity) {
    const named = find("EntityTrendTable") || find("CustomerRanking") || find("BillingLedger") || elements.find((element) => element.type === "DataTable" && (element.props.columns as { key: string }[] | undefined)?.some((column) => ["customer", "name"].includes(column.key)));
    if (!named || !rows(named).length) return "Se pidieron clientes identificables e importes, pero no hay una tabla con esos registros.";
    const requestedCount = value.match(/\b(\d{1,2})\s+(?:clientes?|usuarios?|customers?|users?)\b/)?.[1];
    if (requestedCount && rows(named).length !== Number(requestedCount)) return `Se pidieron ${requestedCount} clientes, pero la tabla muestra otra cantidad.`;
  }
  if (isPieChartQuestion(intent) && !find("PieChartCard")) return "Se pidió un gráfico de tarta y la vista no contiene uno.";
  const requestedPieStyle = requestedPieChartStyle(intent);
  if (requestedPieStyle && find("PieChartCard")?.props.chartStyle !== requestedPieStyle) return "Se pidió un gráfico de anillo, pero el orificio central no se conservó.";
  if (/grafico de lineas|line chart|lineas en un|grafico.*linea/.test(value) && !find("LineChartCard")) return "Se pidió un gráfico de líneas y la vista no contiene uno.";
  if (/grafico de barras|bar chart/.test(value) && !find("BarChartCard")) return "Se pidió un gráfico de barras y la vista no contiene uno.";
  if (/dia a dia|diari|por dia|cada dia|daily/.test(value) && !elements.some((element) => element.props.xKey === "day")) return "Se pidió granularidad diaria y la vista no muestra días.";
  if (/tendencia|historial|trend|history/.test(value) && people && billing && individualCustomerTrend && !find("EntityTrendTable")) return "Se pidió la tendencia individual de clientes, pero solo hay cifras agregadas.";
  if (/\b(muestrame|quiero ver|dame|show me|list|how many|cuant[oa]s?|what|which)\b/.test(value) && !/ingres|entrada de dinero|salida de dinero|revenue|venta|sales|factur|billing|cliente|customer|usuario|user|churn|retenc|adquis|conversion|pago|payment|caja|cash|gasto|expense|beneficio|profit|plan|pais|country|cohort|acme|nomina|payroll|inventario|stock|asistencia|attendance|proveedor|supplier|compras|purchase|producto|product/.test(value)) return "No hay una fuente de datos demo relacionada con esta solicitud.";
  return null;
}

export function unavailableSpec(reason: string): DashboardSpec {
  return {
    root: "root", state: {},
    elements: {
      root: { type: "AnalysisGrid", props: { title: "No puedo mostrar esa vista con fidelidad", subtitle: "No se sustituyó tu solicitud por un dashboard genérico" }, children: ["gap"] },
      gap: { type: "FindingCard", props: { label: "Dato no disponible", title: "Falta información para responder exactamente", body: `${reason} Puedes pedir otra vista con los datos disponibles o conectar una fuente que contenga ese detalle.`, value: "—", valueLabel: "Sin datos suficientes" }, children: [] },
    },
  };
}
