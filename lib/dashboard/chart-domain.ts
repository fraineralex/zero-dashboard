/** Bars encode distance from zero, including when every observed value is negative. */
export function signedBarDomain([minimum, maximum]: [number, number]): [number, number] {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return [0, 1];
  const lower = Math.min(0, minimum);
  const upper = Math.max(0, maximum);
  return lower === upper ? [0, 1] : [lower, upper];
}
