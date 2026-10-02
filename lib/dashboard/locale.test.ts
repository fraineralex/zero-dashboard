import { describe, expect, it } from "vitest";
import { browserLocale, localizeSpec, translate } from "./locale";
describe("language presentation is independent of business data", () => {
  it("uses Spanish for every Spanish variant, English for all other primary languages", () => {
    for (const code of ["es", "es-DO", "es-MX", "ES-es"]) expect(browserLocale(code)).toBe("es");
    for (const code of ["en-US", "fr", "pt-BR", "de", ""]) expect(browserLocale(code)).toBe("en");
  });
  it("translates presentation without changing identities, keys, amounts or the original spec", () => {
    const spec = { title: "Costo de nómina", data: [{ id: "ABC", customer: "Clínica del Este", amount: 120, department: "Ventas" }], xKey: "department" };
    expect(localizeSpec(spec, "en")).toEqual({ title: "Payroll cost", data: [{ id: "ABC", customer: "Clínica del Este", amount: 120, department: "Sales" }], xKey: "department" });
    expect(spec.title).toBe("Costo de nómina");
    expect(translate("¿Cómo se distribuye mi nómina?", "en")).toBe("How is my payroll distributed?");
  });
});
