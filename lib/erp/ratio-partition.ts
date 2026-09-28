import type { BusinessPlan } from "./business-question";
import type { ErpRecord } from "./demo";
import { normalizeErpQuestion } from "./question-language";

/** Explicit paired slices imply a part/whole calculation even without the word percentage. */
export function requestedAccountingPie(intent: string) {
  const text = normalizeErpQuestion(intent);
  if (!/\b(?:tarta|torta|pastel|circular|pie|donut|dona)\b/.test(text)) return undefined;
  if (/notas? de credito/.test(text) && /consumid|aplicad|utilizad/.test(text) && /restante|disponible|sin consumir|emitid|total/.test(text)) return { family: "creditNotes", part: "appliedAmount", total: "amount", label: "% consumido" };
  if (/nomina|salarios?|sueldos?|payroll/.test(text) && /net[oa]/.test(text) && /brut[oa]|deducc|descuent|retenc/.test(text)) return { family: "payroll", part: "net", total: "gross", label: "% neto" };
  if (/nomina|salarios?|sueldos?|payroll/.test(text) && /deducc|descuent|retenc/.test(text) && /brut[oa]/.test(text)) return { family: "payroll", part: "deductions", total: "gross", label: "% descuentos" };
  return undefined;
}

export function accountingPieRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  const requested = requestedAccountingPie(intent);
  if (!requested) return null;
  const field = (key: string) => plan?.measures.find((measure) => (measure.as ?? measure.field) === key)?.field;
  if (!plan || plan.view !== "pie" || !accountingRatioPartition(plan) || field(plan.derived!.numerator) !== requested.part || field(plan.derived!.denominator) !== requested.total || (requested.family === "creditNotes" ? plan.source !== "creditNotes" : !["payroll", "payrollRuns"].includes(plan.source))) return "La tarta solicitada debe conservar la parte y su complemento dentro del mismo total, no sustituirla por una distribución distinta.";
  return null;
}

/** A compatible unit is not proof that one amount is part of another. */
export function accountingRatioPartition(plan: BusinessPlan) {
  if (plan.derived?.kind !== "ratioPercent" || plan.measures.length !== 2 || plan.measures.some((measure) => measure.filters?.length || measure.aggregation && measure.aggregation !== "sum")) return undefined;
  const part = plan.measures.find((measure) => (measure.as ?? measure.field) === plan.derived!.numerator);
  const total = plan.measures.find((measure) => (measure.as ?? measure.field) === plan.derived!.denominator);
  if (!part || !total) return undefined;
  const identities = [
    { source: "salesLines", part: "grossProfit", total: "subtotal", remainder: "costOfSales", label: "Costo de ventas" },
    { source: "salesLines", part: "costOfSales", total: "subtotal", remainder: "grossProfit", label: "Utilidad bruta" },
    { source: "creditNotes", part: "appliedAmount", total: "amount", remainder: "remainingAmount", label: "Disponible" },
    { source: "creditNotes", part: "remainingAmount", total: "amount", remainder: "appliedAmount", label: "Consumido" },
    { source: "payroll", part: "net", total: "gross", remainder: "deductions", label: "Deducciones" },
    { source: "payroll", part: "deductions", total: "gross", remainder: "net", label: "Nómina neta" },
    { source: "payrollRuns", part: "net", total: "gross", remainder: undefined, label: "Deducciones" },
  ];
  const identity = identities.find((item) => item.source === plan.source && item.part === part.field && item.total === total.field);
  return identity ? { ...identity, partLabel: part.label, totalLabel: total.label } : undefined;
}

/** Verify ledger identity before grouping; absence is not silently converted to a zero. */
export function assertAccountingPartitionRecords(plan: BusinessPlan, records: readonly ErpRecord[]) {
  const partition = accountingRatioPartition(plan);
  if (!partition || plan.view !== "pie") return;
  for (const row of records) {
    const part = row[partition.part], total = row[partition.total];
    if ([part, total].some((value) => typeof value !== "number" || !Number.isFinite(value))) throw new Error("Falta una base numérica verificable para distribuir parte y complemento.");
    if (partition.remainder && row[partition.remainder] !== undefined) {
      const remainder = row[partition.remainder];
      if (typeof remainder !== "number" || !Number.isFinite(remainder) || Math.abs(Number(part) + remainder - Number(total)) > 0.005) throw new Error("La parte y su complemento no reconcilian con el total de sus registros.");
    }
  }
}
