import { describe, expect, it, vi } from "vitest";
import { applyBusinessContextPeriod, buildBusinessSpec, businessFidelityIssue, businessMeasureKey, businessSourceAvailabilityIssue, executeBusinessPlan, planBusinessQuestion, requestedDateRange, requestedFullMonth, requestedTimeRange, validateBusinessPlan, type BusinessPlan } from "@/lib/erp/business-question";
import { demoErpProvider, demoToday } from "@/lib/erp/demo";
import { buildErpSpec } from "@/lib/erp/intent";
import { requestFidelityIssue, unavailableSpec } from "@/lib/dashboard/fidelity";
import { dashboardCatalog, dataTablePropsSchema } from "@/lib/dashboard/catalog";
import { validateCanvasDesign } from "@/lib/dashboard/design-system";
import { requestedBusinessDimensions } from "@/lib/erp/source-discovery";

describe("business questions preserve measures, scope and supporting records", () => {
  it("renders multiple sales measures for every seller-product pair in a cross-dimensional table", () => {
    const intent = "Tabla de ventas por vendedor y producto con unidades vendidas e importe facturado este mes";
    const plan = planBusinessQuestion(intent);
    expect(plan).not.toBeNull();
    if (!plan) throw new Error("Expected the deterministic planner to compose the two-dimension table.");
    expect(plan).toMatchObject({ source: "salesLines", period: "thisMonth", groupBy: "salesperson", seriesBy: "product", view: "table" });
    expect(plan.measures).toEqual([
      { field: "quantity", label: "Unidades vendidas", aggregation: "sum" },
      { field: "subtotal", label: "Importe facturado", aggregation: "sum" },
    ]);
    expect(validateBusinessPlan(plan)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec(plan))).toBeNull();

    const table = buildBusinessSpec(plan).elements.records;
    expect(table.props.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "salesperson", label: "Vendedor" }),
      expect.objectContaining({ key: "product", label: "Producto" }),
      expect.objectContaining({ key: "quantity", label: "Unidades vendidas" }),
      expect.objectContaining({ key: "subtotal", label: "Importe facturado" }),
    ]));
    const rows = table.props.data as { salesperson: string; product: string; quantity: number; subtotal: number }[];
    const expected = executeBusinessPlan(plan).grouped;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows).toHaveLength(expected.length);
    expect(rows.every((row) => row.salesperson && row.product && Number.isFinite(row.quantity) && Number.isFinite(row.subtotal))).toBe(true);
    expect(rows.reduce((sum, row) => sum + row.subtotal, 0)).toBe(expected.reduce((sum, row) => sum + Number(row.subtotal), 0));
    expect(table.props.totals).toEqual({
      quantity: expected.reduce((sum, row) => sum + Number(row.quantity), 0),
      subtotal: expected.reduce((sum, row) => sum + Number(row.subtotal), 0),
    });
    expect(dataTablePropsSchema.safeParse(table.props).success).toBe(true);
  });

  it("groups current-month journal entries by account with separate debit and credit totals", () => {
    const intent = "Muéstrame los asientos contables de este mes por cuenta, con débito y crédito, en una tabla";
    const plan = planBusinessQuestion(intent);
    expect(plan).toMatchObject({ source: "journalEntries", period: "thisMonth", groupBy: "account", view: "table", title: "Débitos y créditos por cuenta" });
    expect(plan?.measures).toEqual([{ field: "debit", label: "Débito" }, { field: "credit", label: "Crédito" }]);
    expect(validateBusinessPlan(plan!)).toBeNull();

    const spec = buildBusinessSpec(plan!);
    const table = spec.elements.records;
    const rows = table.props.data as Record<string, string | number>[];
    const monthlyEntries = demoErpProvider.list("journalEntries").filter((entry) => String(entry.date).startsWith(demoToday.slice(0, 7)));
    expect(rows).toHaveLength(new Set(monthlyEntries.map((entry) => entry.account)).size);
    expect(table.props.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "account", label: "Cuenta" }),
      expect.objectContaining({ key: "debit", label: "Débito" }),
      expect.objectContaining({ key: "credit", label: "Crédito" }),
    ]));
    expect(rows.reduce((sum, row) => sum + Number(row.debit), 0)).toBe(monthlyEntries.reduce((sum, entry) => sum + Number(entry.debit), 0));
    expect(rows.reduce((sum, row) => sum + Number(row.credit), 0)).toBe(monthlyEntries.reduce((sum, entry) => sum + Number(entry.credit), 0));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...plan!, period: "all", groupBy: undefined }))).toContain("agrupar los movimientos por cuenta");
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...plan!, period: "all" }))).toContain("período mensual");
    expect(validateCanvasDesign(spec)).toBeNull();
  });

  it("answers trial-balance wording with net account movements and an explicit opening-balance caveat", () => {
    const intent = "Balance de comprobación por cuenta de este mes, con saldo deudor y saldo acreedor";
    const plan = planBusinessQuestion(intent);
    expect(plan).toMatchObject({ source: "journalEntries", period: "thisMonth", groupBy: "account", view: "table", accountingBalance: "periodMovements" });
    expect(plan?.measures.map((measure) => measure.field)).toEqual(["debit", "credit"]);
    expect(validateBusinessPlan(plan!)).toBeNull();

    const spec = buildBusinessSpec(plan!);
    const table = spec.elements.records;
    const rows = table.props.data as { account: string; debit: number; credit: number; debitBalance: number; creditBalance: number }[];
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.debitBalance === Math.max(row.debit - row.credit, 0) && row.creditBalance === Math.max(row.credit - row.debit, 0))).toBe(true);
    expect(table.props.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "debitBalance", label: "Saldo deudor" }),
      expect.objectContaining({ key: "creditBalance", label: "Saldo acreedor" }),
    ]));
    expect(String(table.props.description)).toContain("No incluye saldos iniciales ni asientos de cierre");
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...plan!, accountingBalance: undefined }))).toContain("agrupar los movimientos por cuenta");
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
  });

  it("maps the selected full calendar month to monthly payroll sources without inventing daily precision", () => {
    const payroll: BusinessPlan = { source: "payrollCostAllocations", period: "all", measures: [{ field: "amount", label: "Costo" }], groupBy: "department", view: "pie", limit: 20, title: "Costo por departamento" };
    const intent = "Gráfico de tarta del costo de nómina por departamento";
    expect(applyBusinessContextPeriod(payroll, intent, { from: "2026-09-01", to: "2026-09-30" })).toMatchObject({ period: "all", month: "2026-09" });
    expect(applyBusinessContextPeriod(payroll, intent, { from: "2026-09-05", to: "2026-09-20" })).toEqual(payroll);
    expect(applyBusinessContextPeriod(payroll, `${intent} de agosto de 2026`, { from: "2026-09-01", to: "2026-09-30" })).toEqual(payroll);
  });

  it("does not apply a date range to snapshot inventory or undated employee records", () => {
    const stock: BusinessPlan = { source: "stock", period: "all", measures: [{ field: "count", label: "Productos" }], view: "table", limit: 20, title: "Inventario" };
    const payroll: BusinessPlan = { source: "payroll", period: "all", measures: [{ field: "gross", label: "Nómina" }], view: "table", limit: 20, title: "Empleados" };
    const context = { from: "2026-09-01", to: "2026-09-30" };
    expect(applyBusinessContextPeriod(stock, "Productos en inventario", context)).toEqual(stock);
    expect(applyBusinessContextPeriod(payroll, "Empleados de nómina", context)).toEqual(payroll);
  });

  it("keeps responsive primary keys valid for raw rows, aliases and distinct counts", () => {
    for (const aggregation of ["sum", "distinctCount"] as const) {
      const spec = buildBusinessSpec({ source: "customerInvoices", period: "all", measures: [{ field: "amount", label: "Facturación", as: "requestedValue", aggregation }], view: "table", limit: 10, title: "Registros solicitados" });
      expect(spec.elements.records.props.primaryValueKey).toBe("amount");
      expect(dashboardCatalog.validate(spec).success).toBe(true);
      expect(validateCanvasDesign(spec)).toBeNull();
    }
  });
  it("builds one explicit payroll component column per requested department measure", () => {
    const intent = "Tabla con salario base, comisiones y horas extra por departamento para septiembre de 2026";
    const plan = planBusinessQuestion(intent);
    expect(plan).toMatchObject({ source: "payrollCostAllocations", period: "all", month: "2026-09", groupBy: "department", view: "table", limit: 30 });
    expect(plan?.measures.map((measure) => ({ label: measure.label, category: measure.filters?.[0]?.value }))).toEqual([
      { label: "Salario base", category: "Salario base" },
      { label: "Comisiones", category: "Comisiones" },
      { label: "Horas extra", category: "Horas extra" },
    ]);
    expect(validateBusinessPlan(plan!)).toBeNull();
    const spec = buildBusinessSpec(plan!);
    const table = spec.elements.records;
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(table.props.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "Departamento" }),
      expect.objectContaining({ label: "Salario base" }),
      expect.objectContaining({ label: "Comisiones" }),
      expect.objectContaining({ label: "Horas extra" }),
    ]));
    expect(table.props.data).toHaveLength(4);
    expect(table.props.description).toContain("Asignación demo proporcional al salario bruto; no es un costo real por centro contable");
  });
  it("keeps all five payroll components when tax contributions are included", () => {
    const intent = "Tabla de salario base, comisiones, horas extra e impuestos patronales por departamento para septiembre de 2026";
    const plan = planBusinessQuestion(intent);
    expect(plan?.measures.map((measure) => measure.label)).toEqual(["Salario base", "Comisiones", "Horas extra", "TSS patronal", "INFOTEP patronal"]);
    expect(validateBusinessPlan(plan!)).toBeNull();
    const table = buildBusinessSpec(plan!).elements.records;
    expect(table.props.columns).toHaveLength(7);
    const rows = table.props.data as Record<string, number | string>[];
    expect(rows).toHaveLength(4);
    for (const category of plan!.measures.map((measure) => measure.label)) {
      const key = `payroll_${category.toLowerCase().replaceAll(" ", "_")}`;
      const allocated = rows.reduce((sum, row) => sum + Number(row[key]), 0);
      const sourceTotal = demoErpProvider.list("payrollCostLines").filter((row) => row.period === "2026-09" && row.category === category).reduce((sum, row) => sum + Number(row.amount), 0);
      expect(allocated).toBe(sourceTotal);
    }
    const employerCost = Number(demoErpProvider.list("payrollRuns").find((row) => row.period === "2026-09")?.employerCost);
    expect(rows.reduce((sum, row) => sum + plan!.measures.reduce((measureSum, measure) => measureSum + Number(row[businessMeasureKey(measure)]), 0), 0)).toBe(employerCost);
  });
  it("shows monthly employer tax payments as separate, auditable lines", () => {
    const intent = "Gráfico de líneas de pagos de TSS e INFOTEP patronales mes a mes durante los últimos 12 meses";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "payrollTaxPayments", period: "all", groupBy: "date", timeGrain: "month", seriesBy: "type", view: "line" });
    expect(validateBusinessPlan(plan)).toBeNull();
    const spec = buildBusinessSpec(plan);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    const chart = spec.elements.chart;
    expect(chart.props.title).toBe("Pago patronal por mes y tipo de impuesto");
    expect(chart.props.data).toHaveLength(12);
    expect(chart.props.series).toEqual([
      expect.objectContaining({ label: "INFOTEP patronal" }),
      expect.objectContaining({ label: "TSS patronal" }),
    ]);
    expect(spec.elements.records.props.data).toHaveLength(24);
  });
  it("builds a purchase-order matrix from explicit row and column axes without the model", () => {
    const intent = "Tabla dinámica de órdenes de compra de este mes, proveedores como filas y estado de la orden como columnas, usando el importe";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "purchaseOrders", period: "thisMonth", groupBy: "supplier", seriesBy: "status", view: "matrix" });
    expect(validateBusinessPlan(plan)).toBeNull();
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.matrix.type).toBe("MatrixCard");
    expect((spec.elements.matrix.props as { rowLabel: string }).rowLabel).toBe("proveedor");
    expect((spec.elements.matrix.props as { columnLabel: string }).columnLabel).toBe("estado");
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });
  it("derives monthly customer invoice series from dates without inventing missing months", () => {
    const plan: BusinessPlan = { source: "customerInvoices", period: "all", groupBy: "date", timeGrain: "month", seriesBy: "customer", measures: [{ field: "amount", label: "Facturado" }], view: "line", limit: 30, title: "Facturación mensual por cliente" };
    const spec = buildBusinessSpec(plan);
    const rows = spec.elements.chart.props.data as { name: string }[];
    const months = [...new Set(demoErpProvider.list("customerInvoices").map((row) => String(row.date).slice(0, 7)))].sort();
    expect(rows.map((row) => row.name)).toEqual(months);
    expect(spec.elements.chart.props.description).toContain("solo un intervalo");
    expect(executeBusinessPlan(plan).grouped.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(executeBusinessPlan(plan).totals.amount);
    expect(requestFidelityIssue("Gráfico de líneas de la facturación mensual por cliente", spec)).toBeNull();
    expect(requestFidelityIssue("Gráfico de líneas de la facturación mensual por cliente", buildBusinessSpec({ ...plan, timeGrain: undefined }))).toContain("granularidad");
    expect(dashboardCatalog.validate(spec).success).toBe(true);
  });

  it("uses Monday calendar weeks across month/year boundaries and does not split repeated suppliers", () => {
    const provider = { list: () => [
      { date: "2026-12-31", supplier: "Proveedor A", amount: 100 },
      { date: "2027-01-01", supplier: "Proveedor A", amount: 200 },
      { date: "2027-01-04", supplier: "Proveedor A", amount: 300 },
    ] };
    const plan: BusinessPlan = { source: "purchaseOrders", period: "all", groupBy: "date", timeGrain: "week", seriesBy: "supplier", measures: [{ field: "amount", label: "Compras" }], view: "line", limit: 30, title: "Compras semanales" };
    const result = executeBusinessPlan(plan, provider);
    expect(result.grouped).toEqual([{ date: "2026-12-28", supplier: "Proveedor A", amount: 300 }, { date: "2027-01-04", supplier: "Proveedor A", amount: 300 }]);
    expect(result.rows.map((row) => row.date)).toEqual(["2026-12-31", "2027-01-01", "2027-01-04"]);
  });

  it("rolls monthly payroll into quarter/year buckets but refuses fictitious daily precision", () => {
    const plan: BusinessPlan = { source: "payrollCostAllocations", period: "all", groupBy: "period", timeGrain: "quarter", seriesBy: "department", measures: [{ field: "amount", label: "Costo de nómina" }], view: "line", limit: 30, title: "Nómina trimestral por departamento" };
    const result = executeBusinessPlan(plan);
    expect([...new Set(result.grouped.map((row) => row.period))]).toEqual(["2025-T4", "2026-T1", "2026-T2", "2026-T3"]);
    expect(result.grouped.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(result.totals.amount);
    expect(requestFidelityIssue("Gráfico de líneas de nómina por trimestre y departamento", buildBusinessSpec(plan))).toBeNull();
    const yearly = executeBusinessPlan({ ...plan, timeGrain: "year" });
    expect([...new Set(yearly.grouped.map((row) => row.period))]).toEqual(["2025", "2026"]);
    expect(validateBusinessPlan({ ...plan, timeGrain: "day" })).toContain("precisión");
    expect(validateBusinessPlan({ ...plan, timeGrain: "week" })).toContain("precisión");
    expect(validateBusinessPlan({ ...plan, groupBy: "department" })).toContain("fecha real");
  });

  const departmentCategoryPlan: BusinessPlan = { source: "payrollCostAllocations", period: "thisMonth", measures: [{ field: "amount", label: "Costo de nómina" }], groupBy: "department", seriesBy: "category", view: "bar", limit: 30, title: "Nómina por departamento y categoría" };

  it("pivots two requested dimensions into identified category series with reconciled evidence", () => {
    const intent = "Gráfico de barras del costo de nómina por departamento y categoría este mes";
    expect(planBusinessQuestion(intent)).toBeNull();
    const result = executeBusinessPlan(departmentCategoryPlan);
    expect(result.grouped).toHaveLength(20);
    expect(result.grouped.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(result.totals.amount);
    const spec = buildBusinessSpec(departmentCategoryPlan);
    expect(spec.elements.chart.type).toBe("BarChartCard");
    const series = spec.elements.chart.props.series as { key: string; label: string }[];
    expect(series).toHaveLength(5);
    const chart = spec.elements.chart.props.data as Record<string, string | number>[];
    expect(chart).toHaveLength(4);
    for (const row of chart) for (const item of series) {
      expect(row[item.key]).toBe(result.grouped.find((group) => group.department === row.name && group.category === item.label)!.amount);
    }
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...departmentCategoryPlan, seriesBy: undefined }))).toContain("dimensión");
  });

  it("builds independent pies with percentages within each department, not a flattened generic total", () => {
    const spec = buildBusinessSpec({ ...departmentCategoryPlan, view: "pie" });
    const pies = Object.values(spec.elements).filter((element) => element.type === "PieChartCard");
    expect(pies).toHaveLength(4);
    expect(pies.every((pie) => (pie.props.data as unknown[]).length === 5 && pie.props.span === "half")).toBe(true);
    const rows = spec.elements.records.props.data as { department: string; share: number; amount: number }[];
    for (const department of new Set(rows.map((row) => row.department))) {
      expect(rows.filter((row) => row.department === department).reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    }
    expect(spec.elements.records.props.total).toBe(775420);
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
  });

  it("creates chronological departmental lines from the same two-dimensional executor", () => {
    const plan: BusinessPlan = { ...departmentCategoryPlan, period: "all", groupBy: "period", seriesBy: "department", view: "line" };
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("LineChartCard");
    expect(spec.elements.chart.props.series).toHaveLength(4);
    const rows = spec.elements.chart.props.data as { name: string }[];
    expect(rows).toHaveLength(12);
    expect(rows.map((row) => row.name)).toEqual(rows.map((row) => row.name).sort());
    expect(requestFidelityIssue("Evolución mensual del costo de nómina por departamento", spec)).toBeNull();
  });

  it("reuses two-dimensional composition across POS without combining cashier identities", () => {
    const plan: BusinessPlan = { source: "posTickets", period: "thisMonth", measures: [{ field: "amount", label: "Cobrado" }], groupBy: "cashier", seriesBy: "paymentMethod", view: "table", limit: 30, title: "Cobros por cajera y método de pago" };
    const spec = buildBusinessSpec(plan);
    const rows = spec.elements.records.props.data as { id: string; amount: number }[];
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(executeBusinessPlan(plan).totals.amount);
    expect(requestFidelityIssue("Tabla de cobros por cajera y método de pago este mes", spec)).toBeNull();
    expect(validateBusinessPlan({ ...plan, seriesBy: "cashier" })).toContain("distinta");
    expect(validateBusinessPlan({ ...plan, seriesBy: "unknown" })).toContain("modelo");
    expect(validateBusinessPlan({ ...plan, groupBy: undefined })).toContain("segunda dimensión");
  });

  it("keeps one pie per register and payment-method slices within each register", () => {
    const intent = "Gráfico de tarta por caja registradora con el porcentaje de cada método de pago en las ventas POS de este mes";
    const plan: BusinessPlan = { source: "posTickets", period: "thisMonth", measures: [{ field: "amount", label: "Ventas POS cobradas" }], groupBy: "register", seriesBy: "paymentMethod", view: "pie", limit: 30, title: "Ventas POS por caja y método de pago" };
    const spec = buildBusinessSpec(plan);
    const pies = Object.values(spec.elements).filter((element) => element.type === "PieChartCard");
    expect(pies.length).toBeGreaterThan(1);
    const rows = spec.elements.records.props.data as { register: string; paymentMethod: string; amount: number; share: number }[];
    const sourceRows = demoErpProvider.list("posTickets");
    for (const register of new Set(rows.map((row) => row.register))) {
      const registerRows = rows.filter((row) => row.register === register);
      expect(registerRows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
      expect(new Set(registerRows.map((row) => row.paymentMethod)).size).toBeGreaterThan(1);
      expect(new Set(sourceRows.filter((row) => row.register === register).map((row) => row.cashier)).size).toBeGreaterThan(1);
      const pie = pies.find((element) => String(element.props.title).startsWith(`${register} ·`))!;
      expect((pie.props.data as { name: string }[]).map((slice) => slice.name).sort()).toEqual(rows.filter((row) => row.register === register).map((row) => row.paymentMethod).sort());
    }
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ ...plan, seriesBy: undefined }))).toContain("dimensión");
  });

  it.each([
    "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc",
    "Gráfico de torta del costo de nómina: salarios, comisiones, horas extra e impuestos",
    "Distribución de gastos de nómina por categoría",
    "¿Qué porcentaje del gasto total corresponde a salarios, comisiones, horas extra e impuestos patronales?",
    "Reparte en porciones el costo de personal del mes por rubro: salario base, comisión, extra y cargas sociales",
  ])("preserves payroll components and checks the full source scope for %s", (intent) => {
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "payrollCostLines", groupBy: "category", view: "pie", period: "thisMonth" });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("PieChartCard");
    const slices = spec.elements.chart.props.data as { name: string; value: number }[];
    expect(slices.map((slice) => slice.name).sort()).toEqual(["Comisiones", "Horas extra", "INFOTEP patronal", "Salario base", "TSS patronal"]);
    const run = demoErpProvider.list("payrollRuns").find((row) => row.period === demoToday.slice(0, 7))!;
    expect(slices.reduce((sum, slice) => sum + slice.value, 0)).toBe(run.employerCost);
    const rows = spec.elements.records.props.data as { category: string; amount: number; share: number }[];
    expect(rows).toHaveLength(5);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    const mixedSources = intent.includes("gastos e nominas");
    if (mixedSources) expect(requestFidelityIssue(intent, spec)).toContain("módulos solicitados");
    else expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildBusinessSpec({ source: "expenseEntries", period: "thisMonth", groupBy: "category", measures: [{ field: "amount", label: "Gastos registrados" }], view: "pie", limit: 20, title: "Gastos por categoría" }))).toContain(mixedSources ? "módulos solicitados" : "consulta de negocio");
  });

  it.each(["Gráfico de anillo de los componentes del costo de nómina este mes", "Gráfico de rosquilla por rubro de nómina actual"]) (
    "renders an actual donut for payroll ring-chart wording: %s",
    (intent) => {
      const plan = planBusinessQuestion(intent)!;
      expect(plan).toMatchObject({ source: "payrollCostLines", groupBy: "category", view: "pie", chartStyle: "donut" });
      const spec = buildBusinessSpec(plan);
      expect(spec.elements.chart.type).toBe("PieChartCard");
      expect(spec.elements.chart.props.chartStyle).toBe("donut");
      expect(requestFidelityIssue(intent, spec)).toBeNull();
      expect(validateBusinessPlan({ ...plan, view: "bar" })).toContain("anillo");
    },
  );

  it("reconciles each monthly payroll component ledger with gross pay and employer contributions", () => {
    for (const run of demoErpProvider.list("payrollRuns")) {
      const lines = demoErpProvider.list("payrollCostLines").filter((row) => row.period === run.period);
      expect(lines).toHaveLength(5);
      expect(lines.filter((row) => row.basis === "Remuneración bruta").reduce((sum, row) => sum + Number(row.amount), 0)).toBe(run.gross);
      expect(lines.filter((row) => row.basis === "Aporte empresa").reduce((sum, row) => sum + Number(row.amount), 0)).toBe(run.employerTaxes);
      expect(lines.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(run.employerCost);
    }
  });

  it("allocates each payroll category to departments without losing or double-counting a cent", () => {
    for (const line of demoErpProvider.list("payrollCostLines")) {
      const allocations = demoErpProvider.list("payrollCostAllocations").filter((row) => row.period === line.period && row.category === line.category);
      expect(allocations).toHaveLength(4);
      expect(allocations.reduce((sum, row) => sum + Number(row.amount), 0)).toBe(line.amount);
    }
    const intent = "Gráfico de tarta del costo de nómina por departamento este mes";
    expect(planBusinessQuestion(intent)).toMatchObject({ source: "payrollCostAllocations", period: "thisMonth", groupBy: "department", view: "pie" });
    const plan = { source: "payrollCostAllocations" as const, period: "thisMonth" as const, groupBy: "department", measures: [{ field: "amount", label: "Costo de nómina" }], view: "pie" as const, limit: 30, title: "Costo mensual de nómina por departamento" };
    const spec = buildBusinessSpec(plan);
    const monthlyRun = demoErpProvider.list("payrollRuns").find((row) => row.period === demoToday.slice(0, 7))!;
    const slices = spec.elements.chart.props.data as { name: string; value: number }[];
    expect(slices).toHaveLength(4);
    expect(slices.reduce((sum, row) => sum + row.value, 0)).toBe(monthlyRun.employerCost);
    expect(String(spec.elements.chart.props.description)).toContain("proporcional al salario bruto");
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildErpSpec("nomina")!)).toContain("departamentos");
  });

  it("keeps an explicitly named payroll month on its monthly ledger", () => {
    const intent = "Tarta del costo de nómina por departamento en agosto de 2026";
    expect(requestedFullMonth(intent)).toBe("2026-08");
    const plan = { source: "payrollCostAllocations" as const, period: "all" as const, month: "2026-08", groupBy: "department", measures: [{ field: "amount", label: "Costo de nómina" }], view: "pie" as const, limit: 30, title: "Costo de nómina por departamento en agosto" };
    const spec = buildBusinessSpec(plan);
    expect((spec.elements.chart.props.data as { value: number }[]).reduce((sum, row) => sum + row.value, 0)).toBe(demoErpProvider.list("payrollRuns").find((row) => row.period === "2026-08")?.employerCost);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("keeps a generic expense-category request outside payroll", () => {
    expect(planBusinessQuestion("gráfico de tarta de gastos por categoría")?.source).toBe("expenseEntries");
  });

  it("answers a specific payroll component and its monthly trajectory from the same ledger", () => {
    const commissionIntent = "¿Cuánto pagamos en comisiones de nómina este mes?";
    const commission = planBusinessQuestion(commissionIntent)!;
    expect(commission).toMatchObject({ source: "payrollCostLines", period: "thisMonth", filters: [{ field: "category", value: "Comisiones" }], view: "summary" });
    expect(executeBusinessPlan(commission).totals.amount).toBe(demoErpProvider.list("payrollCostLines").find((row) => row.period === demoToday.slice(0, 7) && row.category === "Comisiones")?.amount);
    expect(requestFidelityIssue(commissionIntent, buildBusinessSpec(commission))).toBeNull();

    const trendIntent = "Tendencia de horas extra de nómina por meses";
    const trend = planBusinessQuestion(trendIntent)!;
    expect(trend).toMatchObject({ source: "payrollCostLines", period: "all", groupBy: "period", filters: [{ field: "category", value: "Horas extra" }], view: "line" });
    expect((buildBusinessSpec(trend).elements.chart.props.data as unknown[])).toHaveLength(12);
    expect(requestFidelityIssue(trendIntent, buildBusinessSpec(trend))).toBeNull();
  });
  it("identifies cashiers and ranks their POS collections instead of showing invoices", () => {
    const intent = "Cajera que mas factura respecto a las demas";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "posTickets", groupBy: "cashier", view: "bar" });
    const spec = buildBusinessSpec(plan);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    const detail = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
    const records = detail.props.data as Record<string, unknown>[];
    expect(new Set(records.map((row) => row.cashier))).toEqual(new Set(["Ana Martínez", "Laura Gómez", "Sofía Castillo"]));
    expect(records.map((row) => Number(row.amount))).toEqual([...records.map((row) => Number(row.amount))].sort((a, b) => b - a));
    expect(records.every((row) => typeof row.share === "number" && Number(row.amount) > 0)).toBe(true);
    expect(requestFidelityIssue(intent, buildErpSpec("facturas de clientes")!)).toContain("cajeras");
  });

  it("preserves an explicit day when ranking cashier sales", () => {
    const intent = "Muéstrame las cajeras que más vendieron hoy con su nombre y monto total";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "posTickets", period: "today", groupBy: "cashier" });
    const spec = buildBusinessSpec(plan);
    const detail = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
    const records = detail.props.data as Record<string, unknown>[];
    const expected = new Map<string, number>();
    for (const ticket of demoErpProvider.list("posTickets")) {
      if (ticket.date !== demoToday) continue;
      const cashier = String(ticket.cashier);
      expected.set(cashier, (expected.get(cashier) ?? 0) + Number(ticket.amount));
    }
    expect(records).toHaveLength(expected.size);
    expect(records.map((row) => [row.cashier, row.amount])).toEqual([...expected.entries()].sort((left, right) => right[1] - left[1]));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("groups POS sales by the requested register instead of listing generic tickets", () => {
    const intent = "Tabla de ventas de punto de venta por caja registradora este mes";
    expect(requestedBusinessDimensions(intent)).toEqual(["register"]);
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "posTickets", period: "thisMonth", groupBy: "register", view: "table" });
    const spec = buildBusinessSpec(plan);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    const detail = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
    const rows = detail.props.data as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.register && Number(row.amount) > 0)).toBe(true);
    expect((detail.props.columns as { key: string; label: string }[]).some((column) => column.key === "register" && /caja/i.test(column.label))).toBe(true);
  });

  it("keeps simulated POS sales on today just after Dominican midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${demoToday}T04:02:00.000Z`));
    try {
      const intent = "Muéstrame las cajeras que más vendieron hoy con su nombre y monto total";
      const plan = planBusinessQuestion(intent)!;
      const spec = buildBusinessSpec(plan);
      const detail = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
      const rows = detail.props.data as Record<string, unknown>[];
      expect(new Set(rows.map((row) => row.cashier))).toEqual(new Set(["Ana Martínez", "Laura Gómez", "Sofía Castillo"]));
      expect(requestFidelityIssue(intent, spec)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("identifies salespeople and reconciles their orders for the requested month", () => {
    const intent = "Cuánto vendió cada vendedor este mes? Muéstrame sus nombres y montos";
    expect(requestedBusinessDimensions(intent)).toEqual(["salesperson"]);
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "salesOrders", period: "thisMonth", groupBy: "salesperson", view: "bar" });
    const spec = buildBusinessSpec(plan);
    const records = spec.elements.records.props.data as Record<string, unknown>[];
    const expected = new Map<string, number>();
    for (const order of demoErpProvider.list("salesOrders")) {
      if (!String(order.date).startsWith(demoToday.slice(0, 7))) continue;
      const salesperson = String(order.salesperson);
      expected.set(salesperson, (expected.get(salesperson) ?? 0) + Number(order.amount));
    }
    expect(records.map((row) => [row.salesperson, row.amount])).toEqual([...expected.entries()].sort((left, right) => right[1] - left[1]));
    expect(spec.elements.records.props.columns).toContainEqual({ key: "salesperson", label: "Vendedor" });
    expect(requestFidelityIssue(intent, spec)).toBeNull();

    const rankedIntent = "Top 2 vendedores que más vendieron este mes";
    const rankedPlan = planBusinessQuestion(rankedIntent)!;
    expect(rankedPlan).toMatchObject({ source: "salesOrders", period: "thisMonth", groupBy: "salesperson", limit: 2, orderBy: { field: "amount", direction: "desc" } });
    const rankedRows = buildBusinessSpec(rankedPlan).elements.records.props.data as Record<string, unknown>[];
    expect(rankedRows).toHaveLength(2);
    expect(Number(rankedRows[0].amount)).toBeGreaterThanOrEqual(Number(rankedRows[1].amount));
    expect(requestFidelityIssue(rankedIntent, buildBusinessSpec(rankedPlan))).toBeNull();
  });

  it("filters last-hour sales by receipt timestamp and shows identifiable evidence", () => {
    const intent = "ventas de la ultima hora";
    const range = requestedTimeRange(intent)!;
    expect(new Date(range.to).getTime() - new Date(range.from).getTime()).toBe(3_600_000);
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "posTickets", timeRange: range, view: "summary" });
    const spec = buildBusinessSpec(plan);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    const localStart = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(range.from));
    expect(String(spec.elements.root.props.subtitle)).toContain(localStart);
    expect(String(spec.elements.root.props.subtitle)).toContain("hora RD");
    expect(String(spec.elements.root.props.subtitle)).not.toContain("UTC");
    const detail = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
    const records = detail.props.data as Record<string, unknown>[];
    expect(records).toHaveLength(4);
    expect(records.every((row) => String(row.soldAt) >= range.from && String(row.soldAt) <= range.to && row.cashier && row.soldAtLocal)).toBe(true);
    expect(requestFidelityIssue(intent, buildErpSpec("facturas de clientes")!)).toContain("hora exacta");
  });

  it("keeps cashier identities and requested amounts when POS sales are scoped to the last hour", () => {
    const intent = "Muestra las ventas del punto de venta de la última hora por cajera, con sus nombres y montos";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "posTickets", period: "all", timeRange: expect.any(Object), groupBy: "cashier", view: "table" });
    const spec = buildBusinessSpec(plan);
    const records = spec.elements.records.props.data as Record<string, unknown>[];
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((row) => row.cashier && Number(row.amount) > 0)).toBe(true);
    const expected = new Map<string, number>();
    for (const ticket of demoErpProvider.list("posTickets")) {
      if (String(ticket.soldAt ?? "") < plan.timeRange!.from || String(ticket.soldAt ?? "") > plan.timeRange!.to) continue;
      const cashier = String(ticket.cashier);
      expected.set(cashier, (expected.get(cashier) ?? 0) + Number(ticket.amount));
    }
    expect(records.map((row) => [row.cashier, row.amount])).toEqual([...expected.entries()].sort((left, right) => right[1] - left[1]));
    expect(spec.elements.records.props.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "cashier", label: "Cajera" }),
      expect.objectContaining({ key: "amount", label: "Ventas POS cobradas" }),
    ]));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("builds a named same-day late-arrival table with every requested identity column", () => {
    const intent = "Tabla de empleados que llegaron tarde hoy con nombre y departamento";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "attendance", period: "today", filters: [{ field: "status", value: "Tardanza" }], groupBy: "employee", seriesBy: "department", view: "table" });
    const spec = buildBusinessSpec(plan);
    const table = Object.values(spec.elements).find((element) => element.type === "DataTable")!;
    const rows = table.props.data as { date: string; employee: string; department: string; checkIn: string; status: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.date === demoToday && row.employee && row.department && row.checkIn && row.status === "Tardanza")).toBe(true);
    expect(table.props.columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "date", label: "Fecha" }),
      expect.objectContaining({ key: "employee", label: "Empleado" }),
      expect.objectContaining({ key: "department", label: "Departamento" }),
      expect.objectContaining({ key: "status", label: "Estado" }),
    ]));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });
  it.each([
    "porcentage de crecimiento de nomina del mes anterior respecto al mes actual",
    "Porcentaje de crecimiento de nómina del mes pasado al actual",
  ])("calculates payroll growth for %s", (intent) => {
    const plan = planBusinessQuestion(intent)!;
    expect(plan.source).toBe("payrollRuns");
    const spec = buildBusinessSpec(plan);
    const runs = demoErpProvider.list("payrollRuns");
    const current = Number(runs.find((row) => row.period === demoToday.slice(0, 7))?.employerCost);
    const [year, month] = demoToday.slice(0, 7).split("-").map(Number);
    const previousPeriod = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
    const previous = Number(runs.find((row) => row.period === previousPeriod)?.employerCost);
    expect(spec.elements.growth.props.value).toBe(`${current >= previous ? "+" : ""}${(((current - previous) / previous) * 100).toFixed(2)}%`);
    expect((spec.elements.evidence.props.data as { amount: number }[]).map((row) => row.amount)).toEqual([previous, current]);
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("does not replace net-payroll growth with employer-cost growth", () => {
    const intent = "Porcentaje de crecimiento de nómina neta del mes anterior al mes actual";
    const plan = planBusinessQuestion(intent)!;
    expect(plan.measures[0].field).toBe("net");
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.evidence.props.columns).toContainEqual({ key: "amount", label: "Nómina neta", format: "dop" });
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("reconciles credit notes issued, applied and still available", () => {
    const intent = "Qué monto se le ha hecho notas de crédito este mes y cuáles han sido consumidas de ellas";
    const plan = planBusinessQuestion(intent)!;
    expect(plan.source).toBe("creditNotes");
    const spec = buildBusinessSpec(plan);
    const rows = spec.elements.records.props.data as { amount: number; appliedAmount: number; remainingAmount: number; status: string }[];
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.amount === row.appliedAmount + row.remainingAmount)).toBe(true);
    expect(rows.some((row) => row.status === "Aplicada")).toBe(true);
    expect(rows.some((row) => row.status === "Parcial")).toBe(true);
    const totals = executeBusinessPlan(plan).totals;
    expect(totals.amount).toBe(totals.appliedAmount + totals.remainingAmount);
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("ranks only invoices issued today, with identifiable customers and exact amounts", () => {
    const intent = "muéstrame los clientes que más facturaron hoy";
    const plan = planBusinessQuestion(intent)!;
    expect(plan.source).toBe("customerInvoices");
    expect(plan.period).toBe("today");
    const spec = buildBusinessSpec(plan);
    const rows = spec.elements.records.props.data as { customer: string; amount: number }[];
    expect(rows).toHaveLength(5);
    expect(rows.every((row, index) => row.customer && (index === 0 || rows[index - 1].amount >= row.amount))).toBe(true);
    const source = demoErpProvider.list("customerInvoices").filter((row) => row.date === demoToday);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(source.reduce((sum, row) => sum + Number(row.amount), 0));
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("returns an honest empty state instead of another period when no records exist", () => {
    const plan = planBusinessQuestion("muéstrame los clientes que más facturaron hoy")!;
    const spec = buildBusinessSpec(plan, demoErpProvider, "2028-01-02");
    expect(spec.elements.empty.type).toBe("FindingCard");
    expect(spec.elements.records).toBeUndefined();
  });

  it("uses the existing POS fields to compose a payment-method pie", () => {
    const intent = "Muestra ventas de punto de venta por método de pago en gráfico de tarta";
    const plan = planBusinessQuestion(intent)!;
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("PieChartCard");
    const slices = spec.elements.chart.props.data as { name: string; value: number }[];
    expect(slices.map((slice) => slice.name).sort()).toEqual(["Efectivo", "Tarjeta", "Transferencia"]);
    expect(slices.reduce((sum, slice) => sum + slice.value, 0)).toBe(demoErpProvider.list("posTickets").reduce((sum, row) => sum + Number(row.amount), 0));
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("honors the requested number of recent POS tickets", () => {
    const intent = "Muéstrame los 5 tickets POS más recientes";
    const spec = buildBusinessSpec(planBusinessQuestion(intent)!);
    const rows = spec.elements.records.props.data as { id: string; date: string }[];
    expect(rows).toHaveLength(5);
    expect(rows.every((row, index) => index === 0 || rows[index - 1].date >= row.date)).toBe(true);
    const selectedTotal = (spec.elements.records.props.data as { amount: number }[]).reduce((sum, row) => sum + row.amount, 0);
    expect(spec.elements.metric0.props.value).toBe(new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(selectedTotal));
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("does not confuse a seven-day average ticket with seven recent ticket rows", () => {
    const intent = "Cuál fue el ticket promedio del punto de venta durante los últimos 7 días";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "posTickets", period: "all", view: "summary", measures: [{ field: "amount", aggregation: "average" }] });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.metric0.props.label).toBe("Ticket promedio");
    expect((spec.elements.records.props.data as { date: string }[]).every((row) => row.date >= plan.dateRange!.from && row.date <= plan.dateRange!.to)).toBe(true);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildErpSpec("punto de venta")!)).toContain("rango de fechas");
  });

  it("ranks invoices issued this month, not recurring SaaS revenue", () => {
    const intent = "Muéstrame los 10 clientes que más han facturado este mes";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "customerInvoices", period: "thisMonth", groupBy: "customer", limit: 10 });
    const spec = buildBusinessSpec(plan);
    const rows = spec.elements.records.props.data as { customer: string; amount: number }[];
    expect(rows).toHaveLength(10);
    expect(rows.every((row, index) => Boolean(row.customer) && (index === 0 || rows[index - 1].amount >= row.amount))).toBe(true);
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("excludes paid invoices from receivables and future due invoices from overdue", () => {
    const openIntent = "Muéstrame las cuentas por cobrar";
    const openPlan = planBusinessQuestion(openIntent)!;
    const openRows = executeBusinessPlan(openPlan).rows;
    expect(openRows.length).toBeGreaterThan(0);
    expect(openRows.every((row) => row.status === "Por cobrar")).toBe(true);
    expect(businessFidelityIssue(openIntent, buildBusinessSpec(openPlan))).toBeNull();

    const overdueIntent = "Muéstrame las facturas de clientes vencidas";
    const overduePlan = planBusinessQuestion(overdueIntent)!;
    const overdueRows = executeBusinessPlan(overduePlan).rows;
    expect(overdueRows.every((row) => row.status === "Por cobrar" && String(row.due) < demoToday)).toBe(true);
    expect(buildBusinessSpec(overduePlan).elements.records === undefined || overdueRows.length > 0).toBe(true);
    expect(businessFidelityIssue(overdueIntent, buildBusinessSpec(overduePlan))).toBeNull();
  });

  it("shows real overdue supplier and customer invoices with due-date evidence", () => {
    const supplierIntent = "Cuánto debemos a proveedores por facturas vencidas? Muéstrame proveedor, vencimiento y monto";
    const supplierPlan = planBusinessQuestion(supplierIntent)!;
    expect(supplierPlan.source).toBe("vendorBills");
    const supplierRows = executeBusinessPlan(supplierPlan).rows;
    expect(supplierRows.length).toBeGreaterThan(0);
    expect(supplierRows.every((row) => row.status === "Pendiente" && String(row.due) < demoToday && row.supplier && row.id && Number(row.amount) > 0)).toBe(true);
    expect(demoErpProvider.list("vendorBills").some((row) => row.status === "Pendiente" && String(row.due) >= demoToday)).toBe(true);
    const supplierSpec = buildBusinessSpec(supplierPlan);
    const supplierColumns = supplierSpec.elements.records.props.columns as { key: string; label: string }[];
    expect(supplierColumns.map((column) => column.label)).toContain("Proveedor");
    expect(supplierColumns.map((column) => column.label)).toContain("Vencimiento");
    expect(supplierColumns.map((column) => column.label)).toContain("Importe");
    expect(supplierSpec.elements.metric0.props.label).toBe("Importe vencido");
    expect(requestFidelityIssue(supplierIntent, supplierSpec)).toBeNull();

    const customerIntent = "Muéstrame las facturas de clientes vencidas";
    const customerRows = executeBusinessPlan(planBusinessQuestion(customerIntent)!).rows;
    expect(customerRows.length).toBeGreaterThan(0);
    expect(customerRows.every((row) => row.status === "Por cobrar" && String(row.due) < demoToday)).toBe(true);
  });

  it("uses expense entries for expenses by category", () => {
    const intent = "Gráfico de barras de gastos por categoría";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "expenseEntries", groupBy: "category", view: "bar" });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("BarChartCard");
    const rows = spec.elements.records.props.data as { category: string; amount: number }[];
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(demoErpProvider.list("expenseEntries").filter((row) => String(row.date).startsWith(demoToday.slice(0, 7))).reduce((sum, row) => sum + Number(row.amount), 0));
    expect(businessFidelityIssue(intent, spec)).toBeNull();
  });

  it("does not present the September POS sample as yesterday's sales", () => {
    const intent = "Muéstrame las ventas del punto de venta de ayer";
    const plan = planBusinessQuestion(intent)!;
    expect(plan.period).toBe("yesterday");
    const rows = executeBusinessPlan(plan).rows;
    const target = new Date(new Date(`${demoToday}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
    expect(rows.every((row) => row.date === target)).toBe(true);
    expect(businessFidelityIssue(intent, buildBusinessSpec(plan))).toBeNull();
  });

  it("compares open receivables and payables as balances, excluding paid bills", () => {
    const intent = "Compara cuentas por cobrar vs cuentas por pagar";
    const spec = buildErpSpec(intent)!;
    const bars = spec.elements.chart.props.data as { source: string; value: number }[];
    expect(bars.map((row) => row.source)).toEqual(["receivables", "payables"]);
    expect(bars[0].value).toBe(demoErpProvider.list("customerInvoices").filter((row) => row.status === "Por cobrar").reduce((sum, row) => sum + Number(row.amount), 0));
    expect(bars[1].value).toBe(demoErpProvider.list("vendorBills").filter((row) => row.status === "Pendiente").reduce((sum, row) => sum + Number(row.amount), 0));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("keeps paid and pending invoice statuses separate", () => {
    const paid = planBusinessQuestion("Facturas de clientes pagadas")!;
    expect(executeBusinessPlan(paid).rows.every((row) => row.status === "Pagada")).toBe(true);
    const pending = planBusinessQuestion("Facturas de proveedores pendientes")!;
    expect(executeBusinessPlan(pending).rows.every((row) => row.status === "Pendiente")).toBe(true);
    const overdue = planBusinessQuestion("Facturas de proveedores vencidas")!;
    expect(executeBusinessPlan(overdue).rows.every((row) => row.status === "Pendiente" && String(row.due) < demoToday)).toBe(true);
    expect(planBusinessQuestion("Facturas pagadas hoy")).toBeNull();
    const pieIntent = "Gráfico de tarta de facturas pagadas por cliente";
    const pie = buildBusinessSpec(planBusinessQuestion(pieIntent)!);
    expect(pie.elements.chart.type).toBe("PieChartCard");
    expect(requestFidelityIssue(pieIntent, pie)).toBeNull();
  });

  it("counts filtered attendance and out-of-stock products by their requested dimension", () => {
    const late = planBusinessQuestion("Gráfico de tardanzas por departamento")!;
    expect(late).toMatchObject({ source: "attendance", groupBy: "department", view: "bar" });
    const lateSpec = buildBusinessSpec(late);
    const lateRows = lateSpec.elements.records.props.data as { department: string; count: number }[];
    expect(lateRows.reduce((sum, row) => sum + row.count, 0)).toBe(demoErpProvider.list("attendance").filter((row) => row.status === "Tardanza").length);

    const stock = planBusinessQuestion("Productos sin stock por almacén")!;
    expect(stock).toMatchObject({ source: "stock", groupBy: "warehouse" });
    const stockSpec = buildBusinessSpec(stock);
    const stockRows = stockSpec.elements.records.props.data as { warehouse: string; count: number }[];
    expect(stockRows.reduce((sum, row) => sum + row.count, 0)).toBe(demoErpProvider.list("stock").filter((row) => row.available === 0).length);
  });

  it("groups gross payroll by department instead of showing employee records only", () => {
    const intent = "Gráfico de nómina bruta por departamento";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "payroll", groupBy: "department", view: "bar", measures: [{ field: "gross", label: "Nómina bruta" }] });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("BarChartCard");
    const rows = spec.elements.records.props.data as { gross: number }[];
    expect(rows.reduce((sum, row) => sum + row.gross, 0)).toBe(demoErpProvider.list("payroll").reduce((sum, row) => sum + Number(row.gross), 0));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it.each([
    "grafico de torta con el porcentage que se lleva cada deparmento en nomina del total",
    "Gráfico de tarta del porcentaje de nómina por departamento",
    "Distribución porcentual de la nómina entre departamentos",
  ])("shows each department's actual share of total payroll for %s", (intent) => {
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "payrollCostAllocations", period: "thisMonth", groupBy: "department", view: "pie", measures: [{ field: "amount", label: "Costo de nómina" }] });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("PieChartCard");
    const slices = spec.elements.chart.props.data as { name: string; value: number }[];
    const rows = spec.elements.records.props.data as { department: string; amount: number; share: number }[];
    const month = demoToday.slice(0, 7);
    const total = Number(demoErpProvider.list("payrollRuns").find((row) => row.period === month)?.employerCost ?? 0);
    const departments = new Set(demoErpProvider.list("payrollCostAllocations").filter((row) => row.period === month).map((row) => row.department));
    expect(slices).toHaveLength(departments.size);
    expect(slices.reduce((sum, slice) => sum + slice.value, 0)).toBe(total);
    expect(rows.map((row) => row.department)).toEqual(slices.map((slice) => slice.name));
    expect(rows.every((row) => Math.abs(row.share - row.amount / total * 100) < 0.00001)).toBe(true);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(100);
    expect(spec.elements.records.props.columns).toContainEqual({ key: "share", label: "% del total", format: "percent" });
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateCanvasDesign(spec)).toBeNull();
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("keeps explicitly requested net payroll distinct from gross", () => {
    const intent = "Gráfico de torta del porcentaje de nómina neta de cada departamento";
    const plan = planBusinessQuestion(intent)!;
    expect(plan.measures[0].field).toBe("net");
    const spec = buildBusinessSpec(plan);
    const total = demoErpProvider.list("payroll").reduce((sum, row) => sum + Number(row.net), 0);
    expect((spec.elements.chart.props.data as { value: number }[]).reduce((sum, row) => sum + row.value, 0)).toBe(total);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });

  it("computes averages from the matching rows instead of presenting a sum", () => {
    const plan = { source: "posTickets" as const, period: "all" as const, measures: [{ field: "amount", label: "Ticket promedio", aggregation: "average" as const }], view: "summary" as const, limit: 12, title: "Ticket promedio POS" };
    const tickets = demoErpProvider.list("posTickets");
    const expected = tickets.reduce((sum, row) => sum + Number(row.amount), 0) / tickets.length;
    expect(executeBusinessPlan(plan).totals.amount).toBe(expected);
    expect(buildBusinessSpec(plan).elements.metric0.props.value).toBe(new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(expected));
    expect(validateBusinessPlan({ ...plan, view: "pie", groupBy: "register" })).toContain("aditivo");
  });

  it("counts distinct customers without multiplying repeated invoices", () => {
    const plan = { source: "customerInvoices" as const, period: "all" as const, measures: [{ field: "customer", label: "Clientes distintos", aggregation: "distinctCount" as const }], view: "summary" as const, limit: 30, title: "Clientes facturados" };
    expect(executeBusinessPlan(plan).totals.customer).toBe(new Set(demoErpProvider.list("customerInvoices").map((row) => row.customer)).size);
    expect(validateBusinessPlan(plan)).toBeNull();
  });

  it("interprets 'empleados diferentes' as distinct people, not recent attendance rows", () => {
    const intent = "¿Cuántos empleados diferentes han marcado asistencia?";
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "attendance", view: "summary", measures: [{ field: "employee", aggregation: "distinctCount" }] });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.metric0.props.value).toBe(String(new Set(demoErpProvider.list("attendance").map((row) => row.employee)).size));
    expect(requestFidelityIssue(intent, spec)).toBeNull();
    expect(requestFidelityIssue(intent, buildErpSpec("asistencia")!)).toContain("entidades distintas");
  });

  it("applies relative day ranges to dated records and rejects undated employee payroll", () => {
    const range = requestedDateRange("ventas de los últimos 7 días", demoToday)!;
    const plan = { source: "posTickets" as const, period: "all" as const, dateRange: range, measures: [{ field: "amount", label: "Ventas cobradas" }], view: "summary" as const, limit: 30, title: "Ventas POS últimos siete días" };
    const expected = demoErpProvider.list("posTickets").filter((row) => String(row.date) >= range.from && String(row.date) <= range.to);
    expect(executeBusinessPlan(plan).rows).toEqual(expected);
    expect(buildBusinessSpec(plan).elements.root.props.subtitle).toContain(`${range.from} – ${range.to}`);
    expect(validateBusinessPlan({ ...plan, source: "payroll" })).toContain("rango de fechas");
  });

  it("derives explicit dates and named-month ranges without inventing a period", () => {
    expect(requestedDateRange("Ventas del 3 al 12 de septiembre de 2026")).toEqual({ from: "2026-09-03", to: "2026-09-12" });
    expect(requestedDateRange("Compras de febrero de 2026")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(requestedDateRange("Órdenes de compra de agosto", "2026-09-29")).toEqual({ from: "2026-08-01", to: "2026-08-31" });
    expect(requestedDateRange("Ventas entre 2026-09-18 y 2026-09-23")).toEqual({ from: "2026-09-18", to: "2026-09-23" });
  });

  it("resolves a relative month window to complete monthly buckets through today", () => {
    const intent = "Gráfico de líneas de pagos de TSS e INFOTEP patronales mes a mes durante los últimos 12 meses";
    const range = requestedDateRange(intent, "2026-09-29");
    expect(range).toEqual({ from: "2025-10-01", to: "2026-09-29" });
    const plan = planBusinessQuestion(intent)!;
    expect(plan).toMatchObject({ source: "payrollTaxPayments", period: "all", dateRange: range, timeGrain: "month", view: "line" });
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.props.data).toHaveLength(12);
    expect(spec.elements.records.props.data).toHaveLength(24);
  });

  it("assembles two same-unit measures in one generated chart and backing table", () => {
    const plan = { source: "payrollRuns" as const, period: "all" as const, groupBy: "period", measures: [{ field: "gross", label: "Nómina bruta" }, { field: "net", label: "Nómina neta" }], view: "line" as const, limit: 12, title: "Evolución de nómina bruta y neta" };
    expect(validateBusinessPlan(plan)).toBeNull();
    const spec = buildBusinessSpec(plan);
    expect(spec.elements.chart.type).toBe("LineChartCard");
    expect(spec.elements.chart.props.series).toEqual([{ key: "gross", label: "Nómina bruta", format: "dop" }, { key: "net", label: "Nómina neta", format: "dop" }]);
    expect(spec.elements.records.props.columns).toEqual(expect.arrayContaining([{ key: "gross", label: "Nómina bruta", format: "dop" }, { key: "net", label: "Nómina neta", format: "dop" }]));
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(validateBusinessPlan({ ...plan, source: "salesLines", groupBy: "product", measures: [{ field: "subtotal", label: "Ventas" }, { field: "quantity", label: "Unidades" }], view: "bar" })).toContain("mezclar importes y conteos");
  });
  it("renders requested monthly units and sales on independent, correctly labeled axes", () => {
    const intent = "Gráfico de líneas por mes de ventas de este año: unidades vendidas e importe facturado, en ejes separados";
    const plan = planBusinessQuestion(intent);
    expect(plan).toMatchObject({ source: "salesLines", groupBy: "date", timeGrain: "month", view: "line" });
    expect(plan?.dateRange).toEqual({ from: "2026-01-01", to: demoToday });
    expect(plan?.title).toContain("por mes");
    expect(plan?.title).not.toContain("por día");
    expect(plan?.measures).toEqual([
      { field: "quantity", label: "Unidades vendidas", aggregation: "sum", axis: "left" },
      { field: "subtotal", label: "Importe facturado", aggregation: "sum", axis: "right" },
    ]);
    expect(validateBusinessPlan(plan!)).toBeNull();

    const spec = buildBusinessSpec(plan!);
    const chart = spec.elements.chart;
    const table = spec.elements.records;
    expect(chart.type).toBe("LineChartCard");
    expect(chart.props.series).toEqual([
      { key: "quantity", label: "Unidades vendidas", format: "number", axis: "left" },
      { key: "subtotal", label: "Importe facturado", format: "dop", axis: "right" },
    ]);
    const rows = table.props.data as Array<{ date: string; quantity: number; subtotal: number }>;
    const points = chart.props.data as Array<{ name: string; quantity: number; subtotal: number }>;
    expect(rows).toHaveLength(Number(demoToday.slice(5, 7)));
    expect(new Set(rows.map((row) => row.date.slice(0, 7))).size).toBe(rows.length);
    expect(points).toHaveLength(rows.length);
    for (const row of rows) expect(points.find((point) => point.name === row.date)).toMatchObject({ quantity: row.quantity, subtotal: row.subtotal });
    expect(table.props.columns).toEqual(expect.arrayContaining([
      { key: "quantity", label: "Unidades vendidas" },
      { key: "subtotal", label: "Importe facturado", format: "dop" },
    ]));
    expect(dashboardCatalog.validate(spec).success).toBe(true);
    expect(requestFidelityIssue(intent, spec)).toBeNull();
  });
  it("does not answer an absence request with tardiness-only attendance records", () => {
    const intent = "Muéstrame ausencias y tardanzas por empleado esta semana, no como resumen, necesito los nombres";
    const plan: BusinessPlan = { source: "attendance", period: "all", measures: [{ field: "count", label: "Marcaciones" }], filters: [{ field: "status", value: "Tardanza" }], groupBy: "employee", view: "table", limit: 30, title: "Asistencia por empleado" };
    const spec = buildBusinessSpec(plan);
    expect(businessFidelityIssue(intent, spec)).toContain("fuente verificable de ausencias");
    expect(requestFidelityIssue(intent, unavailableSpec("generic model rejection"))).toContain("calendario laboral");
    const misleadingSpec = { ...spec, state: { business: { plan: { source: "payroll" } } } } as typeof spec;
    expect(businessFidelityIssue(intent, misleadingSpec)).toContain("calendario laboral");
    expect(businessSourceAvailabilityIssue("Tasa de ausentismo por departamento durante esta semana")).toContain("jornadas u horas programadas");
  });
});
