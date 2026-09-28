import { demoToday } from "./demo";
import { normalizeErpQuestion } from "./question-language";

const monthNumbers: Record<string, string> = {
  enero: "01", febrero: "02", marzo: "03", abril: "04", mayo: "05", junio: "06",
  julio: "07", agosto: "08", septiembre: "09", octubre: "10", noviembre: "11", diciembre: "12",
};

const shiftMonth = (month: string, offset: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + offset, 1)).toISOString().slice(0, 7);

/** Resolve only a single-month scope; date ranges and finer grains belong to the temporal planner. */
export function requestedCalendarMonth(intent: string, today = demoToday): string | null {
  const text = normalizeErpQuestion(intent);
  if (/\b(?:hoy|ayer|esta semana|semana pasada|este ano|ano actual|trimestre|ultimos?\s+\d+\s+dias?)\b|\b20\d{2}-\d{2}-\d{2}\b|\bdel\s+\d+\s+al\s+\d+\b/.test(text)) return null;
  const isoMonths = [...text.matchAll(/\b(20\d{2}-(?:0[1-9]|1[0-2]))\b/g)];
  if (isoMonths.length > 1) return null;
  if (isoMonths.length === 1) return isoMonths[0][1];
  if (/mes anterior|mes pasado/.test(text)) return shiftMonth(today.slice(0, 7), -1);
  const namedMonths = [...text.matchAll(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+)?(20\d{2}))?\b/g)];
  if (namedMonths.length > 1) return null;
  if (namedMonths.length === 1) {
    const [, name, requestedYear] = namedMonths[0];
    const currentYear = Number(today.slice(0, 4));
    const currentMonthNumber = Number(today.slice(5, 7));
    const requestedMonthNumber = Number(monthNumbers[name]);
    const year = requestedYear ? Number(requestedYear) : requestedMonthNumber > currentMonthNumber ? currentYear - 1 : currentYear;
    return `${year}-${monthNumbers[name]}`;
  }
  if (/\b20\d{2}\b/.test(text)) return null;
  return today.slice(0, 7);
}
