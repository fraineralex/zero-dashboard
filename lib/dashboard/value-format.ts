/** Shared by chart labels and both desktop and mobile table cells. */
export const formatValue = (value: unknown, format?: string): string => {
  if (value === null || value === undefined) return "—";
  if (typeof value !== "number") return String(value);
  if (!Number.isFinite(value)) return "—";
  if (format === "dopExact") return new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(value);
  if (format === "dopPrecise") return new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 2 }).format(value);
  if (format === "dop") {
    const magnitude = Math.abs(value);
    const divisor = magnitude >= 1_000_000 ? 1_000_000 : magnitude >= 1_000 ? 1_000 : 1;
    const suffix = divisor === 1_000_000 ? "M" : divisor === 1_000 ? "K" : "";
    return `RD$${new Intl.NumberFormat("en-US", { maximumFractionDigits: divisor === 1_000_000 ? 2 : 1 }).format(value / divisor)}${suffix}`;
  }
  if (format === "currency") return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
  if (format === "percent") return `${value.toFixed(1)}%`;
  return new Intl.NumberFormat("en-US", { notation: value > 9999 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
};
