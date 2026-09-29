import { describe, expect, it } from "vitest";
import { uiCompositionStrategy } from "@/lib/ui-memory/strategy";

describe("Jev UI capability strategy", () => {
  it("reuses only a recipe that was actually retrieved", () => {
    expect(uiCompositionStrategy({ decision: "reuse_recipe", source: "jev", recipeId: "customer-billing-explorer", recipeVersion: 1 }, true)).toBe("reuse_recipe");
    expect(uiCompositionStrategy({ decision: "reuse_recipe", source: "jev", recipeId: "missing", recipeVersion: 1 }, false)).toBe("compose_existing");
  });

  it("routes new capability gaps to Luna instead of the existing-composition path", () => {
    expect(uiCompositionStrategy({ decision: "generate_recipe", source: "jev" }, false)).toBe("generate_recipe");
    expect(uiCompositionStrategy({ decision: "generate_recipe", source: "jev" }, true)).toBe("generate_recipe");
  });

  it("keeps ordinary requests on the existing component composition path", () => {
    expect(uiCompositionStrategy({ decision: "compose_existing", source: "jev" }, false)).toBe("compose_existing");
  });
});
