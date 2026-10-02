import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { POST } from "@/app/api/compose/route";
import { createContext } from "./context";
import { buildEmptySpec } from "./specs";
import { SHOWCASE_VIEWS } from "./showcase";
import { dashboardCatalog } from "./catalog";
import { requestFidelityIssue } from "./fidelity";
import { demoErpProvider, demoToday } from "@/lib/erp/demo";
import type { DashboardSpec } from "@/types/analytics";

afterEach(() => vi.unstubAllEnvs());

async function answer(intent: string, source: "text" | "voice") {
  vi.stubEnv("AI_GATEWAY_API_KEY", "");
  vi.stubEnv("VERCEL_OIDC_TOKEN", "");
  const response = await POST(new Request("http://localhost/api/compose", {
    method: "POST", headers: { "x-forwarded-for": `showcase-${source}-${Math.random()}` },
    body: JSON.stringify({ intent, source, context: createContext("overview"), initialSpec: buildEmptySpec() }),
  }));
  expect(response.status).toBe(200);
  const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
  const spec = events.find((event) => event.type === "complete").spec as DashboardSpec;
  expect(dashboardCatalog.validate(spec).success).toBe(true);
  expect(requestFidelityIssue(intent, spec)).toBeNull();
  expect(events.find((event) => event.type === "step").diagnostics.mode).toBe("deterministic");
  return spec;
}

describe("Zero Dash's demonstration uses the normal data-backed query path", () => {
  for (const intent of ["distribución de nómina", "Distribución de nómina este mes", "Show me a donut chart of payroll cost by department this month", "Payroll vs purchases vs sales", "Show me the 5 customers who billed the most this month with names and amounts"]) {
    it(`resolves spoken variants without a generic dashboard: ${intent}`, async () => {
      const spec = await answer(intent, "voice");
      expect(Object.values(spec.elements).some((element) => ["PieChartCard", "BarChartCard"].includes(element.type))).toBe(true);
    });
  }
  it("starts with zero business blocks and a valid empty canvas", () => {
    const spec = buildEmptySpec();
    expect(spec.elements[spec.root].children).toEqual([]);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
  });
  for (const source of ["text", "voice"] as const) {
    it(`${source}: monthly payroll donut reconciles with the company's payroll cost`, async () => {
      const spec = await answer(SHOWCASE_VIEWS[0].intent, source);
      const chart = Object.values(spec.elements).find((element) => element.type === "PieChartCard")!;
      expect(chart.props.chartStyle).toBe("donut");
      const rows = chart.props.data as { name: string; value: number }[];
      expect(rows).toHaveLength(4);
      expect(rows.map((row) => row.name)).toEqual(expect.arrayContaining(["Ventas", "Compras", "Contabilidad", "Almacén"]));
      const run = demoErpProvider.list("payrollRuns").find((row) => row.period === demoToday.slice(0, 7))!;
      expect(rows.reduce((sum, row) => sum + row.value, 0)).toBeCloseTo(Number(run.employerCost), 2);
    });
    it(`${source}: compares all three areas using the same month`, async () => {
      const spec = await answer(SHOWCASE_VIEWS[1].intent, source);
      const chart = Object.values(spec.elements).find((element) => element.type === "BarChartCard")!;
      const rows = chart.props.data as { name: string; value: number }[];
      expect(rows.map((row) => row.name)).toEqual(["Costo de nómina", "Compras", "Ventas"]);
      for (const [label, collection] of [["Compras", "purchaseOrders"], ["Ventas", "salesOrders"]] as const) {
        const expected = demoErpProvider.list(collection).filter((row) => String(row.date).startsWith(demoToday.slice(0, 7))).reduce((sum, row) => sum + Number(row.amount), 0);
        expect(rows.find((row) => row.name === label)?.value).toBe(expected);
      }
    });
    it(`${source}: exactly five named customers with reconciled monthly billing`, async () => {
      const spec = await answer(SHOWCASE_VIEWS[2].intent, source);
      const table = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
      const rows = table.props.data as { customer: string; amount: number }[];
      const groups = new Map<string, number>();
      for (const row of demoErpProvider.list("customerInvoices").filter((row) => String(row.date).startsWith(demoToday.slice(0, 7)))) groups.set(String(row.customer), (groups.get(String(row.customer)) ?? 0) + Number(row.amount));
      const expected = [...groups].sort((a, b) => b[1] - a[1]).slice(0, 5);
      expect(rows).toHaveLength(5);
      expect(rows.map((row) => [row.customer, row.amount])).toEqual(expected);
    });
  }
});
