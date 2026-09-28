import type { BusinessPlan } from "@/lib/erp/business-question";
import { normalizeErpQuestion } from "@/lib/erp/question-language";

/** A ratio of two measures is not a pie's share of an additive total. */
export function isMeasureRatioQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  if (/crecimiento|variacion|mes anterior.*mes actual/.test(text)) return false;
  const percentage = /porcent(?:aje|age)|%/.test(text);
  return /como (?:un )?porcent(?:aje|age) (?:de|del)|que porcent(?:aje|age).*represent/.test(text)
    || percentage && /notas? de credito/.test(text) && /consumid|aplicad|utilizad|sin consumir|restante|disponible/.test(text)
    || percentage && /(?:respecto|sobre|en relacion) (?:a|al|el|la|del)|del (?:sueldo |salario )?bruto/.test(text);
}

export function measureRatioRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!isMeasureRatioQuestion(intent)) return null;
  if (!plan?.derived) return "La solicitud requiere un porcentaje calculado entre dos medidas, no sus importes separados.";
  const text = normalizeErpQuestion(intent);
  const ratio = plan.derived;
  if (/notas? de credito/.test(text)) {
    const numerator = /restante|disponible|sin consumir/.test(text) ? "remainingAmount" : /consumid|aplicad|utilizad/.test(text) ? "appliedAmount" : undefined;
    if (numerator && (plan.source !== "creditNotes" || ratio.numerator !== numerator || ratio.denominator !== "amount")) return "El porcentaje debe usar el consumo o saldo solicitado dividido entre el importe emitido.";
  }
  if (/descuentos?|deducciones?|retenciones?/.test(text) && /brut[oa]/.test(text) && (plan.source !== "payroll" || ratio.numerator !== "deductions" || ratio.denominator !== "gross")) return "Los descuentos como porcentaje del bruto requieren descuentos ÷ bruto × 100.";
  if (/net[oa]/.test(text) && /brut[oa]/.test(text) && !/descuentos?|deducciones?|retenciones?/.test(text) && (ratio.numerator !== "net" || ratio.denominator !== "gross")) return "El neto como porcentaje del bruto requiere neto ÷ bruto × 100.";
  if (/aportes? patronales|impuestos? patronales/.test(text) && /brut[oa]/.test(text) && (plan.source !== "payrollRuns" || ratio.numerator !== "employerTaxes" || ratio.denominator !== "gross")) return "Los aportes patronales respecto al bruto requieren aportes de empresa ÷ bruto × 100, no retenciones del empleado.";
  return null;
}
