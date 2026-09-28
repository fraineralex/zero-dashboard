import type { BusinessPlan } from "./business-question";
import { normalizeErpQuestion } from "./question-language";

export function isMeasureDifferenceQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return !/porcent|crecimiento|mes anterior|mes pasado/.test(text) && /diferencia|\bmenos\b|resta(?:ndo|r)?/.test(text) && /stock|disponib|minim|brut[oa]|net[oa]|descuent|debit|credit/.test(text);
}

export function measureDifferenceRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!isMeasureDifferenceQuestion(intent)) return null;
  if (plan?.derived?.kind !== "difference") return "Falta calcular la diferencia solicitada, no basta con mostrar sus operandos.";
  const left = plan.measures.find((measure) => (measure.as ?? measure.field) === plan.derived!.numerator)?.field;
  const right = plan.measures.find((measure) => (measure.as ?? measure.field) === plan.derived!.denominator)?.field;
  const text = normalizeErpQuestion(intent);
  if (/brut[oa]/.test(text) && /net[oa]/.test(text)) {
    const reversed = /net[oa].*(?:menos|resta).*brut[oa]/.test(text);
    if (!["payroll", "payrollRuns"].includes(plan.source) || left !== (reversed ? "net" : "gross") || right !== (reversed ? "gross" : "net")) return "La resta de nómina debe conservar bruto menos neto, o el orden inverso explícitamente solicitado.";
  }
  if (/stock|disponib/.test(text) && /minim/.test(text)) {
    if (/\bsku\b/.test(text) && (plan.view !== "table" || plan.groupBy || plan.seriesBy)) return "La tabla debe conservar cada SKU y su nombre, sin agrupar registros y perder su identidad.";
    const reversed = /minimo.*menos.*(?:stock|disponib)/.test(text);
    if (plan.source !== "stock" || left !== (reversed ? "minimum" : "available") || right !== (reversed ? "available" : "minimum")) return "La diferencia de inventario debe restar disponible menos mínimo, conservando el signo y el orden solicitado.";
  }
  return null;
}
