import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/compose/route";
import { demoToday } from "@/lib/erp/demo";

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/compose", () => {
  it("carries the canvas range into a prepared ERP chart without overriding explicit dates", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    const to = demoToday;
    const from = new Date(Date.parse(`${to}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const request = new Request("http://localhost/api/compose", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `context-period-test-${Date.now()}` },
      body: JSON.stringify({
        intent: "Muestra ventas de punto de venta por método de pago en gráfico de tarta",
        source: "text",
        context: { area: "overview", period: { from, to, label: "Últimos dos días" } },
      }),
    });

    const response = await POST(request);
    const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
    const completed = events.find((event) => event.type === "complete");
    const plan = completed?.spec?.state?.business?.plan;

    expect(response.status).toBe(200);
    expect(plan).toMatchObject({ period: "all", dateRange: { from, to } });
    expect(completed.spec.elements.root.props.subtitle).toContain(`${from} – ${to}`);
  });
});
