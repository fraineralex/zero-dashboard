import type { BusinessPlan } from "@/lib/erp/business-question";
import { normalizeErpQuestion } from "@/lib/erp/question-language";
import { isGrossMarginPercentage } from "./sales-financials";
import { accountingPieRequestIssue, requestedAccountingPie } from "./ratio-partition";

export function isConditionalShareQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  const condition = /pendient|por cobrar|pagad|tarjeta|efectivo|transferencia|tarde|tardanza|sin stock|agotad|con stock|sin existencias?/.test(text);
  const explicitSubset = /porcent(?:aje|age)|%/.test(text) && /\btotal\b/.test(text) && /\b(?:esta[n]?|son|del departamento|de la categoria)\b/.test(text);
  return explicitSubset || condition && (/porcent(?:aje|age)|%/.test(text) || /resto|restantes?/.test(text) && /tarta|torta|pastel|circular|\bpie\b|donut/.test(text));
}

/** "Ventas POS con tarjeta frente al resto" has one source, not POS vs sales orders. */
export function isPosSubsetQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return isConditionalShareQuestion(intent) && /\bpos\b|punto de venta|tickets?/.test(text) && !/nomina|compras?|factur|cuentas? por|gastos?|ordenes? de venta/.test(text);
}

/** A ratio of two measures is not a pie's share of an additive total. */
export function isMeasureRatioQuestion(intent: string): boolean {
  if (requestedAccountingPie(intent)) return true;
  if (isGrossMarginPercentage(intent)) return true;
  const text = normalizeErpQuestion(intent);
  if (/crecimiento|variacion|mes anterior.*mes actual/.test(text)) return false;
  if (isConditionalShareQuestion(intent)) return true;
  const percentage = /porcent(?:aje|age)|%/.test(text);
  return /como (?:un )?porcent(?:aje|age) (?:de|del)|que porcent(?:aje|age).*represent/.test(text)
    || percentage && /notas? de credito/.test(text) && /consumid|aplicad|utilizad|sin consumir|restante|disponible/.test(text)
    || percentage && /(?:respecto|sobre|en relacion) (?:a|al|el|la|del)|del (?:sueldo |salario )?bruto/.test(text);
}

export function measureRatioRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!isMeasureRatioQuestion(intent)) return null;
  if (plan?.derived?.kind !== "ratioPercent") return "La solicitud requiere un porcentaje calculado entre dos medidas, no sus importes separados.";
  if (requestedAccountingPie(intent)) return accountingPieRequestIssue(plan, intent);
  const text = normalizeErpQuestion(intent);
  const ratio = plan.derived;
  const numerator = plan.measures.find((measure) => (measure.as ?? measure.field) === ratio.numerator);
  const denominator = plan.measures.find((measure) => (measure.as ?? measure.field) === ratio.denominator);
  if (isConditionalShareQuestion(intent)) {
    if (!numerator || !denominator || numerator.field !== denominator.field || !numerator.filters?.length || denominator.filters?.length) return "El porcentaje del subconjunto requiere dos medidas del mismo campo, una con condición y otra del total sin esa condición.";
    if (plan.filters?.some((filter) => numerator.filters!.some((condition) => condition.field === filter.field && (condition.op ?? "eq") === (filter.op ?? "eq") && condition.value === filter.value))) return "El filtro del subconjunto no puede aplicarse también al total: cambiaría el denominador.";
    const has = (field: string, value: string | number, op = "eq") => numerator.filters!.some((filter) => filter.field === field && (filter.op ?? "eq") === op && filter.value === value);
    if (/sin stock|agotad|sin existencias?/.test(text) && (plan.source !== "stock" || numerator.field !== "count" || !has("available", 0))) return "La tasa de productos agotados debe contar disponibilidad cero entre todos los productos.";
    if (/tarde|tardanza/.test(text) && (plan.source !== "attendance" || numerator.field !== "count" || !has("status", "Tardanza"))) return "La tasa de tardanza debe contar marcaciones tarde entre todas las marcaciones del mismo grupo y período.";
    if (/tarjeta|efectivo|transferencia/.test(text)) {
      const method = /tarjeta/.test(text) ? "Tarjeta" : /efectivo/.test(text) ? "Efectivo" : "Transferencia";
      if (plan.source !== "posTickets" || !has("paymentMethod", method)) return "El porcentaje debe usar el medio de pago solicitado entre todos los tickets POS.";
      if (/ventas?|importe|monto/.test(text) && numerator.field !== "amount") return "La participación de ventas requiere importes cobrados, no cantidad de tickets.";
    }
    if (/pendient|por cobrar/.test(text) && ["customerInvoices", "vendorBills"].includes(plan.source) && !has("status", plan.source === "customerInvoices" ? "Por cobrar" : "Pendiente")) return "Falta la condición de facturas pendientes en el numerador, sin filtrar el denominador.";
    if (/pagad/.test(text) && ["customerInvoices", "vendorBills"].includes(plan.source) && !has("status", "Pagada")) return "Falta la condición de facturas pagadas en el numerador.";
    if (/importe|monto/.test(text) && numerator.field !== "amount") return "El porcentaje solicitado es de importes, no del número de registros.";
  }
  if (/notas? de credito/.test(text)) {
    const expected = /restante|disponible|sin consumir/.test(text) ? "remainingAmount" : /consumid|aplicad|utilizad/.test(text) ? "appliedAmount" : undefined;
    if (expected && (plan.source !== "creditNotes" || numerator?.field !== expected || denominator?.field !== "amount")) return "El porcentaje debe usar el consumo o saldo solicitado dividido entre el importe emitido.";
  }
  if (/descuentos?|deducciones?|retenciones?/.test(text) && /brut[oa]/.test(text) && (plan.source !== "payroll" || numerator?.field !== "deductions" || denominator?.field !== "gross")) return "Los descuentos como porcentaje del bruto requieren descuentos ÷ bruto × 100.";
  if (/net[oa]/.test(text) && /brut[oa]/.test(text) && !/descuentos?|deducciones?|retenciones?/.test(text) && (numerator?.field !== "net" || denominator?.field !== "gross")) return "El neto como porcentaje del bruto requiere neto ÷ bruto × 100.";
  if (/aportes? patronales|impuestos? patronales/.test(text) && /brut[oa]/.test(text) && (plan.source !== "payrollRuns" || numerator?.field !== "employerTaxes" || denominator?.field !== "gross")) return "Los aportes patronales respecto al bruto requieren aportes de empresa ÷ bruto × 100, no retenciones del empleado.";
  return null;
}
