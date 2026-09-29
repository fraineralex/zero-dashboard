import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { generateTextMock } = vi.hoisted(() => ({ generateTextMock: vi.fn() }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: generateTextMock,
}));

import { demoErpProvider, demoToday, type ErpReadProvider } from "@/lib/erp/demo";
import { planMultiBusinessWithLuna } from "@/lib/erp/luna-multi-planner";

afterEach(() => vi.clearAllMocks());

describe("multi-business planner source catalog", () => {
  it("exposes every real category, including labels after the first fifteen", async () => {
    const month = demoToday.slice(0, 7);
    const extraPayrollLines = Array.from({ length: 18 }, (_, index) => ({
      id: `PAY-${month}-EXTRA-${index + 1}`,
      period: month,
      category: `Partida patronal extraordinaria ${index + 1}`,
      amount: 1_000 + index,
      basis: "Aporte empresa",
    }));
    const provider: ErpReadProvider = {
      list: (source) => source === "payrollCostLines"
        ? [...demoErpProvider.list(source), ...extraPayrollLines]
        : demoErpProvider.list(source),
    };
    const intent = "Gráfico de tarta por categorías de gastos y nómina este mes";
    generateTextMock.mockResolvedValue({ output: {
      answerable: true,
      plan: {
        metrics: [
          { source: "expenseEntries", field: "amount", label: "Gastos operativos", filters: [], groupBy: "category" },
          { source: "payrollCostLines", field: "amount", label: "Componentes de nómina", filters: [], groupBy: "category" },
        ],
        derived: null,
        view: "pie",
        title: "Gastos y nómina por categoría",
      },
    } });

    const plan = await planMultiBusinessWithLuna(intent, AbortSignal.timeout(1_000), provider);
    const prompt = JSON.parse(String(generateTextMock.mock.calls[0][0].prompt)) as {
      catalog: { source: string; filters: { category?: string[] } }[];
    };
    const payrollCategories = prompt.catalog.find((source) => source.source === "payrollCostLines")?.filters.category ?? [];

    expect(plan.metrics.map((metric) => metric.source)).toEqual(["expenseEntries", "payrollCostLines"]);
    expect(payrollCategories).toHaveLength(23);
    expect(payrollCategories).toContain("Partida patronal extraordinaria 18");
  });
});
