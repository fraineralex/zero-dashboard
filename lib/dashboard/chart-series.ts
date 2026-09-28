type ChartRecord = Readonly<Record<string, unknown>>;
const numericValue = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

/** Comparable movement is normalized only over observed values, never synthetic zeros. */
export function normalizedSeriesValues(data: readonly ChartRecord[], key: string): (number | null)[] {
  const values = data.map((row) => numericValue(row[key]));
  const observed = values.filter((value): value is number => value !== null);
  if (!observed.length) return values;
  const min = Math.min(...observed), max = Math.max(...observed);
  return values.map((value) => value === null ? null : max === min ? 50 : Number(((value - min) / (max - min) * 100).toFixed(2)));
}

/** A line cannot draw a singleton surrounded by gaps; retain its visible marker. */
export function needsVisibleLinePoints(data: readonly ChartRecord[], key: string): boolean {
  const values = data.map((row) => numericValue(row[key]));
  const count = values.filter((value) => value !== null).length;
  return count > 0 && (count <= 2 || values.some((value, index) => value !== null && (index === 0 || values[index - 1] === null) && (index === values.length - 1 || values[index + 1] === null)));
}
