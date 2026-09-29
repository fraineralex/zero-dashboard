import { describe, expect, it } from "vitest";
import { comparisonCalendarBuckets, comparisonCalendarIssue, requestedComparisonCalendar } from "./comparison-calendar";
import { buildMultiBusinessSpec, isMultiBusinessQuestion, validateMultiBusinessPlan, type MultiBusinessPlan } from "./multi-business";
import { demoErpProvider, demoToday } from "./demo";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";

const currentMonth = demoToday.slice(0, 7);
const currentMonthEnd = new Date(Date.UTC(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7)), 0)).toISOString().slice(0, 10);
const intent = "Gráfico de líneas de ventas POS y compras por día este mes";
const plan: MultiBusinessPlan = { month: currentMonth, calendar: { from: `${currentMonth}-01`, to: currentMonthEnd, grain: "day" }, view: "line", title: "POS y compras por día", metrics: [
  { source: "posTickets", field: "amount", label: "Ventas POS", filters: [] },
  { source: "purchaseOrders", field: "amount", label: "Compras", filters: [] },
] };

describe("cross-module daily and weekly composition", () => {
  it("aligns independent dated sources into requested daily lines with evidence", () => {
    expect(isMultiBusinessQuestion(intent)).toBe(true);
    expect(requestedComparisonCalendar(intent)).toEqual(plan.calendar);
    expect(validateMultiBusinessPlan(plan, intent)).toBeNull();
    const spec = buildMultiBusinessSpec(plan, intent);
    const rows = spec.elements.chart.props.data as Record<string, unknown>[];
    expect(rows).toHaveLength(Number(currentMonthEnd.slice(-2)));
    expect(rows[0]).toEqual({ month: `${currentMonth}-01`, measure0: null, measure1: null });
    const purchaseDates = new Set(demoErpProvider.list("purchaseOrders").map((row) => String(row.date)));
    const date = String(demoErpProvider.list("posTickets").find((row) => purchaseDates.has(String(row.date)))!.date);
    expect(rows.find((row) => row.month === date)?.measure0).toBe(demoErpProvider.list("posTickets").filter((row) => row.date === date).reduce((sum, row) => sum + Number(row.amount), 0));
    expect(rows.find((row) => row.month === date)?.measure1).toBe(demoErpProvider.list("purchaseOrders").filter((row) => row.date === date).reduce((sum, row) => sum + Number(row.amount), 0));
    expect(spec.elements.records.props.columns).toContainEqual({ key: "month", label: "Día" });
    expect(spec.elements.chart.props.series).toHaveLength(2);
    expect((spec.elements.records.props.data as { records: number }[])[0].records).toBeGreaterThan(0);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
  });
  it("clips weekly queries to partial intervals, never fetching the rest of the week", () => {
    const question = "Tabla de ventas POS y compras por semana del 16 al 22 de septiembre 2026";
    const calendar = requestedComparisonCalendar(question)!;
    expect(comparisonCalendarBuckets(calendar)).toEqual([
      { key: "2026-09-14", from: "2026-09-16", to: "2026-09-20" },
      { key: "2026-09-21", from: "2026-09-21", to: "2026-09-22" },
    ]);
    const spec = buildMultiBusinessSpec({ ...plan, calendar, view: "table" }, question);
    expect(spec.elements.chart).toBeUndefined();
    const rows = spec.elements.records.props.data as { name: string; value: number }[];
    const total = rows.filter((row) => row.name === "Órdenes de compra").reduce((sum, row) => sum + row.value, 0);
    expect(total).toBe(demoErpProvider.list("purchaseOrders").filter((row) => String(row.date) >= "2026-09-16" && String(row.date) <= "2026-09-22").reduce((sum, row) => sum + Number(row.amount), 0));
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });
  it("preserves real zero, null gaps, negatives and formulas per individual day", () => {
    const question = "Líneas de POS menos compras por día del 12 al 14 de septiembre 2026";
    const selected: MultiBusinessPlan = { ...plan, calendar: requestedComparisonCalendar(question), derived: { kind: "formula", terms: [{ metric: 0, coefficient: 1 }, { metric: 1, coefficient: -1 }] } };
    const provider = { list: (source: Parameters<typeof demoErpProvider.list>[0]) => source === "posTickets" ? [{ date: "2026-09-12", amount: 0 }, { date: "2026-09-13", amount: 50 }] : [{ date: "2026-09-12", amount: 10 }] };
    const spec = buildMultiBusinessSpec(selected, question, provider);
    const data = spec.elements.chart.props.data as { value: number | null }[];
    expect(data.map((row) => row.value)).toEqual([-10, null, null]);
    expect(validateMultiBusinessPlan(selected, question.replace("POS", "ventas POS"), provider)).toBeNull();
    expect(() => buildMultiBusinessSpec(selected, question, { list: () => [] })).toThrow("operandos");
  });
  it("does not silently widen a requested range, change a grain or split monthly payroll", () => {
    expect(validateMultiBusinessPlan({ ...plan, calendar: { ...plan.calendar!, grain: "week" } }, intent)).toContain("precisión");
    expect(validateMultiBusinessPlan({ ...plan, calendar: undefined }, intent)).toContain("precisión");
    const payrollIntent = "Líneas de nómina y gastos generales por día este mes";
    const payroll: MultiBusinessPlan = { ...plan, metrics: [{ source: "payrollRuns", field: "gross", label: "Nómina", filters: [] }, { source: "expenseEntries", field: "amount", label: "Gastos", filters: [] }] };
    expect(validateMultiBusinessPlan(payroll, payrollIntent)).toContain("mensual");
    const altered = buildMultiBusinessSpec(plan, intent);
    (altered.elements.chart.props.data as Record<string, unknown>[])[11].measure0 = 999;
    expect(requestFidelityIssue(intent, altered)).toContain("no coinciden");
  });
  it("owns relative, year-crossing and invalid exact calendar scopes", () => {
    expect(requestedComparisonCalendar("POS y compras por día mes anterior", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31", grain: "day" });
    expect(requestedComparisonCalendar("POS y compras últimos 3 días", "2026-01-02")).toEqual({ from: "2025-12-31", to: "2026-01-02", grain: "day" });
    expect(requestedComparisonCalendar("POS y compras hoy", "2026-01-02")).toEqual({ from: "2026-01-02", to: "2026-01-02", grain: "day" });
    expect(requestedComparisonCalendar("POS y compras por día en agosto de 2026")?.from).toBe("2026-08-01");
    expect(requestedComparisonCalendar("POS y compras por semana de julio a septiembre 2026")).toEqual({ from: "2026-07-01", to: "2026-09-30", grain: "week" });
    expect(requestedComparisonCalendar("POS y compras por semana 2025-11 a 2026-01")).toEqual({ from: "2025-11-01", to: "2026-01-31", grain: "week" });
    expect(comparisonCalendarIssue(requestedComparisonCalendar("POS y compras por día 2026-09-20 a 2026-09-12")!)).toContain("ordenado");
    expect(comparisonCalendarIssue(requestedComparisonCalendar("POS y compras por día 2026-02-31")!)).toContain("válidas");
    expect(comparisonCalendarIssue(requestedComparisonCalendar("POS y compras últimos 400 días")!)).toContain("366");
    expect(requestedComparisonCalendar("POS y compras última hora")).toBeUndefined();
  });
});
