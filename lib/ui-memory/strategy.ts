import type { CompositionDiagnostics } from "@/types/analytics";

type MemoryDecision = NonNullable<CompositionDiagnostics["uiMemory"]>;
export type UiCompositionStrategy = "reuse_recipe" | "compose_existing" | "generate_recipe";

/** Keep Jev's three capability choices distinct in the orchestration layer. */
export function uiCompositionStrategy(decision: MemoryDecision, hasRecipe: boolean): UiCompositionStrategy {
  if (decision.decision === "reuse_recipe" && hasRecipe) return "reuse_recipe";
  return decision.decision === "generate_recipe" ? "generate_recipe" : "compose_existing";
}
