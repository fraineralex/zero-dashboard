/** Allocate readable rows instead of squeezing every ranking into a fixed-height plot. */
export function horizontalBarLayout(rowCount: number, seriesCount: number, valueLabels: string[]) {
  const rows = Math.max(1, Math.floor(rowCount));
  const series = Math.max(1, Math.floor(seriesCount));
  const height = Math.max(184, rows * Math.max(42, series * 28 + 14) + 54);
  const labelWidth = Math.min(136, Math.max(40, ...valueLabels.map((label) => label.length * 6.5 + 12)));
  return { height, scroll: height > 440, rightMargin: valueLabels.length ? labelWidth : 16 };
}
