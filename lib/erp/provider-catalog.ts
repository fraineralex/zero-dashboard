import type { ErpCollection, ErpReadProvider } from "@/lib/erp/demo";
import { businessSources, sourceDescriptions } from "@/lib/erp/source-discovery";
import { erpFields } from "@/lib/erp/query";

/** Runtime-visible, source-backed metadata shared by every semantic planner. */
export type ErpProviderCatalogEntry = {
  source: ErpCollection;
  meaning: string;
  dimensions: string[];
  measures: string[];
  records: number;
  temporalPrecision: "daily-or-finer" | "monthly-only" | "undated";
  values: Record<string, string[]>;
};

/**
 * Build planner context from the provider actually used for execution. Category
 * vocabularies stay complete; only small status-like dimensions are capped to keep
 * prompts bounded. Field roles remain application-owned so unknown numeric fields
 * cannot accidentally become additive measures.
 */
export function buildErpProviderCatalog(
  provider: ErpReadProvider,
  sources: readonly ErpCollection[] = businessSources,
): ErpProviderCatalogEntry[] {
  return sources.map((source) => {
    const rows = provider.list(source);
    const definition = erpFields[source];
    const valueFields = ["status", "paymentMethod", "department", "category", "basis", "type"]
      .filter((field) => definition.dimensions.includes(field));
    const values = Object.fromEntries(valueFields.map((field) => {
      const available = [...new Set(rows.map((row) => String(row[field] ?? "")).filter(Boolean))];
      return [field, field === "category" ? available : available.slice(0, 12)];
    }));
    return {
      source,
      meaning: sourceDescriptions[source],
      dimensions: [...definition.dimensions],
      measures: [...definition.measures],
      records: rows.length,
      temporalPrecision: definition.dimensions.includes("date") ? "daily-or-finer" : definition.dimensions.includes("period") ? "monthly-only" : "undated",
      values,
    };
  });
}
