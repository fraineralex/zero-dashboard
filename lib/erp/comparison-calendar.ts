import { requestedDateRange } from "./business-question";
import { demoToday } from "./demo";
import { normalizeErpQuestion } from "./question-language";
import { requestedBusinessTimeGrain } from "./source-discovery";

export type ComparisonCalendar = { from: string; to: string; grain: "day" | "week" };
const dayMs = 86_400_000;
const isoDay = (value: number) => new Date(value).toISOString().slice(0, 10);
const dayNumber = (value: string) => Date.parse(`${value}T12:00:00Z`);
const validDay = (value: string) => /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dayNumber(value)) && isoDay(dayNumber(value)) === value;
const months: Record<string, string> = { enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06", julio: "07", agosto: "08", septiembre: "09", octubre: "10", noviembre: "11", diciembre: "12" };
const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** Exact dates precede month alignment; a partial month must never be widened. */
export function requestedComparisonCalendar(intent: string, today = demoToday): ComparisonCalendar | undefined {
  const text = normalizeErpQuestion(intent);
  const grain = requestedBusinessTimeGrain(intent);
  const partialScope = /\bhoy\b|\bayer\b|ultimos? \d+ dias|esta semana|semana pasada|20\d{2}-\d{2}-\d{2}|del \d+ al \d+ de/.test(text);
  if (grain !== "day" && grain !== "week" && !partialScope) return undefined;
  // Hourly alignment needs timestamps in every source, not silently rounded dates.
  if (/por hora|ultima hora|ultimas? \d+ horas?/.test(text)) return undefined;
  let range = requestedDateRange(intent, today);
  const dates = [...text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((match) => match[1]);
  const isoMonths = [...text.matchAll(/\b(20\d{2}-(?:0[1-9]|1[0-2]))\b(?!-\d{2})/g)].map((match) => match[1]);
  const namedMonths = [...text.matchAll(new RegExp(`\\b(${Object.keys(months).join("|")})(?:\\s+(?:de\\s+)?(20\\d{2}))?\\b`, "g"))];
  if (!dates.length && isoMonths.length) range = { from: `${isoMonths[0]}-01`, to: monthEnd(isoMonths[1] ?? isoMonths[0]) };
  if (!dates.length && !/del \d+ al \d+ de/.test(text) && namedMonths.length === 2) {
    const year = namedMonths[1][2] ?? namedMonths[0][2] ?? today.slice(0, 4);
    range = { from: `${namedMonths[0][2] ?? year}-${months[namedMonths[0][1]]}-01`, to: monthEnd(`${namedMonths[1][2] ?? year}-${months[namedMonths[1][1]]}`) };
  }
  if (dates.length) range = { from: dates[0], to: dates[1] ?? dates[0] };
  const days = text.match(/ultimos? (\d+) dias?/);
  if (days) range = { from: isoDay(dayNumber(today) - (Number(days[1]) - 1) * dayMs), to: today };
  if (!range && /\bhoy\b|\bayer\b/.test(text)) {
    const date = /\bayer\b/.test(text) ? isoDay(dayNumber(today) - dayMs) : today;
    range = { from: date, to: date };
  }
  if (!range) {
    const month = /mes anterior|mes pasado/.test(text)
      ? new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7)
      : today.slice(0, 7);
    const [year, number] = month.split("-").map(Number);
    range = { from: `${month}-01`, to: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
  }
  return { ...range, grain: grain === "week" ? "week" : "day" };
}

export function comparisonCalendarIssue(calendar: ComparisonCalendar): string | null {
  if (!["day", "week"].includes(calendar.grain) || !validDay(calendar.from) || !validDay(calendar.to)) return "El intervalo debe contener fechas válidas y precisión diaria o semanal.";
  const days = (dayNumber(calendar.to) - dayNumber(calendar.from)) / dayMs + 1;
  return days < 1 || days > 366 ? "El intervalo diario o semanal debe estar ordenado y no superar 366 días." : null;
}

/** Mondays define weekly labels, but source queries are clipped to the requested interval. */
export function comparisonCalendarBuckets(calendar: ComparisonCalendar) {
  const issue = comparisonCalendarIssue(calendar);
  if (issue) throw new Error(issue);
  const buckets: { key: string; from: string; to: string }[] = [];
  for (let cursor = dayNumber(calendar.from); cursor <= dayNumber(calendar.to);) {
    const date = new Date(cursor);
    const start = calendar.grain === "week" ? cursor - (date.getUTCDay() + 6) % 7 * dayMs : cursor;
    const end = Math.min(start + (calendar.grain === "week" ? 6 : 0) * dayMs, dayNumber(calendar.to));
    buckets.push({ key: isoDay(start), from: isoDay(cursor), to: isoDay(end) });
    cursor = end + dayMs;
  }
  return buckets;
}
