import { describe, expect, it } from "vitest";
import { mobileTableRecord, type TableColumn } from "./table-presentation";
import { dataTablePropsSchema } from "./catalog";
import { formatValue } from "./value-format";
import { validateCanvasDesign } from "./design-system";

describe("faithful primary result and identity on responsive tables", () => {
  const columns: TableColumn[] = [{ key: "gross", label: "Bruto", format: "dop" }, { key: "net", label: "Neto", format: "dop" }, { key: "difference", label: "Diferencia", format: "dop" }];
  it("highlights the requested calculation, not a hardcoded net amount or fake record number", () => {
    const result = mobileTableRecord({ gross: 685900, net: 623280, difference: 62620 }, columns, { primaryValueKey: "difference", rowLabel: "Total de agosto" });
    expect(result.identity).toBe("Total de agosto");
    expect(result.primary?.key).toBe("difference");
    expect(result.details.map((column) => column.key)).toEqual(["gross", "net"]);
  });
  it("keeps visible names, references and all remaining requested fields", () => {
    const visible: TableColumn[] = [{ key: "id", label: "SKU" }, { key: "product", label: "Producto" }, { key: "warehouse", label: "Almacén" }, { key: "unitCost", label: "Costo", format: "dop" }, { key: "rowProduct", label: "Valor", format: "dop" }];
    const result = mobileTableRecord({ id: "SKU-1", product: "Nombre identificable", warehouse: "SD", unitCost: 500, rowProduct: 0 }, visible);
    expect(result.identity).toBe("Nombre identificable");
    expect(result.primary?.key).toBe("rowProduct");
    expect(result.details.map((column) => column.key)).toEqual(["id", "warehouse", "unitCost"]);
    expect(formatValue(0, "dopExact")).toContain("0");
  });
  it("supports cashier, supplier and department identities instead of anonymous indexes", () => {
    for (const key of ["cashier", "supplier", "department", "warehouse", "category"]) {
      expect(mobileTableRecord({ [key]: "Identidad", amount: 100 }, [{ key, label: key }, { key: "amount", label: "Importe", format: "dop" }]).identity).toBe("Identidad");
    }
  });
  it("does not expose hidden row values as identity or primary answer", () => {
    const result = mobileTableRecord({ employee: "Oculto", net: 999, available: 10 }, [{ key: "available", label: "Disponible", format: "number" }], { primaryValueKey: "net", identityKey: "employee" });
    expect(result.identity).not.toBe("Oculto");
    expect(result.primary?.key).toBe("available");
  });
  it("preserves percentages, negative numbers and unknown values with their own units", () => {
    const result = mobileTableRecord({ ratioPercent: 0, amount: 50 }, [{ key: "amount", label: "Importe", format: "dop" }, { key: "ratioPercent", label: "% solicitado", format: "percent" }]);
    expect(result.primary?.format).toBe("percent");
    expect(formatValue(0, result.primary?.format)).toBe("0.0%");
    expect(formatValue(null, "dopExact")).toBe("—");
    expect(formatValue(-12, "number")).toBe("-12");
    const quantity = mobileTableRecord({}, [{ key: "amount", label: "Costo", format: "dop" }, { key: "available", label: "Unidades", format: "number" }], { primaryValueKey: "available" });
    expect(formatValue(20, quantity.primary?.format)).toBe("20");
  });
  it("validates generated emphasis references against visible columns", () => {
    const props = { title: "Resultado", data: [{ gross: 100, net: 80, difference: 20 }], columns, primaryValueKey: "difference", rowLabel: "Total" };
    expect(dataTablePropsSchema.safeParse(props).success).toBe(true);
    expect(dataTablePropsSchema.safeParse({ ...props, primaryValueKey: "hidden" }).success).toBe(false);
    expect(dataTablePropsSchema.safeParse({ ...props, identityKey: "hidden" }).success).toBe(false);
    expect(validateCanvasDesign({ root: "root", state: {}, elements: { root: { type: "TableFocus", props: { title: "Resultado", subtitle: "Demo" }, children: ["table"] }, table: { type: "DataTable", props: { ...props, primaryValueKey: "hidden" }, children: [] } } })).toBe("invalid-table:table");
  });
});
