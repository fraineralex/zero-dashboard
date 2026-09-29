import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/compose/route";
import { demoToday } from "@/lib/erp/demo";

afterEach(() => vi.unstubAllEnvs());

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

  it("uses one selected full month for the requested combined expense and payroll pie", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const intent = "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc";
    const { response, completed } = await compose(intent, { from: "2026-09-01", to: "2026-09-30", label: "Septiembre 2026" });
    const plan = completed?.spec?.state?.multiBusiness?.plan;
    const rows = completed?.spec?.elements?.records?.props?.data as { name: string; value: number; share: number }[];

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ month: "2026-09", view: "pie" });
    expect(completed?.spec?.elements?.chart?.type).toBe("PieChartCard");
    expect(rows.map((row) => row.name)).toEqual(expect.arrayContaining([
      "Salario base · Nómina", "Comisiones · Nómina", "Horas extra · Nómina", "TSS patronal · Nómina", "INFOTEP patronal · Nómina",
    ]));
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
