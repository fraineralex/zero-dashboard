import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { planBusinessWithLunaMock } = vi.hoisted(() => ({ planBusinessWithLunaMock: vi.fn() }));
vi.mock("@/lib/erp/luna-business-planner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/erp/luna-business-planner")>()),
  planBusinessWithLuna: planBusinessWithLunaMock,
}));
vi.mock("@/lib/ui-memory/decision", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ui-memory/decision")>()),
  evaluateCapabilityDecision: vi.fn().mockResolvedValue({ decision: "compose_existing", source: "jev" }),
}));

import { POST } from "@/app/api/compose/route";
import { demoErpProvider, demoToday } from "@/lib/erp/demo";
import { requestedDateRange } from "@/lib/erp/business-question";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

async function compose(intent: string, period: { from: string; to: string; label: string }) {
  const request = new Request("http://localhost/api/compose", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `context-period-test-${Date.now()}-${Math.random()}` },
    body: JSON.stringify({ intent, source: "text", context: { area: "overview", period } }),
  });
  const response = await POST(request);
  const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
  return { response, events, completed: events.find((event) => event.type === "complete") };
}

describe("POST /api/compose", () => {
  it("replans once when a generated business view fails its rendered fidelity check", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-gateway-key");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const intent = "Muestra el margen bruto por producto de este mes, ordenado de mayor a menor, en una tabla";
    planBusinessWithLunaMock
      .mockResolvedValueOnce({ source: "salesLines", period: "thisMonth", groupBy: "product", measures: [{ field: "subtotal", label: "Ventas", aggregation: "sum" }], view: "table", limit: 30, title: "Ventas por producto" })
      .mockResolvedValueOnce({ source: "salesLines", period: "thisMonth", groupBy: "product", measures: [{ field: "grossProfit", label: "Utilidad bruta", aggregation: "sum" }, { field: "subtotal", label: "Ventas", aggregation: "sum" }], derived: { kind: "ratioPercent", numerator: "grossProfit", denominator: "subtotal", label: "Margen bruto (%)" }, orderBy: { field: "ratioPercent", direction: "desc" }, view: "table", limit: 30, title: "Margen bruto por producto" });
    const { response, completed, events } = await compose(intent, { from: "2026-09-01", to: "2026-09-30", label: "Mes actual" });
    const plan = completed?.spec?.state?.business?.plan;

    expect(response.status).toBe(200);
    expect(planBusinessWithLunaMock).toHaveBeenCalledTimes(2);
    expect(planBusinessWithLunaMock.mock.calls[1][2]).toContain("rejected after rendering");
    expect(plan).toMatchObject({ source: "salesLines", groupBy: "product", view: "table", orderBy: { field: "ratioPercent", direction: "desc" } });
    expect(events.some((event) => event.diagnostics?.stopReason === "validated-business-query-plan")).toBe(true);
  });

  it("carries the canvas range into a prepared ERP chart without overriding explicit dates", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const to = demoToday;
    const from = new Date(Date.parse(`${to}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const { response, completed } = await compose("Muestra ventas de punto de venta por método de pago en gráfico de tarta", { from, to, label: "Últimos dos días" });
    const plan = completed?.spec?.state?.business?.plan;

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ period: "all", dateRange: { from, to } });
    expect(completed.spec.elements.root.props.subtitle).toContain(`${from} – ${to}`);
  });

  it("keeps the prepared payroll, purchases and sales comparison without requiring another model call", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const intent = "Gráfico mostrando nómina vs compras vs ventas";
    const { response, completed, events } = await compose(intent, {
      from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: month,
    });

    expect(response.status).toBe(200);
    expect(completed?.spec?.state?.erp).toMatchObject({ collection: "payrollPurchasesSales", period: month });
    expect(completed?.spec?.elements?.chart?.type).toBe("BarChartCard");
    expect((completed?.spec?.elements?.chart?.props?.data as { name: string }[]).map((row) => row.name)).toEqual([
      "Costo de nómina", "Compras", "Ventas",
    ]);
    expect(events.find((event) => event.type === "step")?.diagnostics?.stopReason).toBe("erp-data-contract");
  });

  it("renders the payroll share by department as a pie using the monthly employer-cost allocation", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const intent = "Gráfico de tarta con el porcentaje que se lleva cada departamento en nómina del total";
    const { response, completed } = await compose(intent, {
      from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: month,
    });
    const plan = completed?.spec?.state?.business?.plan;
    const rows = completed?.spec?.elements?.chart?.props?.data as { name: string; value: number }[];
    const details = completed?.spec?.elements?.records?.props?.data as { share: number }[];

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ source: "payrollCostAllocations", groupBy: "department", view: "pie", measures: [{ field: "amount" }] });
    expect(completed?.spec?.elements?.chart?.type).toBe("PieChartCard");
    expect(rows.map((row) => row.name)).toEqual(expect.arrayContaining(["Ventas", "Compras", "Contabilidad", "Almacén"]));
    expect(details.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    const payrollEmployerCost = Number(demoErpProvider.list("payrollRuns").find((row) => row.period === month)?.employerCost ?? 0);
    expect(rows.reduce((sum, row) => sum + row.value, 0)).toBe(payrollEmployerCost);
  });

  it("composes last-hour POS sales by cashier without treating the request as a cross-module comparison", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const intent = "Muestra las ventas del punto de venta de la última hora por cajera, con sus nombres y montos";
    const { response, completed, events } = await compose(intent, { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: "Mes seleccionado" });
    const plan = completed?.spec?.state?.business?.plan;
    const table = completed?.spec?.elements?.records;
    const rows = table?.props?.data as { cashier: string; amount: number }[];

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ source: "posTickets", period: "all", groupBy: "cashier", view: "table" });
    expect(Date.parse(plan.timeRange.to) - Date.parse(plan.timeRange.from)).toBe(3_600_000);
    expect(events.some((event) => event.diagnostics?.stopReason === "multi-business-plan-rejected")).toBe(false);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.cashier && row.amount > 0)).toBe(true);
  });

  it("composes journal entries by account with monthly scope and separate debit and credit measures", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const intent = "Muéstrame los asientos contables de este mes por cuenta, con débito y crédito, en una tabla";
    const { response, completed } = await compose(intent, { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: "Mes actual" });
    const plan = completed?.spec?.state?.business?.plan;
    const table = completed?.spec?.elements?.records;
    const rows = table?.props?.data as { account: string; debit: number; credit: number }[];

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ source: "journalEntries", period: "thisMonth", groupBy: "account", view: "table" });
    expect(plan.measures).toEqual([{ field: "debit", label: "Débito" }, { field: "credit", label: "Crédito" }]);
    expect(table?.props?.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "account", label: "Cuenta" }),
      expect.objectContaining({ key: "debit", label: "Débito" }),
      expect.objectContaining({ key: "credit", label: "Crédito" }),
    ]));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.account && Number.isFinite(row.debit) && Number.isFinite(row.credit))).toBe(true);
  });

  it("renders a useful provisional account-balance table instead of hiding journal movements", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const intent = "Balance de comprobación por cuenta de este mes, con saldo deudor y saldo acreedor";
    const { response, completed } = await compose(intent, { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: "Mes actual" });
    const plan = completed?.spec?.state?.business?.plan;
    const table = completed?.spec?.elements?.records;

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ source: "journalEntries", period: "thisMonth", groupBy: "account", accountingBalance: "periodMovements" });
    expect(table?.props?.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "debitBalance", label: "Saldo deudor" }),
      expect.objectContaining({ key: "creditBalance", label: "Saldo acreedor" }),
    ]));
    expect(String(table?.props?.description)).toContain("No incluye saldos iniciales ni asientos de cierre");
    expect(completed?.spec?.elements?.empty).toBeUndefined();
  });

  it("keeps the requested twelve-month payroll-tax trend instead of narrowing it to the canvas month", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const intent = "Gráfico de líneas de pagos de TSS e INFOTEP patronales mes a mes durante los últimos 12 meses";
    const { response, completed } = await compose(intent, { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: "Mes seleccionado" });
    const plan = completed?.spec?.state?.business?.plan;
    const range = requestedDateRange(intent);

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ source: "payrollTaxPayments", dateRange: range });
    expect(range?.from.startsWith(month)).toBe(false);
    expect(completed?.spec?.elements?.chart?.props?.data).toHaveLength(12);
    expect(completed?.spec?.elements?.records?.props?.data).toHaveLength(24);
  });

  it("uses one selected full month for the requested combined expense and payroll pie", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const intent = "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc";
    const month = demoToday.slice(0, 7);
    const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const { response, completed } = await compose(intent, { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}`, label: month });
    const plan = completed?.spec?.state?.multiBusiness?.plan;
    const rows = completed?.spec?.elements?.records?.props?.data as { name: string; value: number; share: number; module: string }[];
    const chart = completed?.spec?.elements?.chart?.props?.data as { name: string; value: number }[];
    const expenses = rows.filter((row) => row.module === "Gastos");
    const payroll = rows.filter((row) => row.module === "Nómina");
    const expectedExpenses = demoErpProvider.list("expenseEntries").filter((row) => String(row.date).startsWith(month));
    const expectedExpenseTotal = expectedExpenses.reduce((sum, row) => sum + Number(row.amount), 0);
    const expectedPayrollTotal = Number(demoErpProvider.list("payrollRuns").find((row) => row.period === month)?.employerCost);

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ month, view: "pie" });
    expect(completed?.spec?.elements?.chart?.type).toBe("PieChartCard");
    expect(chart).toHaveLength(10);
    expect(rows).toHaveLength(10);
    expect(rows.map((row) => row.name)).toEqual(expect.arrayContaining([
      "Logística · Gastos", "Alquiler · Gastos", "Servicios · Gastos", "Mantenimiento · Gastos", "Marketing · Gastos",
      "Salario base · Nómina", "Comisiones · Nómina", "Horas extra · Nómina", "TSS patronal · Nómina", "INFOTEP patronal · Nómina",
    ]));
    expect(expenses.reduce((sum, row) => sum + row.value, 0)).toBe(expectedExpenseTotal);
    expect(payroll.reduce((sum, row) => sum + row.value, 0)).toBe(expectedPayrollTotal);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
  });

  it("does not pretend monthly payroll values are daily when the canvas selects only part of a month", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const intent = "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc";
    const { completed, events } = await compose(intent, { from: "2026-09-22", to: "2026-09-29", label: "Rango parcial" });

    expect(events[0].diagnostics.stopReason).toBe("context-granularity-mismatch");
    expect(completed?.spec?.elements?.chart).toBeUndefined();
    expect(completed?.spec?.elements?.gap?.props?.body).toContain("detalle mensual");
  });
});
