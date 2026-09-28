export type TableColumn = { key: string; label: string; format?: string };
export type TablePresentation = { primaryValueKey?: string; identityKey?: string; rowLabel?: string };

/** Mobile emphasis can reference only visible columns, never hidden row fields. */
export function mobileTableRecord(row: Record<string, unknown>, columns: TableColumn[], presentation: TablePresentation = {}) {
  const visible = (key: string | undefined) => columns.find((column) => column.key === key);
  const primary = visible(presentation.primaryValueKey)
    ?? columns.find((column) => ["rowProduct", "difference", "ratioPercent"].includes(column.key))
    ?? columns.find((column) => ["dop", "currency", "percent"].includes(column.format ?? ""))
    ?? columns.find((column) => column.format === "number");
  const identityCandidates = ["name", "employee", "customer", "supplier", "cashier", "product", "department", "warehouse", "category", "id", "period", "date", "month"];
  const identity = visible(presentation.identityKey)
    ?? identityCandidates.map(visible).find((column) => column && column.key !== primary?.key && row[column.key] !== undefined && row[column.key] !== null && String(row[column.key]).length > 0);
  return {
    identity: identity ? String(row[identity.key] ?? "—") : presentation.rowLabel ?? "Resultado solicitado",
    identityColumn: identity,
    primary,
    details: columns.filter((column) => column.key !== identity?.key && column.key !== primary?.key),
  };
}
