import { normalizeErpQuestion } from "./question-language";
import type { BusinessPlan } from "./business-question";

export const requestedScatterView = (intent: string): boolean => /\bdispersion\b|scatter|diagrama de puntos/.test(normalizeErpQuestion(intent));

/** Known field meanings are checked independently of generated labels. */
export function scatterRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!requestedScatterView(intent)) return plan?.view === "scatter" ? "Se añadió una dispersión no solicitada." : null;
  if (!plan || plan.view !== "scatter") return "Se pidió dispersión: no se puede sustituir por barras, líneas ni una tabla.";
  const text = normalizeErpQuestion(intent);
  const meanings: Partial<Record<BusinessPlan["source"], [RegExp, string][]>> = {
    salesLines: [[/unidades|cantidad|volumen/, "quantity"], [/ingresos|ventas|importe|facturacion/, "subtotal"]],
    stock: [[/existencias|disponible|stock/, "available"], [/costo unitario/, "unitCost"], [/minimo/, "minimum"]],
    payroll: [[/bruto/, "gross"], [/descuentos|deducciones/, "deductions"], [/neto/, "net"]],
  };
  for (const [pattern, field] of meanings[plan.source] ?? []) {
    if (pattern.test(text) && !plan.measures.some((measure) => measure.field === field)) return `Falta la medida solicitada: ${field}.`;
  }
  return null;
}
