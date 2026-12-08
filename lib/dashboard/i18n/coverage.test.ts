import { describe, expect, it } from "vitest";
import { buildErpSpec } from "@/lib/erp/intent";
import { buildBusinessSpec, planBusinessQuestion } from "@/lib/erp/business-question";
import { spanishToEnglish } from "@/lib/dashboard/i18n/english-map";
import { allErpPresentationStrings, erpCollectionLabels, erpTableColumns } from "@/lib/dashboard/i18n/erp-presentations";
import { localizeSpec } from "@/lib/dashboard/locale";

const identityFields = new Set(["employee", "customer", "supplier", "cashier", "product", "name", "id", "reference"]);

function collectPresentationStrings(value: unknown, key = "", bucket: string[] = []): string[] {
  if (typeof value === "string") {
    if (displayOrEnumKey(key) && !identityFields.has(key)) bucket.push(value);
    return bucket;
  }
  if (Array.isArray(value)) {
    if (key === "data") {
      for (const row of value) {
        if (!row || typeof row !== "object") continue;
        for (const [field, cell] of Object.entries(row)) {
          if (typeof cell === "string" && enumField(field) && !identityFields.has(field)) bucket.push(cell);
        }
      }
      return bucket;
    }
    for (const item of value) collectPresentationStrings(item, key, bucket);
    return bucket;
  }
  if (!value || typeof value !== "object") return bucket;
  for (const [field, child] of Object.entries(value)) collectPresentationStrings(child, field, bucket);
  return bucket;
}

const displayKeys = new Set(["title", "subtitle", "description", "label", "periodLabel", "unitLabel", "body", "eyebrow", "actionLabel", "helper", "valueLabel"]);
const enumFields = new Set(["department", "category", "status", "type", "paymentMethod", "basis", "warehouse", "module", "segment", "allocationBasis"]);
const displayOrEnumKey = (key: string) => displayKeys.has(key) || enumFields.has(key);
const enumField = (key: string) => enumFields.has(key);

const englishIntents = [
  "how is my payroll doing",
  "Últimas 10 órdenes de compra a proveedores",
  "Compara compras y ventas",
  "Muéstrame los clientes que más facturaron hoy",
  "Productos con inventario bajo",
  "Últimos registros de asistencia",
];

const spanishIntents = [
  "Muéstrame la nómina de empleados",
  "Últimas 10 órdenes de compra a proveedores",
  "Compara compras y ventas",
  "Muéstrame los clientes que más facturaron hoy",
  "Productos con inventario bajo",
  "Últimos registros de asistencia",
];

describe("presentation dictionary coverage", () => {
  it("maps every ERP table label and collection phrase", () => {
    const missing = allErpPresentationStrings().filter((label) => !spanishToEnglish[label] && !Object.keys(spanishToEnglish).some((key) => key.toLowerCase() === label.toLowerCase()));
    expect(missing, `Missing dictionary entries: ${missing.join(", ")}`).toEqual([]);
    for (const columns of Object.values(erpTableColumns)) {
      for (const column of columns) expect(spanishToEnglish[column.label] ?? column.label).not.toMatch(/[áéíóúñ]/i);
    }
    for (const label of Object.values(erpCollectionLabels)) {
      expect(spanishToEnglish[label] ?? spanishToEnglish[label[0].toUpperCase() + label.slice(1)]).toBeTruthy();
    }
  });

  it.each(englishIntents)("localizes %s to English presentation", (intent) => {
    const spec = buildErpSpec(intent) ?? (() => {
      const plan = planBusinessQuestion(intent);
      return plan ? buildBusinessSpec(plan) : null;
    })();
    expect(spec).toBeTruthy();
    const localized = localizeSpec(spec!, "en");
    const strings = collectPresentationStrings(localized);
    expect(strings.length).toBeGreaterThan(0);
    for (const text of strings) expect(text, `Unexpected Spanish in: ${text}`).not.toMatch(/[áéíóúñ¿¡]/i);
  });

  it.each(spanishIntents)("keeps %s in Spanish presentation", (intent) => {
    const spec = buildErpSpec(intent);
    expect(spec).toBeTruthy();
    const localized = localizeSpec(spec!, "es");
    const strings = collectPresentationStrings(localized);
    expect(strings.join(" ")).toMatch(/[áéíóúñ]/i);
  });
});