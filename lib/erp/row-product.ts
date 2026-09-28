import type { BusinessPlan, executeBusinessPlan } from "./business-question";
import { normalizeErpQuestion } from "./question-language";
import { compareBusinessRows } from "./business-order";
import type { DashboardElement, DashboardSpec } from "@/types/analytics";

export function isInventoryValueQuestion(intent: string): boolean {
  const text = normalizeErpQuestion(intent);
  return /inventario|stock|existencias?/.test(text) && /valor|valuac|dinero.*inmoviliz|capital.*inmoviliz|multiplic/.test(text);
}

export function rowProductRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  if (!isInventoryValueQuestion(intent)) return null;
  if (plan?.source !== "stock" || plan.derived?.kind !== "rowProduct") return "El valor del inventario requiere sumar existencias disponibles por costo unitario de cada registro, no mostrar solo cantidades.";
  const operands = [plan.derived.numerator, plan.derived.denominator].map((key) => plan.measures.find((measure) => (measure.as ?? measure.field) === key)?.field);
  if (!operands.includes("available") || !operands.includes("unitCost")) return "La valoración solicitada requiere existencias disponibles y costo unitario, no el mínimo ni precios inventados.";
  if (/\bsku\b/.test(normalizeErpQuestion(intent)) && (plan.view !== "table" || plan.groupBy || plan.seriesBy)) return "La valoración por SKU debe conservar los registros y sus nombres.";
  return null;
}

export function validateRowProduct(plan: BusinessPlan): string | null {
  if (plan.derived?.kind !== "rowProduct") return null;
  const operands = [plan.derived.numerator, plan.derived.denominator].map((key) => plan.measures.find((measure) => (measure.as ?? measure.field) === key)?.field);
  if (plan.source !== "stock" || plan.measures.length !== 2 || !operands.includes("available") || !operands.includes("unitCost") || plan.measures.some((measure) => Boolean(measure.filters?.length) || measure.aggregation && measure.aggregation !== "sum") || plan.comparePreviousMonth || !["summary", "table", "bar", "pie"].includes(plan.view) || plan.seriesBy && plan.view === "pie" || plan.derived.label.length < 2 || plan.derived.label.length > 45) return "La multiplicación por registro requiere cantidad disponible y costo unitario verificables; calcula cada producto antes de sumar por grupo.";
  return null;
}

/** Compute quantity × unit cost BEFORE grouping. Never multiply aggregated operands. */
export function buildRowProductSpec(plan: BusinessPlan, result: ReturnType<typeof executeBusinessPlan>, today: string): DashboardSpec {
  const derived = plan.derived!;
  const formatMoney = (value: number) => new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(value);
  const raw = result.rows.map((record): Record<string, string | number> & { rowProduct: number } => {
    if (typeof record.available !== "number" || typeof record.unitCost !== "number" || !Number.isFinite(record.available) || !Number.isFinite(record.unitCost)) throw new Error("Falta cantidad o costo unitario verificable para valorar el inventario.");
    const rowProduct = record.available * record.unitCost;
    if (!Number.isFinite(rowProduct)) throw new Error("La valoración excede el rango numérico verificable.");
    return { ...record, rowProduct };
  });
  type Row = Record<string, string | number>;
  const aggregate = (records: typeof raw): Row => {
    const available = records.reduce((sum, row) => sum + Number(row.available), 0);
    const rowProduct = records.reduce((sum, row) => sum + row.rowProduct, 0);
    if (!Number.isFinite(available) || !Number.isFinite(rowProduct)) throw new Error("El total de valoración excede el rango numérico verificable.");
    return { available, rowProduct };
  };
  const groups = new Map<string, typeof raw>();
  if (plan.groupBy) for (const row of raw) {
    const key = JSON.stringify([result.groupValue(row), ...(plan.seriesBy ? [result.groupValue(row, plan.seriesBy)] : [])]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  let data: Row[] = plan.groupBy ? [...groups.values()].map((records) => ({ [plan.groupBy!]: result.groupValue(records[0]), ...(plan.seriesBy ? { [plan.seriesBy]: result.groupValue(records[0], plan.seriesBy) } : {}), ...aggregate(records) })) : plan.view === "summary" ? raw.length ? [aggregate(raw)] : [] : raw;
  const order = plan.orderBy ?? { field: "rowProduct", direction: "desc" as const };
  if (plan.groupBy) {
    const selected = [...new Set(data.map((row) => String(row[plan.groupBy!])))].map((name) => ({ [plan.groupBy!]: name, ...aggregate(raw.filter((row) => result.groupValue(row) === name)) })).sort((a, b) => compareBusinessRows(a, b, order)).slice(0, plan.limit).map((row) => String(row[plan.groupBy!]));
    data = selected.flatMap((name) => data.filter((row) => String(row[plan.groupBy!]) === name));
  } else data = data.sort((a, b) => compareBusinessRows(a, b, order)).slice(0, plan.limit);
  const elements: Record<string, DashboardElement> = {};
  const children: string[] = [];
  const add = (id: string, type: string, props: Record<string, unknown>) => { elements[id] = { type, props, children: [] }; children.push(id); };
  const formula = "Disponible × costo unitario por registro; después se suman los importes";
  if (!data.length) add("empty", "FindingCard", { title: "Sin registros para esta valoración", body: "No hay existencias que cumplan los filtros solicitados. No se inventó un importe.", value: "—", label: "Inventario actual" });
  else {
    if (plan.view === "summary") add("value", "MetricCard", { label: derived.label, value: formatMoney(Number(data[0].rowProduct)), helper: formula, tone: "neutral" });
    if (plan.view === "bar") {
      const categories = plan.seriesBy ? [...new Set(data.map((row) => String(row[plan.seriesBy!])))].sort() : [];
      if (categories.length > 12) throw new Error("Demasiadas series para una valoración legible.");
      const names = [...new Set(data.map((row) => String(row[plan.groupBy!])))];
      const chartData = categories.length ? names.map((name) => ({ name, ...Object.fromEntries(categories.map((category, index) => [`series${index}`, data.find((row) => String(row[plan.groupBy!]) === name && String(row[plan.seriesBy!]) === category)?.rowProduct ?? null])) })) : data.map((row) => ({ name: String(row[plan.groupBy!]), rowProduct: row.rowProduct }));
      add("chart", "BarChartCard", { title: plan.title, description: formula, data: chartData, xKey: "name", series: categories.length ? categories.map((label, index) => ({ key: `series${index}`, label, format: "dop" })) : [{ key: "rowProduct", label: derived.label, format: "dop" }], format: "dop", horizontal: true, span: "wide" });
    }
    if (plan.view === "pie") {
      if (data.some((row) => Number(row.rowProduct) < 0)) throw new Error("Un inventario con importes negativos no forma partes de una tarta.");
      add("chart", "PieChartCard", { title: plan.title, description: formula, data: data.map((row) => ({ name: String(row[plan.groupBy!]), value: row.rowProduct })), nameKey: "name", valueKey: "value", format: "dop", unitLabel: "Valor del inventario seleccionado", span: "wide" });
    }
    const labels: Record<string, string> = { id: "SKU", product: "Producto", warehouse: "Almacén", available: "Disponible", unitCost: "Costo unitario", rowProduct: derived.label };
    const columns = [...(plan.groupBy ? [plan.groupBy, ...(plan.seriesBy ? [plan.seriesBy] : [])] : plan.view === "table" ? ["id", "product", "warehouse"] : []), "available", ...(!plan.groupBy && plan.view === "table" ? ["unitCost"] : []), "rowProduct"].map((key) => ({ key, label: labels[key] ?? key, ...(["available", "unitCost", "rowProduct"].includes(key) ? { format: key === "available" ? "number" : "dop" } : {}) }));
    add("records", "DataTable", { title: plan.title, description: `${formula} · ${data.length} resultados · datos simulados`, data, columns, currency: "DOP", span: "wide" });
  }
  if (elements.records) {
    elements.records.props.primaryValueKey = "rowProduct";
    if (plan.view === "summary") elements.records.props.rowLabel = "Inventario seleccionado";
  }
  elements.root = { type: "TableFocus", props: { title: plan.title, subtitle: "Inventario actual · valoración al costo · datos simulados", periodLabel: "Inventario actual" }, children };
  return { root: "root", state: { business: { plan, today, source: "demo" } }, elements };
}
