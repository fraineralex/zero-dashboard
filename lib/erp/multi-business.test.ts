import { describe, expect, it } from "vitest";
import { requestFidelityIssue } from "@/lib/dashboard/fidelity";
import { buildBusinessSpec } from "@/lib/erp/business-question";
import { demoErpProvider, demoToday, type ErpReadProvider } from "@/lib/erp/demo";
import { applyMultiBusinessContextPeriod, buildMultiBusinessSpec, deterministicBusinessRatioPlan, deterministicCostCompositionPlan, isMultiBusinessQuestion, multiBusinessContextPeriodIssue, requestedBusinessRatio, requestedComparisonMonth, requestedSharedDimension, validateMultiBusinessPlan, type MultiBusinessPlan } from "@/lib/erp/multi-business";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";
import { dashboardCatalog } from "@/lib/dashboard/catalog";

describe("cross-module business plan", () => {
  const intent = "Compara costo de nómina vs gastos generales este mes";
  const plan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Nómina frente a gastos generales", metrics: [
    { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
    { source: "expenseEntries", field: "amount", label: "Gastos generales", filters: [] },
  ] };

  it("does not mistake sales from POS plus requested names and amounts for a cross-module comparison", () => {
    expect(isMultiBusinessQuestion("Muestra las ventas del punto de venta de la última hora por cajera, con sus nombres y montos")).toBe(false);
  });

  it("unifies categories from two independently queried sources into the requested pie", () => {
    const question = "Gráfico de tarta de gastos operativos y componentes de nómina este mes";
    const selected: MultiBusinessPlan = { month: plan.month, view: "pie", title: "Gastos operativos y componentes de nómina", metrics: [
      { source: "expenseEntries", field: "amount", label: "Gastos operativos", filters: [], groupBy: "category" },
      { source: "payrollCostLines", field: "amount", label: "Componentes de nómina", filters: [], groupBy: "category" },
    ] };
    expect(isMultiBusinessQuestion(question)).toBe(true);
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    const spec = buildMultiBusinessSpec(selected, question);
    const rows = spec.elements.chart.props.data as { name: string; source: string; value: number }[];
    expect(spec.elements.chart.type).toBe("PieChartCard");
    expect(rows).toHaveLength(10);
    expect(rows.filter((row) => row.source === "expenseEntries").reduce((sum, row) => sum + row.value, 0)).toBe(149000);
    const payroll = demoErpProvider.list("payrollRuns").find((row) => row.period === plan.month)!;
    expect(rows.filter((row) => row.source === "payrollCostLines").reduce((sum, row) => sum + row.value, 0)).toBe(payroll.employerCost);
    expect(spec.elements.records.props.total).toBe(149000 + Number(payroll.employerCost));
    expect((spec.elements.records.props.data as { share: number }[]).reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    expect(rows.some((row) => row.name === "Comisiones · Nómina")).toBe(true);
    expect(rows.some((row) => row.name === "Servicios · Gastos")).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    const original = "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc";
    expect(isMultiBusinessQuestion(original)).toBe(true);
    expect(validateMultiBusinessPlan(selected, original)).toBeNull();
    expect(requestFidelityIssue(original, buildMultiBusinessSpec(selected, original))).toBeNull();
    const deterministic = deterministicCostCompositionPlan(original)!;
    expect(deterministic.view).toBe("pie");
    expect(deterministic.metrics.map(({ source, groupBy }) => [source, groupBy])).toEqual([
      ["expenseEntries", "category"], ["payrollCostLines", "category"],
    ]);
    expect(validateMultiBusinessPlan(deterministic, original)).toBeNull();
    const deterministicSpec = buildMultiBusinessSpec(deterministic, original);
    expect(deterministicSpec.elements.chart.type).toBe("PieChartCard");
    const costRows = deterministicSpec.elements.records.props.data as { name: string; value: number; share: number; module: string }[];
    expect(costRows.map((row) => row.name)).toEqual(expect.arrayContaining([
      "Salario base · Nómina", "Comisiones · Nómina", "Horas extra · Nómina", "TSS patronal · Nómina", "INFOTEP patronal · Nómina",
    ]));
    expect(costRows.filter((row) => row.module === "Nómina").reduce((sum, row) => sum + row.value, 0)).toBe(Number(demoErpProvider.list("payrollRuns").find((row) => row.period === deterministic.month)?.employerCost));
    expect(costRows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    expect(requestFidelityIssue(original, deterministicSpec)).toBeNull();
    expect(validateMultiBusinessPlan({ ...selected, metrics: selected.metrics.map((metric) => ({ ...metric, groupBy: undefined })) }, question)).toContain("desglose");
    expect(requestFidelityIssue(question, buildBusinessSpec({ source: "payrollCostLines", period: "thisMonth", groupBy: "category", measures: [{ field: "amount", label: "Nómina" }], view: "pie", limit: 20, title: "Solo nómina" }))).toContain("módulos");
  });

  it("infers a payroll category breakdown from named slices even without the word categories", () => {
    const question = "Gráfico de tarta de gastos y nómina por salario base, comisiones, horas extras e impuestos patronales este mes";
    const plan = deterministicCostCompositionPlan(question);

    expect(plan?.view).toBe("pie");
    expect(plan?.metrics.map(({ source, groupBy }) => [source, groupBy])).toEqual([
      ["expenseEntries", "category"], ["payrollCostLines", "category"],
    ]);
    expect(validateMultiBusinessPlan(plan!, question)).toBeNull();

    const spec = buildMultiBusinessSpec(plan!, question);
    const rows = spec.elements.records.props.data as { name: string; module: string; value: number }[];
    expect(rows.map((row) => row.name)).toEqual(expect.arrayContaining([
      "Salario base · Nómina", "Comisiones · Nómina", "Horas extra · Nómina", "TSS patronal · Nómina", "INFOTEP patronal · Nómina",
    ]));
    expect(rows.filter((row) => row.module === "Nómina").reduce((sum, row) => sum + row.value, 0))
      .toBe(Number(demoErpProvider.list("payrollRuns").find((row) => row.period === plan!.month)?.employerCost));
  });

  it("keeps new payroll categories and complete large-category tables while detecting aggregate overlap", () => {
    const question = "Gráfico de tarta de gastos operativos y componentes de nómina este mes";
    const currentMonth = plan.month;
    const bonusAmount = 42_000;
    const additionalTaxAmount = 8_000;
    const additionalBenefitAmount = 4_000;
    const bonus = { id: `PAY-${currentMonth}-BONUS`, period: currentMonth, category: "Bonificación extraordinaria", amount: bonusAmount, basis: "Remuneración bruta" };
    const additionalTax = { id: `PAY-${currentMonth}-TAX`, period: currentMonth, category: "Impuesto patronal adicional", amount: additionalTaxAmount, basis: "Aporte empresa" };
    const additionalBenefit = { id: `PAY-${currentMonth}-BENEFIT`, period: currentMonth, category: "Seguro complementario", amount: additionalBenefitAmount, basis: "Aporte empresa" };
    const additionalExpenses = Array.from({ length: 35 }, (_, index) => ({
      id: `EXP-${currentMonth}-CAT-${index + 1}`,
      date: `${currentMonth}-01`,
      category: `Gasto adicional ${index + 1}`,
      description: `Rubro operativo ${index + 1}`,
      amount: 1_000 + index,
      status: "Pagado",
    }));
    const provider: ErpReadProvider = {
      list: (source) => {
        if (source === "payrollCostLines") return [...demoErpProvider.list(source), bonus, additionalTax, additionalBenefit];
        if (source === "expenseEntries") return [...demoErpProvider.list(source), ...additionalExpenses];
        if (source === "payrollRuns") return demoErpProvider.list(source).map((run) => run.period === currentMonth
          ? { ...run, gross: Number(run.gross) + bonusAmount, employerTaxes: Number(run.employerTaxes) + additionalTaxAmount + additionalBenefitAmount, employerCost: Number(run.employerCost) + bonusAmount + additionalTaxAmount + additionalBenefitAmount }
          : run);
        return demoErpProvider.list(source);
      },
    };
    const selected = deterministicCostCompositionPlan(question)!;
    const spec = buildMultiBusinessSpec(selected, question, provider);
    const rows = spec.elements.records.props.data as { name: string; value: number; source: string }[];
    const chartRows = spec.elements.chart.props.data as { name: string; value: number }[];

    expect(rows.find((row) => row.name === "Bonificación extraordinaria · Nómina")?.value).toBe(bonusAmount);
    expect(rows.find((row) => row.name === "Impuesto patronal adicional · Nómina")?.value).toBe(additionalTaxAmount);
    expect(rows.find((row) => row.name === "Seguro complementario · Nómina")?.value).toBe(additionalBenefitAmount);
    expect(rows.find((row) => row.name === "Gasto adicional 35 · Gastos")?.value).toBe(1_034);
    expect(rows).toHaveLength(48);
    expect(chartRows).toHaveLength(12);
    expect(chartRows.at(-1)?.name).toBe("Otros (37 categorías)");
    const additionalExpenseTotal = additionalExpenses.reduce((sum, expense) => sum + expense.amount, 0);
    expect(chartRows.reduce((sum, row) => sum + row.value, 0)).toBe(149_000 + additionalExpenseTotal + Number(provider.list("payrollRuns").find((row) => row.period === currentMonth)?.employerCost));
    expect(requestFidelityIssue(question, spec, provider)).toBeNull();
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(String(spec.elements.chart.props.description)).toContain("detalle completo en la tabla");

    const duplicatedLedger: MultiBusinessPlan = { ...selected, metrics: [
      ...selected.metrics,
      { source: "payrollRuns", field: "employerCost", label: "Costo completo de nómina", filters: [] },
    ] };
    expect(validateMultiBusinessPlan(duplicatedLedger, question, provider)).toContain("duplicaría");
  });

  it("uses a selected full month for combined payroll and expenses, but rejects unsupported partial-month payroll context", () => {
    const question = "Gráfico de tarta que distribuya las categorías de gastos y nóminas: salario, comisiones, horas extra e impuestos";
    const plan = deterministicCostCompositionPlan(question)!;
    const august = { from: "2026-08-01", to: "2026-08-31", label: "Agosto 2026" };
    expect(applyMultiBusinessContextPeriod(plan, question, august).month).toBe("2026-08");
    expect(multiBusinessContextPeriodIssue(plan, question, august)).toBeNull();
    expect(applyMultiBusinessContextPeriod(plan, `${question} este mes`, august).month).toBe(demoToday.slice(0, 7));
    expect(multiBusinessContextPeriodIssue(plan, question, { from: "2026-09-22", to: "2026-09-29" })).toContain("detalle mensual");
  });

  it.each([
    "Gráfico circular con el reparto por partidas de gastos administrativos y remuneraciones este mes",
    "Pastel porcentual por rubro de gastos generales y nómina mensual",
    "Composición en anillo de gastos operativos y costo de nómina por rubro este mes",
    "Gráfico de rosquilla por partidas de gasto operativo y costo de nómina este mes",
  ])("deterministically plans clear cost compositions despite alternate wording: %s", (question) => {
    const selected = deterministicCostCompositionPlan(question);
    expect(selected).not.toBeNull();
    expect(selected?.view).toBe("pie");
    if (/anillo|rosquilla/i.test(question)) expect(selected?.chartStyle).toBe("donut");
    expect(selected?.metrics.map(({ source, groupBy }) => [source, groupBy])).toEqual([
      ["expenseEntries", "category"], ["payrollCostLines", "category"],
    ]);
    expect(validateMultiBusinessPlan(selected!, question)).toBeNull();
    expect(requestFidelityIssue(question, buildMultiBusinessSpec(selected!, question))).toBeNull();
  });

  it.each([
    "Distribución en gráfico circular de gastos y salarios por categoría, incluyendo sueldo base, comisiones, horas extra e impuestos",
    "Pastel de los rubros de nómina y egresos de este mes: salario base, comisiones, horas extra e impuestos",
    "Quiero ver en porcentajes cada partida de remuneraciones y gastos operativos",
    "Quiero una tarta por rubro que reparta el gasto corriente y el pago de personal de este mes",
    "Composición por rubro de egresos y costo laboral del período actual, estilo dona",
    "Composición por rubro del gasto operacional y costo laboral del período actual, estilo dona",
    "Gráfico de torta: gastos y componentes de nómina separados por rubro",
    "Cómo se reparte la nómina y los gastos operativos entre salarios, comisiones, horas extra e impuestos? gráfico circular",
    "Composición en anillo de gastos operativos y costo de nómina por rubro este mes",
  ])("keeps the requested expense and payroll category pie for paraphrase: %s", (question) => {
    const selected = deterministicCostCompositionPlan(question);
    expect(selected, "a clear cost composition must not depend on a model guess").not.toBeNull();
    expect(selected?.view).toBe("pie");
    expect(selected?.metrics.map(({ source, groupBy }) => [source, groupBy])).toEqual([
      ["expenseEntries", "category"], ["payrollCostLines", "category"],
    ]);
    expect(validateMultiBusinessPlan(selected!, question)).toBeNull();
    const spec = buildMultiBusinessSpec(selected!, question);
    expect(spec.elements.chart.type).toBe("PieChartCard");
    if (/anillo/i.test(question)) expect(spec.elements.chart.props.chartStyle).toBe("donut");
    expect(spec.elements.records.props.data).toHaveLength(10);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it.each([
    "Pastel por partidas de gastos generales y remuneraciones durante 2025",
    "Tendencia de gastos operativos y nómina por categorías en los últimos 6 meses",
  ])("does not force a single-month composition onto a broader period: %s", (question) => {
    expect(deterministicCostCompositionPlan(question)).toBeNull();
  });

  it("renders exactly two slices for parallel payroll and expense shares of total cost", () => {
    const question = "Qué porcentaje de mis costos mensuales se va en nómina y qué porcentaje en gastos operativos? Muéstralo como gráfico de tarta";
    const selected = deterministicCostCompositionPlan(question)!;
    expect(selected).toMatchObject({ view: "pie", metrics: [
      { source: "payrollRuns", field: "employerCost" },
      { source: "expenseEntries", field: "amount" },
    ] });
    expect(selected.derived).toBeUndefined();
    expect(selected.metrics.every((metric) => !metric.groupBy)).toBe(true);
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    const spec = buildMultiBusinessSpec(selected, question);
    const chart = spec.elements.chart.props.data as { name: string; value: number }[];
    const rows = spec.elements.records.props.data as { name: string; value: number; share: number }[];
    expect(chart).toHaveLength(2);
    expect(chart.map((slice) => slice.name)).toEqual(["Costo de nómina", "Gastos generales"]);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("honors an explicit table even when both modules have prepared chart views", () => {
    const question = "Tabla de gastos generales y costo de nómina este mes";
    const selected: MultiBusinessPlan = { ...plan, view: "table" };
    expect(isMultiBusinessQuestion(question)).toBe(true);
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    const spec = buildMultiBusinessSpec(selected, question);
    expect(spec.elements.root.children).toEqual(["records"]);
    expect(spec.elements.chart).toBeUndefined();
    expect((spec.elements.records.props.data as { source: string }[]).map((row) => row.source)).toEqual(["payrollRuns", "expenseEntries"]);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    expect(validateMultiBusinessPlan(plan, question)).toContain("visualización");
  });

  it("detects overlapping payroll components across physical tables before drawing a pie", () => {
    const question = "Tarta de costo de nómina y gastos generales este mes";
    const overlap: MultiBusinessPlan = { ...plan, view: "pie", metrics: [...plan.metrics, { source: "payrollCostLines", field: "amount", label: "Otra nómina", filters: [] }] };
    expect(validateMultiBusinessPlan(overlap, question)).toContain("duplicaría");
    const grossOverlap: MultiBusinessPlan = { ...plan, view: "pie", metrics: [...plan.metrics, { source: "payrollRuns", field: "gross", label: "Bruto", filters: [] }] };
    expect(validateMultiBusinessPlan(grossOverlap, question)).toContain("duplicaría");
    const wrongBasis: MultiBusinessPlan = { ...plan, view: "pie", metrics: [plan.metrics[0], { source: "salesOrders", field: "amount", label: "Ventas", filters: [] }] };
    expect(validateMultiBusinessPlan(wrongBasis, question)).toContain("misma base");
    const paymentBasis: MultiBusinessPlan = { ...plan, view: "pie", metrics: [plan.metrics[0], { source: "payrollTaxPayments", field: "amount", label: "Pagos", filters: [] }] };
    expect(validateMultiBusinessPlan(paymentBasis, question)).toContain("misma base");
    expect(validateMultiBusinessPlan({ ...plan, view: "pie" }, question)).toBeNull();
  });

  it("rejects absent-month data, negative pie slices and altered source-backed values", () => {
    const question = "Tarta de costo de nómina y gastos generales este mes";
    const selected: MultiBusinessPlan = { ...plan, view: "pie" };
    const emptyProvider = { list: () => [] };
    expect(() => buildMultiBusinessSpec(selected, question, emptyProvider)).toThrow("no tiene registros");
    const negativeProvider = { list: (source: Parameters<typeof demoErpProvider.list>[0]) => demoErpProvider.list(source).map((row) => source === "expenseEntries" ? { ...row, amount: -1 } : row) };
    expect(() => buildMultiBusinessSpec(selected, question, negativeProvider)).toThrow("no negativos");
    const spec = buildMultiBusinessSpec(selected, question);
    (spec.elements.chart.props.data as { value: number }[])[0].value++;
    expect(requestFidelityIssue(question, spec)).toContain("no coinciden");
  });

  it("compares two independently sourced measures in the same month", () => {
    expect(isMultiBusinessQuestion(intent)).toBe(true);
    expect(validateMultiBusinessPlan(plan, intent)).toBeNull();
    const spec = buildMultiBusinessSpec(plan, intent);
    expect(spec.elements.chart.type).toBe("BarChartCard");
    const rows = spec.elements.records.props.data as { source: string; value: number; records: number }[];
    expect(rows).toHaveLength(2);
    expect(rows[0].value).toBe(demoErpProvider.list("payrollRuns").find((row) => row.period === plan.month)?.employerCost);
    expect(rows[1].value).toBe(demoErpProvider.list("expenseEntries").filter((row) => String(row.date).startsWith(plan.month)).reduce((sum, row) => sum + Number(row.amount), 0));
    expect(rows.every((row) => row.records > 0)).toBe(true);
    expect((spec.elements.records.props.data as { name: string; module: string }[]).map((row) => [row.name, row.module])).toEqual([["Costo de nómina", "Nómina"], ["Gastos generales", "Gastos"]]);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ source: "payrollRuns", period: "thisMonth", measures: [{ field: "employerCost", label: "Nómina" }], view: "summary", limit: 5, title: "Nómina" }))).toContain("compara");
  });

  it("compares requested categories without mixing their accounting bases", () => {
    const question = "Compara comisiones de nómina con gastos de logística en septiembre 2026";
    const selected: MultiBusinessPlan = { month: "2026-09", title: "Comisiones frente a logística", metrics: [
      { source: "payrollCostLines", field: "amount", label: "Comisiones", filters: [{ field: "category", value: "Comisiones" }] },
      { source: "expenseEntries", field: "amount", label: "Logística", filters: [{ field: "category", value: "Logística" }] },
    ] };
    expect(requestedComparisonMonth(question)).toBe("2026-09");
    expect(validateMultiBusinessPlan(selected, question)).toBeNull();
    expect(validateMultiBusinessPlan({ ...selected, metrics: [selected.metrics[0], { ...selected.metrics[1], filters: [] }] }, question)).toContain("logística");
    const rows = buildMultiBusinessSpec(selected, question).elements.records.props.data as { value: number; records: number }[];
    expect(rows).toHaveLength(2);
    expect(rows[0].value).toBe(demoErpProvider.list("payrollCostLines").find((row) => row.period === "2026-09" && row.category === "Comisiones")?.amount);
    expect(rows[1].value).toBe(demoErpProvider.list("expenseEntries").filter((row) => String(row.date).startsWith("2026-09") && row.category === "Logística").reduce((sum, row) => sum + Number(row.amount), 0));
  });

  it("rejects wrong modules, unrequested filters, pie charts and unaligned periods", () => {
    expect(validateMultiBusinessPlan({ ...plan, metrics: [{ ...plan.metrics[0], source: "expenseEntries", field: "amount" }, plan.metrics[1]] }, intent)).toContain("repite");
    expect(validateMultiBusinessPlan({ ...plan, month: "2026-08" }, intent)).toContain("mes");
    expect(validateMultiBusinessPlan(plan, "Compara costo de nómina vs gastos generales hoy")).toContain("intervalo");
    expect(validateMultiBusinessPlan(plan, "Compara costo de nómina vs gastos generales en tarta")).toContain("tarta");
    expect(validateMultiBusinessPlan({ ...plan, metrics: [{ ...plan.metrics[0], filters: [{ field: "status", value: "Cerrada" }] }, plan.metrics[1]] }, intent)).toContain("filtro no solicitado");
  });

  it("keeps existing prepared comparisons outside the new path", () => {
    expect(isMultiBusinessQuestion("gráfico mostrando nómina vs compras vs ventas")).toBe(false);
    expect(isMultiBusinessQuestion("Compara compras y ventas")).toBe(false);
  });

  it("computes payroll as a share of sales rather than payroll growth", () => {
    const question = "Qué porcentaje de las ventas representa el costo de nómina este mes";
    expect(requestedBusinessRatio(question)).toEqual({ numerator: "payroll", denominator: "sales" });
    expect(isMultiBusinessQuestion(question)).toBe(true);
    const ratioPlan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Peso de la nómina en ventas", metrics: [
      { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
      { source: "salesOrders", field: "amount", label: "Órdenes de venta", filters: [] },
    ], derived: { kind: "ratioPercent", numerator: 0, denominator: 1 } };
    expect(validateMultiBusinessPlan(ratioPlan, question)).toBeNull();
    const spec = buildMultiBusinessSpec(ratioPlan, question);
    expect(spec.elements.root.children).toEqual(["ratio", "records"]);
    expect(spec.elements.chart).toBeUndefined();
    const rows = spec.elements.records.props.data as { value: number; role: string }[];
    expect(rows.map((row) => row.role)).toEqual(["Numerador", "Denominador"]);
    expect(spec.elements.ratio.props.value).toBe(`${(rows[0].value / rows[1].value * 100).toFixed(2)}%`);
    expect(requestFidelityIssue(question, spec)).toBeNull();
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(question, buildBusinessSpec({ source: "payrollRuns", period: "thisMonth", measures: [{ field: "employerCost", label: "Costo de nómina" }], comparePreviousMonth: true, view: "summary", limit: 2, title: "Crecimiento de nómina" }))).toContain("compara");
    expect(validateMultiBusinessPlan({ ...ratioPlan, derived: { kind: "ratioPercent", numerator: 1, denominator: 0 } }, question)).toContain("numerador");
    expect(validateMultiBusinessPlan({ ...ratioPlan, derived: undefined }, question)).toContain("proporción");
    expect(buildMultiBusinessSpec(ratioPlan, `Muéstrame un gráfico de barras: ${question}`).elements.chart.type).toBe("BarChartCard");

    const deterministic = deterministicBusinessRatioPlan(`Este mes, ${question}. Muéstrame el cálculo.`)!;
    expect(deterministic.metrics.map(({ source, field }) => [source, field])).toEqual([[
      "payrollRuns", "employerCost",
    ], ["salesLines", "subtotal"]]);
    expect(deterministic.month).toBe(demoToday.slice(0, 7));
    expect(validateMultiBusinessPlan(deterministic, `Este mes, ${question}. Muéstrame el cálculo.`)).toBeNull();
    expect(requestFidelityIssue(`Este mes, ${question}. Muéstrame el cálculo.`, buildMultiBusinessSpec(deterministic, `Este mes, ${question}. Muéstrame el cálculo.`))).toBeNull();
  });

  it("preserves numerator and denominator when phrased in the opposite order", () => {
    const question = "Ventas como porcentaje del costo de nómina este mes";
    expect(requestedBusinessRatio(question)).toEqual({ numerator: "sales", denominator: "payroll" });
    const ratioPlan: MultiBusinessPlan = { month: demoToday.slice(0, 7), title: "Ventas como proporción de nómina", metrics: [
      { source: "payrollRuns", field: "employerCost", label: "Costo de nómina", filters: [] },
      { source: "salesOrders", field: "amount", label: "Ventas", filters: [] },
    ], derived: { kind: "ratioPercent", numerator: 1, denominator: 0 } };
    expect(validateMultiBusinessPlan(ratioPlan, question)).toBeNull();
    expect(requestFidelityIssue(question, buildMultiBusinessSpec(ratioPlan, question))).toBeNull();
  });
});

describe("shared-entity comparisons", () => {
  const question = "Tabla por proveedor que compare el monto de órdenes de compra con el saldo de facturas pendientes";
  const plan: MultiBusinessPlan = {
    month: demoToday.slice(0, 7),
    view: "table",
    title: "Órdenes y saldos pendientes por proveedor",
    metrics: [
      { source: "purchaseOrders", field: "amount", label: "Órdenes de compra", filters: [], groupBy: "supplier" },
      { source: "vendorBills", field: "amount", label: "Saldo de facturas pendientes", filters: [{ field: "status", value: "Pendiente" }], groupBy: "supplier", period: "snapshot" },
    ],
  };

  it("keeps both requested modules and joins them on supplier identity", () => {
    expect(requestedSharedDimension(question)).toBe("supplier");
    expect(isMultiBusinessQuestion(question)).toBe(true);
    expect(validateMultiBusinessPlan(plan, question)).toBeNull();

    const spec = buildMultiBusinessSpec(plan, question);
    const table = spec.elements.records;
    const rows = table.props.data as Record<string, unknown>[];
    const columns = table.props.columns as { key: string; label: string }[];
    const suppliers = rows.filter((row) => row.supplier !== "Total visible");
    expect(spec.elements.root.children).toEqual(["metric0", "metric1", "records"]);
    expect(spec.elements.chart).toBeUndefined();
    expect(columns.map((column) => column.key)).toEqual(["supplier", "metric0", "metric1"]);
    expect(columns.map((column) => column.label)).toEqual(["Proveedor", "Monto de órdenes de compra", "Saldo de facturas pendientes"]);
    expect(suppliers.length).toBeGreaterThan(1);
    expect(suppliers.every((row) => typeof row.supplier === "string" && row.supplier.length > 0)).toBe(true);

    const purchaseTotal = demoErpProvider.list("purchaseOrders").filter((row) => String(row.date).startsWith(plan.month)).reduce((sum, row) => sum + Number(row.amount), 0);
    const payableTotal = demoErpProvider.list("vendorBills").filter((row) => row.status === "Pendiente").reduce((sum, row) => sum + Number(row.amount), 0);
    expect(rows.every((row) => row.supplier !== "Total visible")).toBe(true);
    expect(spec.elements.metric0.props.value).toBe(new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(purchaseTotal));
    expect(spec.elements.metric1.props.value).toBe(new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(payableTotal));
    expect(suppliers.some((row) => row.metric0 === null || row.metric1 === null)).toBe(true);
    expect(String(table.props.description)).toContain("no son una conciliación uno-a-uno");
    expect(String(spec.elements.root.props.subtitle)).toContain("saldo abierto vigente al");
    expect(requestFidelityIssue(question, spec)).toBeNull();
  });

  it("rejects a plan that drops the common supplier join or the payable snapshot", () => {
    expect(validateMultiBusinessPlan({ ...plan, metrics: plan.metrics.map((metric, index) => index ? metric : { ...metric, groupBy: undefined }) }, question)).toContain("Todas las medidas");
    expect(validateMultiBusinessPlan({ ...plan, metrics: plan.metrics.map((metric) => ({ ...metric, period: undefined })) }, question)).toContain("snapshot vigente");
    expect(validateMultiBusinessPlan({ ...plan, metrics: plan.metrics.map((metric) => ({ ...metric, groupBy: "customer" })) }, question)).toContain("dimensión compartida");
  });
});
