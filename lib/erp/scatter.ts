import { normalizeErpQuestion } from "./question-language";
import type { BusinessPlan } from "./business-question";

export const requestedScatterView = (intent: string): boolean => /\bdispersion\b|scatter|diagrama de puntos/.test(normalizeErpQuestion(intent));
export const requestedScatterLimit = (intent: string): number => Number(normalizeErpQuestion(intent).match(/\b(?:top|primeros?|ultimos?|los|las)\s+(\d+)\b/)?.[1] ?? 30);
export function resolveScatterPlan(plan: BusinessPlan, intent: string): BusinessPlan {
  return requestedScatterView(intent) && plan.view === "scatter" ? { ...plan, limit: requestedScatterLimit(intent) } : plan;
}

/** Known field meanings are checked independently of generated labels. */
export function scatterRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!requestedScatterView(intent)) return plan?.view === "scatter" ? "Se añadió una dispersión no solicitada." : null;
  if (!plan || plan.view !== "scatter") return "Se pidió dispersión: no se puede sustituir por barras, líneas ni una tabla.";
  if (plan.limit !== requestedScatterLimit(intent)) return "No se puede añadir un límite de entidades no solicitado a la dispersión.";
  const text = normalizeErpQuestion(intent);
  const meanings: Partial<Record<BusinessPlan["source"], [RegExp, string][]>> = {
    salesLines: [[/unidades|cantidad|volumen/, "quantity"], [/utilidad|ganancia|margen|rentabilidad|gross profit/, "grossProfit"], [/ingresos|ventas|importe|facturacion/, "subtotal"]],
    stock: [[/existencias|disponible|stock/, "available"], [/costo unitario/, "unitCost"], [/minimo/, "minimum"]],
    payroll: [[/bruto/, "gross"], [/descuentos|deducciones/, "deductions"], [/neto/, "net"]],
  };
  for (const [pattern, field] of meanings[plan.source] ?? []) {
    if (pattern.test(text) && !plan.measures.some((measure) => measure.field === field)) return `Falta la medida solicitada: ${field}.`;
  }
  for (const [index, axis] of ["x", "y"].entries()) {
    const axisText = text.match(new RegExp(`eje ${axis}\\b([^]*?)(?=eje [xy]\\b|$)`))?.[1];
    const requested = axisText && (meanings[plan.source] ?? []).find(([pattern]) => pattern.test(axisText));
    if (requested && plan.measures[index]?.field !== requested[1]) return `El eje ${axis.toUpperCase()} no conserva la medida solicitada.`;
  }
  return null;
}
