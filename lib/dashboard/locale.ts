import { applyPresentationPatterns } from "@/lib/dashboard/i18n/patterns";
import { spanishToEnglish } from "@/lib/dashboard/i18n/english-map";

export type Locale = "es" | "en";

export function browserLocale(language: string): Locale { return /^es(?:-|$)/i.test(language) ? "es" : "en"; }

const caseInsensitive = new Map(Object.entries(spanishToEnglish).map(([key, value]) => [key.toLowerCase(), value]));
const englishToSpanish = new Map<string, string>();
for (const [spanish, english] of Object.entries(spanishToEnglish)) {
  if (!englishToSpanish.has(english)) englishToSpanish.set(english, spanish);
  const existingInsensitive = caseInsensitive.get(spanish.toLowerCase());
  if (existingInsensitive && !englishToSpanish.has(existingInsensitive)) englishToSpanish.set(existingInsensitive, spanish);
}

const displayKeys = new Set(["title", "subtitle", "description", "label", "periodLabel", "unitLabel", "body", "eyebrow", "actionLabel", "helper", "valueLabel", "detail", "delta", "stat", "segment", "stage", "reference"]);
const enumKeys = new Set(["department", "category", "measure", "basis", "module", "status", "type", "paymentMethod", "allocationBasis", "warehouse", "supplier", "product", "account", "cashier", "register", "segment", "name", "month"]);
const chartTypes = new Set(["PieChartCard", "BarChartCard", "LineChartCard", "AreaChartCard", "ComparisonChart"]);
const dataEnumFields = enumKeys;

function lookupSpanishToEnglish(text: string): string | undefined {
  if (spanishToEnglish[text]) return spanishToEnglish[text];
  return caseInsensitive.get(text.toLowerCase());
}

function lookupEnglishToSpanish(text: string): string | undefined {
  return englishToSpanish.get(text) ?? englishToSpanish.get(text.toLowerCase());
}

export function translate(text: string, locale: Locale, depth = 0): string {
  if (!text) return text;
  if (locale === "es") {
    const spanish = lookupEnglishToSpanish(text);
    return spanish ?? text;
  }
  const exact = lookupSpanishToEnglish(text);
  if (exact) return exact;
  if (depth === 0) {
    const patterned = applyPresentationPatterns(text, locale);
    if (patterned !== text) return patterned;
  }
  if (depth === 0 && text.includes(" · ")) {
    const parts = text.split(" · ").map((part) => translate(part.trim(), locale, depth + 1));
    if (parts.join(" · ") !== text) return parts.join(" · ");
  }
  if (depth > 0) {
    const partPattern = applyPresentationPatterns(text, locale);
    return partPattern !== text ? partPattern : text;
  }
  return applyPresentationPatterns(text, locale);
}

function translateDataRow(row: unknown, locale: Locale): unknown {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  return Object.fromEntries(Object.entries(row).map(([field, value]) => {
    if (typeof value !== "string" || !dataEnumFields.has(field)) return [field, value];
    return [field, translate(value, locale)];
  }));
}

function translateChartData(component: Record<string, unknown>, locale: Locale) {
  const props = component.props as Record<string, unknown>;
  const field = String(props.nameKey ?? props.xKey ?? "");
  if (!field || !Array.isArray(props.data)) return;
  props.data = props.data.map((row) => {
    if (typeof row !== "object" || row === null) return row;
    const record = row as Record<string, unknown>;
    if (typeof record[field] !== "string") return row;
    return { ...record, [field]: translate(String(record[field]), locale) };
  });
  if (Array.isArray(props.series)) {
    props.series = props.series.map((series) => {
      if (typeof series !== "object" || series === null) return series;
      const item = series as Record<string, unknown>;
      return typeof item.label === "string" ? { ...item, label: translate(item.label, locale) } : series;
    });
  }
}

/** Presentation only: never translate query keys, IDs, amounts or entity identities. */
export function localizeSpec<T>(spec: T, locale: Locale): T {
  if (locale === "es") {
    const visitEs = (value: unknown, key = ""): unknown => {
      if (typeof value === "string") return displayKeys.has(key) || enumKeys.has(key) ? translate(value, locale) : value;
      if (Array.isArray(value)) {
        if (key === "data") return value.map((item) => translateDataRow(item, locale));
        return value.map((item) => visitEs(item, key));
      }
      if (!value || typeof value !== "object") return value;
      const result = Object.fromEntries(Object.entries(value).map(([field, child]) => [field, visitEs(child, field)]));
      if (chartTypes.has(String(result.type))) translateChartData(result, locale);
      return result;
    };
    return visitEs(spec) as T;
  }
  const visit = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") return displayKeys.has(key) || enumKeys.has(key) ? translate(value, locale) : value;
    if (Array.isArray(value)) {
      if (key === "data") return value.map((item) => translateDataRow(item, locale));
      if (key === "columns") return value.map((item) => visit(item, "label"));
      return value.map((item) => visit(item, key));
    }
    if (!value || typeof value !== "object") return value;
    const result = Object.fromEntries(Object.entries(value).map(([field, child]) => [field, visit(child, field)]));
    if (chartTypes.has(String(result.type))) translateChartData(result, locale);
    return result;
  };
  return visit(spec) as T;
}