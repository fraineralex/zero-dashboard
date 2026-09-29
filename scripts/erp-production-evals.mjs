const baseUrl = (process.argv[2] ?? "https://zero-dashboard-m1cm.vercel.app").replace(/\/$/, "");
const scenarioFilter = process.argv[3]?.toLowerCase();
const today = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Santo_Domingo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const [year, month] = today.split("-").map(Number);
const monthStart = `${today.slice(0, 7)}-01`;
const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
const context = {
  area: "overview",
  period: { from: monthStart, to: monthEnd, label: today.slice(0, 7) },
};
const minimumRequestIntervalMs = 3_100;
let lastRequestAt = 0;

const scenarios = [
  {
    name: "mixed expense and payroll category pie",
    intent: "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc",
    verify(spec, events) {
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(diagnostics?.stopReason === "validated-deterministic-cost-composition", "the explicit two-source category pie should use a deterministic source and grouping plan");
      const chart = findBlock(spec, "PieChartCard");
      const data = chart?.props.data;
      assert(Array.isArray(data) && data.length === 10, "expected all 10 expense/payroll categories in the pie");
      for (const label of ["Logística · Gastos", "Salario base · Nómina", "Comisiones · Nómina", "Horas extra · Nómina", "TSS patronal · Nómina", "INFOTEP patronal · Nómina"]) {
        assert(data.some((row) => row.name === label), `missing requested category: ${label}`);
      }
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 10, "pie must have 10 auditable source rows");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "pie shares must sum to 100%");
      assertClose(rows.reduce((sum, row) => sum + Number(row.value), 0), 924420, "pie values must reconcile to the selected total");
    },
  },
  {
    name: "novel payroll and operating expense paraphrase retains every category share",
    intent: "Como gráfico de pastel: reparte todos los egresos de este mes entre cada gasto operativo y los componentes de la planilla (sueldo base, comisiones, horas extra, TSS e INFOTEP), con el porcentaje que representa cada rubro del total.",
    verify(spec) {
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.view === "pie" && plan.metrics?.length === 2, "the paraphrase must compose a single part-to-whole view from both requested cost sources");
      assert(plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.groupBy === "category"), "operating expenses must keep their real category dimension");
      assert(plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.groupBy === "category"), "payroll must expand into additive employer-cost components");
      const slices = findBlock(spec, "PieChartCard")?.props.data;
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(slices) && slices.length === 10 && Array.isArray(rows) && rows.length === 10, "one pie and its audit table must preserve all five expense and five payroll categories");
      for (const label of ["Logística · Gastos", "Salario base · Nómina", "Comisiones · Nómina", "Horas extra · Nómina", "TSS patronal · Nómina", "INFOTEP patronal · Nómina"]) assert(slices.some((row) => row.name === label), `missing requested slice ${label}`);
      assert(rows.every((row) => Number(row.share) > 0 && row.module), "each slice must show a positive share and identify its source module");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "all component shares must reconcile to 100 percent");
      assertClose(rows.reduce((sum, row) => sum + Number(row.value), 0), 924420, "the ten categories must reconcile to the selected RD$ pool");
    },
  },
  {
    name: "mixed expense and payroll cost composition preserves donut geometry",
    intent: "Composición en anillo de gastos operativos y costo de nómina por rubro este mes",
    verify(spec) {
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.view === "pie" && plan.chartStyle === "donut", "ring wording must produce a donut, not a solid pie or default bars");
      assert(plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.groupBy === "category"), "expenses must be grouped by category");
      assert(plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.groupBy === "category"), "payroll must be grouped by component category");
      const chart = findBlock(spec, "PieChartCard");
      assert(chart?.props.chartStyle === "donut", "the rendered chart must receive the donut style");
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 10, "the chart must retain all five expense and five payroll categories");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "donut category shares must reconcile to 100%");
    },
  },
  {
    name: "payroll components requested as category percentages",
    intent: "¿Qué porcentaje del gasto total corresponde a salarios, comisiones, horas extra e impuestos patronales?",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "payrollCostLines" && plan.groupBy === "category" && plan.view === "pie", "the request must become a category-share pie of payroll cost components, not a tax-payment report");
      const chart = findBlock(spec, "PieChartCard");
      const chartRows = chart?.props.data;
      assert(Array.isArray(chartRows) && chartRows.length === 5, "expected all five additive payroll-cost categories");
      for (const category of ["Salario base", "Comisiones", "Horas extra", "TSS patronal", "INFOTEP patronal"]) assert(chartRows.some((row) => row.name === category && Number(row.value) > 0), `missing payroll component ${category}`);
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length === 5 && rows.every((row) => row.category && Number(row.amount) > 0 && Number.isFinite(Number(row.share))), "the pie needs an auditable category, amount, and percentage row for every slice");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "payroll component shares must sum to 100%");
      const currentRun = rows.reduce((sum, row) => sum + Number(row.amount), 0);
      assertClose(chartRows.reduce((sum, row) => sum + Number(row.value), 0), currentRun, "pie slices must reconcile to the auditable table");
      assertClose(Number(table.props.total), currentRun, "the visible table total must reconcile to the five payroll components");
    },
  },
  {
    name: "payroll category pie paraphrase does not invent an employee breakdown",
    intent: "Reparte en porciones el costo de personal del mes por rubro: salario base, comisión, extra y cargas sociales",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "payrollCostLines" && plan.groupBy === "category" && plan.view === "pie", "the paraphrase must resolve to payroll cost categories and a pie, not employees or a generic view");
      const chart = findBlock(spec, "PieChartCard");
      const data = chart?.props.data;
      assert(Array.isArray(data) && data.length === 5, "the pie must expose all five verified payroll cost categories");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length === 5 && rows.every((row) => row.category && Number(row.amount) > 0), "the chart must include an auditable row for each payroll category");
      assertClose(data.reduce((sum, row) => sum + Number(row.value), 0), rows.reduce((sum, row) => sum + Number(row.amount), 0), "the payroll pie must reconcile to its category table");
    },
  },
  {
    name: "personnel payments and current expenses are combined from alternate accounting wording",
    intent: "Quiero una tarta por rubro que reparta el gasto corriente y el pago de personal de este mes",
    verify(spec, events) {
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(diagnostics?.stopReason === "validated-deterministic-cost-composition", "the alternate wording should resolve the two sources without a model guess");
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.view === "pie" && plan.metrics?.length === 2, "the answer must preserve the pie and both requested cost sources");
      assert(plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.groupBy === "category"), "current expenses must be grouped by category");
      assert(plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.groupBy === "category"), "personnel cost must be grouped by payroll component");
      const chart = findBlock(spec, "PieChartCard");
      const slices = chart?.props.data;
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(slices) && slices.length === 10 && Array.isArray(rows) && rows.length === 10, "the mixed-cost pie needs all ten categories and auditable rows");
      assert(rows.some((row) => row.module === "Gastos") && rows.some((row) => row.module === "Nómina"), "the evidence must identify both modules");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "all expense and payroll shares must reconcile to the combined total");
      assertClose(slices.reduce((sum, slice) => sum + Number(slice.value), 0), rows.reduce((sum, row) => sum + Number(row.value), 0), "the chart must reconcile to both source modules");
    },
  },
  {
    name: "labor cost and expense pie respects a donut request",
    intent: "Composición por rubro de egresos y costo laboral del período actual, estilo dona",
    verify(spec) {
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.view === "pie" && plan.metrics?.length === 2, "the phrasing must retain the requested donut and both cost sources");
      assert(plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.groupBy === "category"), "egress must be grouped by expense category");
      assert(plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.groupBy === "category"), "labor cost must be grouped by payroll component");
      const slices = findBlock(spec, "PieChartCard")?.props.data;
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(slices) && slices.length === 10 && Array.isArray(rows) && rows.length === 10, "the donut needs ten source-backed categories");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "the donut shares must reconcile to 100 percent");
    },
  },
  {
    name: "singular operating expense and labor cost keep both donut sources",
    intent: "Composición por rubro del gasto operacional y costo laboral del período actual, estilo dona",
    verify(spec) {
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.view === "pie" && plan.metrics?.length === 2, "the singular terms must resolve to a two-source donut");
      assert(plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.groupBy === "category"), "operational expense must remain a category dimension");
      assert(plan.metrics.some((metric) => metric.source === "payrollCostLines" && metric.groupBy === "category"), "labor cost must remain payroll components");
      const slices = findBlock(spec, "PieChartCard")?.props.data;
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(slices) && slices.length === 10 && Array.isArray(rows) && rows.length === 10, "the chart and evidence must include all ten requested cost categories");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "all category shares must total 100 percent");
    },
  },
  {
    name: "payroll versus operating expenses is a two-part total-share pie",
    intent: "Qué porcentaje de mis costos mensuales se va en nómina y qué porcentaje en gastos operativos? Muéstralo como gráfico de tarta",
    verify(spec, events) {
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(diagnostics?.stopReason === "validated-deterministic-cost-composition", "the explicit split must not depend on model interpretation");
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.view === "pie" && plan.metrics?.length === 2 && !plan.derived, "this is a two-part composition of the total, not a quotient or payroll-category breakdown");
      assert(plan.metrics.some((metric) => metric.source === "payrollRuns" && metric.field === "employerCost" && !metric.groupBy), "payroll share must include employer cost as one total slice");
      assert(plan.metrics.some((metric) => metric.source === "expenseEntries" && metric.field === "amount" && !metric.groupBy), "operating expenses must remain one total slice");
      const slices = findBlock(spec, "PieChartCard")?.props.data;
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(slices) && slices.length === 2 && Array.isArray(rows) && rows.length === 2, "the pie and evidence must contain exactly payroll and expenses");
      assert(slices.some((slice) => /n[oó]mina/i.test(slice.name)) && slices.some((slice) => /gastos/i.test(slice.name)), "each slice must identify its business module");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "the two business shares must total 100 percent");
    },
  },
  {
    name: "payroll company cost as a share of current-month sales",
    intent: "Este mes, ¿qué porcentaje de las ventas representa el costo total de nómina? Muéstrame el cálculo.",
    verify(spec, events) {
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(diagnostics?.stopReason === "validated-deterministic-ratio", "the exact monthly ratio should be planned deterministically rather than varying with model output");
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.month === today.slice(0, 7), "both measures must use the requested current month");
      assert(plan?.derived?.kind === "ratioPercent", "the request needs a calculated ratio, not separate amounts or payroll growth");
      const numerator = plan.metrics?.[plan.derived.numerator];
      const denominator = plan.metrics?.[plan.derived.denominator];
      assert(numerator?.source === "payrollRuns" && numerator.field === "employerCost", "the numerator must be gross payroll plus employer contributions");
      assert(denominator?.source === "salesLines" && denominator.field === "subtotal", "the denominator must be actual sales-line revenue, not recurring revenue or POS collections");
      const table = Object.values(spec.elements).find((block) => block.type === "DataTable" && /base de cada medida/i.test(String(block.props.title)));
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length === 2, "expected explicit numerator and denominator evidence");
      const payroll = rows.find((row) => row.role === "Numerador");
      const sales = rows.find((row) => row.role === "Denominador");
      assert(payroll?.module === "Nómina" && sales?.module === "Ventas" && Number(payroll.value) > 0 && Number(sales.value) > 0, "both operands must identify their modules and amounts");
      const ratio = Object.values(spec.elements).find((block) => block.type === "MetricCard" && /proporci[oó]n de/i.test(String(block.props.label)));
      assert(ratio, "expected the calculated percentage in a visible metric");
      assertClose(Number(String(ratio.props.value).replace("%", "")), Number(payroll.value) / Number(sales.value) * 100, "payroll-to-sales ratio must use payroll divided by actual sales");
    },
  },
  {
    name: "payroll cost share by department as a pie",
    intent: "Gráfico de tarta con el porcentaje de nómina que se lleva cada departamento del total",
    verify(spec) {
      const chart = findBlock(spec, "PieChartCard");
      const data = chart?.props.data;
      assert(Array.isArray(data) && data.length === 4, "expected one slice for each payroll department");
      assert(data.every((row) => row.name && Number(row.value) > 0), "every slice must identify a department and positive payroll cost");
      for (const department of ["Ventas", "Compras", "Contabilidad", "Almacén"]) {
        assert(data.some((row) => row.name === department), `missing payroll department: ${department}`);
      }
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 4, "department shares need an auditable source row per department");
      assertClose(rows.reduce((sum, row) => sum + Number(row.share), 0), 100, "department shares must sum to 100%");
      const table = findBlock(spec, "DataTable");
      assert(Array.isArray(table?.props.columns) && table.props.columns.some((column) => /departamento/i.test(String(column.label))) && table.props.columns.some((column) => /n[oó]mina/i.test(String(column.label))) && table.props.columns.some((column) => /%/.test(String(column.label))), "table must expose department, payroll amount, and share");
      const amountKey = table.props.columns.find((column) => /n[oó]mina/i.test(String(column.label))).key;
      const detailTotal = rows.reduce((sum, row) => sum + Number(row[amountKey]), 0);
      assertClose(data.reduce((sum, row) => sum + Number(row.value), 0), detailTotal, "pie total must reconcile with department details");
      for (const row of rows) assertClose(Number(row.share), (Number(row[amountKey]) / detailTotal) * 100, `share must reconcile for ${row.department}`);
      assert(/n[oó]mina/i.test(String(table?.props.description ?? chart.props.description ?? "")), "chart or table must identify payroll as the source");
    },
  },
  {
    name: "payroll components by department preserve requested measures",
    intent: "Tabla con salario base, comisiones y horas extra por departamento para septiembre de 2026",
    verify(spec, events) {
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(["erp-data-contract", "validated-business-query-plan"].includes(diagnostics?.stopReason), "the exact two-dimensional request should use a validated prepared or generated business plan instead of being refused");
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "payrollCostAllocations" && plan.month === "2026-09" && plan.groupBy === "department" && plan.view === "table", "the table must use department allocations for the requested month");
      assert(plan.measures?.map((measure) => measure.label).join(",") === "Salario base,Comisiones,Horas extra", "each explicitly requested payroll category must be its own measure");
      assert(plan.measures.every((measure) => measure.filters?.some((filter) => filter.field === "category" && filter.value === measure.label)), "each measure must be filtered to its exact payroll component");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length === 4 && rows.every((row) => row.department && ["Salario base", "Comisiones", "Horas extra"].every((category) => Number.isFinite(Number(row[`payroll_${category.toLowerCase().replaceAll(" ", "_")}`])))), "each department must show the three requested component amounts");
      assert(/asignaci[oó]n demo proporcional al salario bruto; no es un costo real por centro contable/i.test(String(table.props.description)), "the demo allocation method must be disclosed instead of presented as actual cost-center accounting");
    },
  },
  {
    name: "employee payroll table retains gross deductions and net by department",
    intent: "Tabla de nómina por departamento con salario bruto, deducciones y salario neto",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "payroll" && plan.period === "all" && plan.groupBy === "department" && plan.view === "table", "the query must use employee payroll records grouped by department without inventing a monthly period");
      assert(plan.measures?.map((measure) => measure.field).join(",") === "gross,deductions,net", "gross pay, deductions and net pay must all be selected");
      assert(/N[oó]mina bruta.*Deducciones.*N[oó]mina neta.*departamento/i.test(String(plan.title)), "the title must describe all selected measures and their grouping");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(table?.props.columns?.some((column) => column.key === "gross") && table.props.columns.some((column) => column.key === "deductions") && table.props.columns.some((column) => column.key === "net"), "the table must visibly include all three requested columns");
      assert(Array.isArray(rows) && rows.length === 4 && rows.every((row) => row.department && Number.isFinite(Number(row.gross)) && Number.isFinite(Number(row.deductions)) && Number.isFinite(Number(row.net))), "each department must have auditable gross, deduction and net values");
      assert(rows.every((row) => Number(row.gross) - Number(row.deductions) === Number(row.net)), "gross less deductions must reconcile to net pay for each department");
      assert(/sin período asignado/i.test(String(spec.elements.root?.props?.subtitle)), "employee-level payroll without dates must be disclosed as undated");
    },
  },
  {
    name: "five payroll cost components remain individually identifiable by department",
    intent: "Tabla de salario base, comisiones, horas extra e impuestos patronales por departamento para septiembre de 2026",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      const categories = ["Salario base", "Comisiones", "Horas extra", "TSS patronal", "INFOTEP patronal"];
      assert(plan?.source === "payrollCostAllocations" && plan.month === "2026-09" && plan.groupBy === "department" && plan.view === "table", "the table must preserve the requested month and departmental grouping");
      assert(plan.measures?.map((measure) => measure.label).join(",") === categories.join(","), "salary, variable pay, overtime and both employer-tax components must each be separate measures");
      assert(plan.measures.every((measure) => measure.filters?.some((filter) => filter.field === "category" && filter.value === measure.label)), "each measure must use only its matching payroll component");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(table?.props.columns?.length === 7 && Array.isArray(rows) && rows.length === 4, "expected department identity plus five component columns for all four departments");
      const expectedTotals = { "Salario base": 595206, "Comisiones": 69210, "Horas extra": 27684, "TSS patronal": 76250, "INFOTEP patronal": 7070 };
      for (const [category, expected] of Object.entries(expectedTotals)) {
        const key = `payroll_${category.toLowerCase().replaceAll(" ", "_")}`;
        assertClose(rows.reduce((sum, row) => sum + Number(row[key]), 0), expected, `${category} allocations must reconcile to their payroll ledger total`);
      }
      assertClose(rows.reduce((sum, row) => sum + categories.reduce((total, category) => total + Number(row[`payroll_${category.toLowerCase().replaceAll(" ", "_")}`]), 0), 0), 775420, "all five components must reconcile to total employer cost");
      assert(/no es un costo real por centro contable/i.test(String(table.props.description)), "the simulated departmental allocation must be disclosed");
    },
  },
  {
    name: "gross margin products respect explicit descending order",
    intent: "Muestra el margen bruto por producto de este mes, ordenado de mayor a menor, en una tabla",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "salesLines" && plan.groupBy === "product" && plan.view === "table", "the request must remain a product profitability table");
      assert(plan.orderBy?.field === "ratioPercent" && plan.orderBy.direction === "desc", "'de mayor a menor' must compile to descending margin order");
      assert(plan.limit === 30, "without an explicit count, the planner must not invent a top-10 limit");
      const table = findBlock(spec, "DataTable", (block) => /Base del cálculo por producto/i.test(String(block.props.title)));
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length === 12 && rows.every((row) => row.product && Number.isFinite(Number(row.ratioPercent))), "every product in the demo sales catalog must include a verifiable margin percentage");
      for (let index = 1; index < rows.length; index++) assert(Number(rows[index - 1].ratioPercent) >= Number(rows[index].ratioPercent), "the requested descending order must be applied before the top-N limit");
    },
  },
  {
    name: "customer table preserves sales cost and gross profit together",
    intent: "Tabla por cliente con ventas, costo de ventas y utilidad bruta de este mes",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "salesLines" && plan.groupBy === "customer" && plan.view === "table", "the request must use current-month sales lines grouped by customer");
      assert(plan.measures.map((measure) => measure.field).join(",") === "subtotal,costOfSales,grossProfit", "all three requested financial measures must survive planning");
      const table = findBlock(spec, "DataTable");
      const columns = table?.props.columns;
      const rows = table?.props.data;
      for (const key of ["customer", "subtotal", "costOfSales", "grossProfit"]) assert(columns?.some((column) => column.key === key), `missing requested table column ${key}`);
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.customer && Number.isFinite(Number(row.subtotal)) && Number.isFinite(Number(row.costOfSales)) && Number.isFinite(Number(row.grossProfit))), "each customer row must include sales, historical cost and gross profit");
      assertClose(rows.reduce((sum, row) => sum + Number(row.subtotal), 0) - rows.reduce((sum, row) => sum + Number(row.costOfSales), 0), rows.reduce((sum, row) => sum + Number(row.grossProfit), 0), "gross profit must reconcile to sales minus cost");
    },
  },
  {
    name: "product quantity versus gross profit scatter keeps both axes and identities",
    intent: "Explora el margen bruto por producto: relaciona las unidades vendidas con la utilidad de cada producto en un diagrama de dispersión interactivo, con una tabla para identificar cada producto",
    verify(spec, events) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "salesLines" && plan.groupBy === "product" && plan.view === "scatter", "the requested product scatter must use sales lines grouped by product");
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(diagnostics?.stopReason === "erp-data-contract", "this unambiguous field and chart combination should use the deterministic plan rather than wait for a generated plan");
      assert(plan.measures.map((measure) => measure.field).join(",") === "quantity,grossProfit" && !plan.derived, "quantity and calculated gross profit must remain separate axes, not a percentage ratio");
      const chart = findBlock(spec, "ScatterChartCard");
      const points = chart?.props.data;
      assert(Array.isArray(points) && points.length > 0 && points.every((point) => point.name && Number.isFinite(point.x) && Number.isFinite(point.y)), "every plotted point must retain an identified product and numeric coordinates");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length === points.length && rows.every((row) => row.product && Number.isFinite(Number(row.quantity)) && Number.isFinite(Number(row.grossProfit))), "the audit table must identify each product with units and utility");
      assert(Array.isArray(columns) && columns.some((column) => column.key === "grossProfit"), "the table must show the derived gross profit used by the scatter");
    },
  },
  {
    name: "latest 10 customer invoices with identities and amounts",
    intent: "Muéstrame los 10 últimos usuarios que facturaron con sus nombres y monto",
    verify(spec, events) {
      const diagnostics = events.find((event) => event.diagnostics)?.diagnostics;
      assert(diagnostics?.stopReason === "focused-billing-recipe", "the exact billing recipe should be reused without a model rewrite");
      const rows = (findBlock(spec, "BillingLedger") ?? findBlock(spec, "DataTable"))?.props.data;
      assert(Array.isArray(rows) && rows.length === 10, "expected exactly 10 latest invoice records");
      assert(rows.every((row) => (row.customer || row.name) && Number.isFinite(Number(row.amount))), "each invoice must identify its customer and amount");
      assert(rows.every((row) => row.id), "each invoice row must preserve its invoice identity");
      const date = (row) => row.date ?? row.billedAt;
      for (let index = 1; index < rows.length; index++) assert(String(date(rows[index - 1])) >= String(date(rows[index])), "invoices must be newest first");
    },
  },
  {
    name: "latest 10 purchase orders with supplier identities",
    intent: "Últimas 10 órdenes de compra a proveedores",
    verify(spec) {
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length === 10, "expected exactly 10 recent purchase orders");
      assert(rows.every((row) => row.id && row.supplier && Number.isFinite(Number(row.amount)) && row.date), "every order must show its reference, supplier, date and amount");
      assert(Array.isArray(columns) && columns.some((column) => /proveedor/i.test(String(column.label))), "the supplier identity must be visible as a table column");
      for (let index = 1; index < rows.length; index++) assert(String(rows[index - 1].date) >= String(rows[index].date), "purchase orders must be newest first");
    },
  },
  {
    name: "purchase-order matrix preserves supplier rows and status columns",
    intent: "Tabla dinámica de órdenes de compra de este mes, proveedores como filas y estado de la orden como columnas, usando el importe",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "purchaseOrders" && plan.period === "thisMonth", "the matrix must query current-month purchase orders");
      assert(plan.view === "matrix" && plan.groupBy === "supplier" && plan.seriesBy === "status", "the matrix axes must match suppliers as rows and order status as columns");
      const matrix = findBlock(spec, "MatrixCard")?.props;
      assert(Array.isArray(matrix?.rows) && matrix.rows.length > 0 && Array.isArray(matrix?.columns) && matrix.columns.length > 0, "the response must render a populated two-dimensional matrix");
      assert(matrix.rowLabel === "proveedor" && matrix.columnLabel === "estado", "the visible axes must be labeled in Spanish");
      assert(matrix.rows.every((row) => row.label && row.values.length === matrix.columns.length), "every supplier row must preserve all status cells");
    },
  },
  {
    name: "overdue supplier bills with supplier, due date, and amount",
    intent: "Cuánto debemos a proveedores por facturas vencidas? Muéstrame proveedor, vencimiento y monto",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "vendorBills", "overdue payables must use supplier bills, not purchase orders or customer invoices");
      assert((plan.filters ?? []).some((filter) => filter.field === "status" && filter.value === "Pendiente"), "overdue payables must exclude paid bills");
      assert((plan.filters ?? []).some((filter) => filter.field === "due" && filter.op === "lt"), "overdue payables must filter by due date before today");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 0, "expected identifiable overdue supplier bills");
      assert(rows.every((row) => row.supplier && row.id && Number(row.amount) > 0 && row.status === "Pendiente" && row.due < today), "every row must be an unpaid bill already due, with supplier, reference, and amount");
      assert(Array.isArray(columns) && columns.some((column) => /proveedor/i.test(String(column.label))) && columns.some((column) => /vencimiento/i.test(String(column.label))) && columns.some((column) => /importe|monto/i.test(String(column.label))), "the table must visibly identify supplier, due date, and amount");
      const total = Object.values(spec.elements).find((block) => block.type === "MetricCard" && /vencid|por pagar|proveedor/i.test(String(block.props.label)));
      assert(total, "expected a total that summarizes the overdue payables");
    },
  },
  {
    name: "purchase orders compared with current open bills by supplier",
    intent: "Tabla por proveedor que compare el monto de órdenes de compra con el saldo de facturas pendientes",
    verify(spec) {
      const plan = spec.state?.multiBusiness?.plan;
      assert(plan?.metrics?.length === 2 && plan.view === "table", "the comparison must preserve the requested two-measure table");
      const purchase = plan.metrics.find((metric) => metric.source === "purchaseOrders");
      const payable = plan.metrics.find((metric) => metric.source === "vendorBills");
      assert(purchase?.field === "amount" && purchase.groupBy === "supplier", "purchase-order amount must be grouped by supplier");
      assert(payable?.field === "amount" && payable.groupBy === "supplier" && payable.period === "snapshot", "open supplier-bill balance must be a current snapshot grouped by supplier");
      assert((payable.filters ?? []).some((filter) => filter.field === "status" && filter.value === "Pendiente"), "only open bills may enter the payable balance");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 1, "expected supplier-level comparison rows");
      const normalizedLabels = (columns ?? []).map((column) => String(column.label).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
      assert(Array.isArray(columns) && columns.some((column) => column.key === "supplier") && normalizedLabels.some((label) => /ordenes de compra/.test(label)) && normalizedLabels.some((label) => /facturas pendientes/.test(label)), "the table must visibly expose supplier identity and both requested amounts");
      const suppliers = rows;
      assert(suppliers.every((row) => row.supplier && (Number.isFinite(Number(row.metric0)) || Number.isFinite(Number(row.metric1)))), "each result must retain supplier identity and source-backed data");
      const purchaseTotal = findBlock(spec, "MetricCard", (block) => /órdenes de compra/i.test(String(block.props.label)));
      const payableTotal = findBlock(spec, "MetricCard", (block) => /facturas pendientes/i.test(String(block.props.label)));
      assert(purchaseTotal && payableTotal, "both totals must remain visible above the paginated supplier rows");
      assert(/RD\$/.test(String(purchaseTotal.props.value)) && /RD\$/.test(String(payableTotal.props.value)), "both visible metric cards must use Dominican pesos");
      assert(/movimientos de/.test(String(spec.elements.root.props.subtitle)) && /saldo abierto vigente al/.test(String(spec.elements.root.props.subtitle)), "the UI must distinguish period purchases from current payable balance");
      assert(/no son una conciliación uno-a-uno/i.test(String(table.props.description)), "the UI must not imply purchase orders reconcile one-to-one with bills");
    },
  },
  {
    name: "top-selling products as a pie by units",
    intent: "Muéstrame un gráfico de tarta de los productos más vendidos",
    verify(spec) {
      const chart = findBlock(spec, "PieChartCard");
      const data = chart?.props.data;
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(data) && data.length > 1, "expected a pie chart with product slices");
      assert(data.every((row) => row.name && Number(row.value) > 0), "each pie slice must identify a product and positive units");
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.product && Number(row.value) > 0), "the chart needs an auditable product-and-units table");
      assert(Array.isArray(columns) && columns.some((column) => /producto/i.test(String(column.label))) && columns.some((column) => /unidades/i.test(String(column.label))), "product names and requested unit measure must be visible");
    },
  },
  {
    name: "journal entries preserve account grouping, month and debit-credit measures",
    intent: "Muéstrame los asientos contables de este mes por cuenta, con débito y crédito, en una tabla",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "journalEntries" && plan.period === "thisMonth" && plan.groupBy === "account" && plan.view === "table", "the request must be a current-month journal aggregation by account");
      assert(plan.measures?.some((measure) => measure.field === "debit") && plan.measures?.some((measure) => measure.field === "credit"), "debit and credit must remain separate measures");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length >= 2 && rows.every((row) => row.account && Number.isFinite(Number(row.debit)) && Number.isFinite(Number(row.credit))), "each account row must expose both verified amounts");
      for (const [key, label] of [["account", "Cuenta"], ["debit", "Débito"], ["credit", "Crédito"]]) {
        assert(table.props.columns.some((column) => column.key === key && column.label === label), `missing ${label} table column`);
      }
    },
  },
  {
    name: "trial-balance wording returns transparent net movement by account",
    intent: "Balance de comprobación por cuenta de este mes, con saldo deudor y saldo acreedor",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "journalEntries" && plan.period === "thisMonth" && plan.groupBy === "account" && plan.accountingBalance === "periodMovements", "the request must use monthly journal movements grouped by account");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => Number.isFinite(Number(row.debitBalance)) && Number.isFinite(Number(row.creditBalance))), "the table must expose calculated debit and credit balances for each account");
      assert(table.props.columns.some((column) => column.key === "debitBalance" && column.label === "Saldo deudor"), "missing debit balance column");
      assert(table.props.columns.some((column) => column.key === "creditBalance" && column.label === "Saldo acreedor"), "missing credit balance column");
      assert(String(table.props.description).includes("No incluye saldos iniciales ni asientos de cierre"), "the output must disclose that it is not an official trial balance");
    },
  },
  {
    name: "employer payroll tax payments",
    intent: "Muéstrame cuánto suman los pagos de impuestos de nómina por parte de la empresa",
    verify(spec) {
      const total = Object.values(spec.elements).find((block) => block.type === "MetricCard" && /Total pagado por la empresa/i.test(String(block.props.label)));
      assert(total && /83,320/.test(String(total.props.value)), "expected the verified employer-paid total of RD$83,320");
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 2, "expected the two payments behind the total");
      assert(rows.some((row) => row.type === "TSS patronal") && rows.some((row) => row.type === "INFOTEP patronal"), "expected TSS and INFOTEP payment detail");
      assert(rows.every((row) => row.status === "Pagado"), "unpaid liabilities must not enter a paid total");
    },
  },
  {
    name: "monthly employer TSS and INFOTEP payments remain distinct from accrued payroll taxes",
    intent: "Gráfico de líneas de pagos de TSS e INFOTEP patronales mes a mes durante los últimos 12 meses",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "payrollTaxPayments", "the query asks for payments, not accrued payroll-run employer taxes");
      assert(plan.view === "line" && plan.timeGrain === "month" && plan.groupBy === "date" && plan.seriesBy === "type", "the chart must show monthly payment trends as two distinct tax series");
      const chart = findBlock(spec, "LineChartCard");
      const data = chart?.props.data;
      const series = chart?.props.series;
      assert(Array.isArray(data) && data.length === 12, "expected twelve monthly buckets from the one-year payment history");
      assert(Array.isArray(series) && series.length === 2, "TSS and INFOTEP must remain separate chart lines");
      assert(series.some((item) => /TSS patronal/i.test(String(item.label))) && series.some((item) => /INFOTEP patronal/i.test(String(item.label))), "the two lines must identify the employer-paid tax type");
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 24 && rows.every((row) => row.date && row.type && Number(row.amount) > 0), "the table must audit each monthly payment by date and employer tax type");
      assertClose(data.reduce((sum, row) => sum + Number(row.series0 ?? 0) + Number(row.series1 ?? 0), 0), rows.reduce((sum, row) => sum + Number(row.amount), 0), "the trend must reconcile to payment detail");
    },
  },
  {
    name: "credit notes issued and consumed this month",
    intent: "Qué monto se ha hecho en notas de crédito este mes y cuáles han sido consumidas de ellas",
    verify(spec) {
      const metric = (label) => Object.values(spec.elements).find((block) => block.type === "MetricCard" && new RegExp(label, "i").test(String(block.props.label)));
      assert(metric("notas de crédito emitidas"), "expected the total issued credit-note amount");
      assert(metric("importe aplicado"), "expected the total consumed or applied amount");
      assert(metric("saldo disponible"), "expected the unapplied balance");
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 4, "expected all four current-month credit notes with their identities");
      assert(rows.every((row) => row.id && row.customer && row.date?.startsWith(today.slice(0, 7))), "every row must identify a current-month credit note and customer");
      assertClose(rows.reduce((sum, row) => sum + Number(row.amount), 0), 47200, "issued credit notes must reconcile");
      assertClose(rows.reduce((sum, row) => sum + Number(row.appliedAmount), 0), 33100, "consumed credit notes must reconcile");
      assertClose(rows.reduce((sum, row) => sum + Number(row.remainingAmount), 0), 14100, "available credit-note balances must reconcile");
      assert(rows.every((row) => Number(row.amount) === Number(row.appliedAmount) + Number(row.remainingAmount)), "each credit note must reconcile applied plus available to issued");
    },
  },
  {
    name: "customers invoiced today ranked by amount",
    intent: "Muéstrame los clientes que más facturaron hoy",
    verify(spec) {
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length > 0, "expected identifiable customer rows for today");
      assert(rows.every((row) => row.customer && Number.isFinite(Number(row.amount))), "every result must include a customer and amount");
      for (let index = 1; index < rows.length; index++) assert(Number(rows[index - 1].amount) >= Number(rows[index].amount), "customers must be ranked by invoiced amount descending");
    },
  },
  {
    name: "sales by identified salesperson this month",
    intent: "Cuánto vendió cada vendedor este mes? Muéstrame sus nombres y montos",
    verify(spec) {
      const chart = findBlock(spec, "BarChartCard");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(chart, "expected a salesperson comparison chart");
      assert(spec.state?.business?.plan?.groupBy === "salesperson", "sales must be grouped by the requested salesperson identity");
      assert(spec.state?.business?.plan?.source === "salesOrders" && spec.state?.business?.plan?.period === "thisMonth", "the chart must use current-month sales orders, not another sales source or period");
      assert(Array.isArray(rows) && rows.length > 1 && rows.every((row) => row.salesperson && Number(row.amount) > 0), "each result must identify a salesperson and sales amount");
      assert(Array.isArray(columns) && columns.some((column) => /vendedor/i.test(String(column.label))), "salesperson identity must be a visible table column");
      const chartRows = chart.props.data;
      assert(Array.isArray(chartRows) && chartRows.length === rows.length, "every seller in the table must appear in the chart");
      assertClose(chartRows.reduce((sum, row) => sum + Number(row.value), 0), rows.reduce((sum, row) => sum + Number(row.amount), 0), "chart and seller table totals must reconcile");
    },
  },
  {
    name: "seller and product sales table preserves quantity and invoiced amount",
    intent: "Tabla de ventas por vendedor y producto con unidades vendidas e importe facturado este mes",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(plan?.source === "salesLines" && plan.period === "thisMonth" && plan.groupBy === "salesperson" && plan.seriesBy === "product" && plan.view === "table", "seller-product detail must use current-month sales lines and both requested dimensions");
      assert(plan.measures?.map((measure) => measure.field).join(",") === "quantity,subtotal", "the table must preserve both units sold and invoiced amount");
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.salesperson && row.product && Number.isFinite(Number(row.quantity)) && Number.isFinite(Number(row.subtotal))), "every seller-product combination must identify both entities and both values");
      assert(columns?.some((column) => column.key === "salesperson") && columns.some((column) => column.key === "product") && columns.some((column) => column.key === "quantity") && columns.some((column) => column.key === "subtotal"), "all requested identities and measures must be visible columns");
      const totals = table?.props.totals;
      assertClose(Number(totals?.quantity), rows.reduce((sum, row) => sum + Number(row.quantity), 0), "visible unit total must reconcile with the full table");
      assertClose(Number(totals?.subtotal), rows.reduce((sum, row) => sum + Number(row.subtotal), 0), "visible sales total must reconcile with the full table");
    },
  },
  {
    name: "top two salespeople by current-month sales",
    intent: "Top 2 vendedores que más vendieron este mes",
    verify(spec) {
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(spec.state?.business?.plan?.source === "salesOrders" && spec.state?.business?.plan?.groupBy === "salesperson", "ranking must use identified sales orders grouped by seller");
      assert(spec.state?.business?.plan?.period === "thisMonth" && spec.state?.business?.plan?.limit === 2, "ranking must preserve both current month and requested top-two limit");
      assert(Array.isArray(rows) && rows.length === 2 && rows.every((row) => row.salesperson && Number(row.amount) > 0), "expected exactly two identified sellers with sales amounts");
      assert(Number(rows[0].amount) >= Number(rows[1].amount), "sellers must be ranked by current-month sales descending");
    },
  },
  {
    name: "cashiers ranked by POS sales today",
    intent: "Muéstrame las cajeras que más vendieron hoy con su nombre y monto total",
    verify(spec) {
      assert(spec.state?.business?.plan?.source === "posTickets", "cashier sales must come from POS tickets");
      assert(spec.state?.business?.plan?.period === "today", "the explicit today filter must be preserved");
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length > 0, "expected identified cashiers with sales today");
      assert(rows.every((row) => row.cashier && Number(row.amount) > 0), "every row must identify the cashier and collected amount");
      for (let index = 1; index < rows.length; index++) assert(Number(rows[index - 1].amount) >= Number(rows[index].amount), "cashiers must be ranked by today's sales descending");
    },
  },
  {
    name: "last-hour POS sales by cashier retain the names and requested amounts",
    intent: "Muestra las ventas del punto de venta de la última hora por cajera, con sus nombres y montos",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "posTickets" && plan.groupBy === "cashier" && plan.period === "all", "the plan must group POS receipts by cashier rather than compare unrelated modules");
      assert(plan.timeRange && !plan.dateRange && Date.parse(plan.timeRange.to) - Date.parse(plan.timeRange.from) === 3_600_000, "the requested last-hour receipt window must remain explicit");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.cashier && Number(row.amount) > 0), "the result must show named cashiers with their collected amounts");
      assert(Array.isArray(columns) && columns.some((column) => /cajera/i.test(String(column.label))) && columns.some((column) => /ventas pos cobradas/i.test(String(column.label))), "the table must label both requested identity and measure");
    },
  },
  {
    name: "POS sales are grouped by requested cash register",
    intent: "Tabla de ventas de punto de venta por caja registradora este mes",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "posTickets" && plan.period === "thisMonth" && plan.groupBy === "register", "sales must be filtered to the current month and grouped by register, not cashier or ticket");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.register && Number(row.amount) > 0), "every result must identify a register and its POS sales");
      assert(Array.isArray(columns) && columns.some((column) => column.key === "register" && /caja/i.test(String(column.label))), "the requested register identity must be visible");
      assertClose(rows.reduce((sum, row) => sum + Number(row.amount), 0), Number(table.props.total), "register totals must reconcile to the visible total");
    },
  },
  {
    name: "two-dimensional POS pie preserves register and payment method",
    intent: "Gráfico de tarta por caja registradora con el porcentaje de cada método de pago en las ventas POS de este mes",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "posTickets" && plan.period === "thisMonth" && plan.view === "pie", "the request must remain a current-month POS pie");
      assert(plan.groupBy === "register" && plan.seriesBy === "paymentMethod", "each register must own a pie and payment methods must form its slices");
      const pies = Object.values(spec.elements).filter((element) => element.type === "PieChartCard");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.register && row.paymentMethod && Number(row.amount) > 0), "each evidence row must preserve both requested POS dimensions and amount");
      const registers = [...new Set(rows.map((row) => row.register))];
      assert(pies.length === registers.length, "the canvas must render one pie per register");
      for (const register of registers) {
        const registerRows = rows.filter((row) => row.register === register);
        const pie = pies.find((element) => String(element.props.title).startsWith(`${register} ·`));
        assert(pie, `missing pie for ${register}`);
        assert(new Set(registerRows.map((row) => row.paymentMethod)).size > 1, `${register} needs more than one payment method to make a meaningful share chart`);
        assert(pie.props.data.length > 1, `${register} needs multiple payment slices, not a meaningless 100% pie`);
        assertClose(registerRows.reduce((sum, row) => sum + Number(row.share), 0), 100, `payment shares within ${register} must sum to 100%`);
        assertClose(pie.props.data.reduce((sum, slice) => sum + Number(slice.value), 0), registerRows.reduce((sum, row) => sum + Number(row.amount), 0), `pie for ${register} must reconcile to its table rows`);
      }
    },
  },
  {
    name: "only products with zero available stock",
    intent: "Productos sin stock",
    verify(spec) {
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length > 0, "expected out-of-stock products");
      assert(rows.every((row) => Number(row.available) === 0), "the result must exclude every product with available stock");
      assert(rows.every((row) => row.product && row.id), "each result must identify product and SKU");
    },
  },
  {
    name: "inventory table preserves requested product-warehouse order and both stock measures",
    intent: "Tabla de inventario por producto y almacén con disponible y stock mínimo",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(plan?.source === "stock" && plan.period === "all" && plan.groupBy === "product" && plan.seriesBy === "warehouse" && plan.view === "table", "inventory must be grouped by product first, then warehouse");
      assert(plan.measures?.map((measure) => measure.field).join(",") === "available,minimum", "both available stock and reorder minimum must be retained");
      assert(Array.isArray(columns) && columns.map((column) => column.key).slice(0, 4).join(",") === "product,warehouse,available,minimum", "the table must visibly label both identities and requested measures in order");
      assert(/producto y almac[eé]n/i.test(String(table?.props.title)), "the table title must use user-facing Spanish dimension labels");
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.product && row.warehouse && Number.isFinite(Number(row.available)) && Number.isFinite(Number(row.minimum))), "every row must identify the SKU name, warehouse, available quantity, and minimum");
      assert(table?.props.totals === undefined && table?.props.total === undefined, "do not sum stock quantities across different products and units");
    },
  },
  {
    name: "payroll growth with same-basis adjacent months",
    intent: "Porcentaje de crecimiento de nómina del mes anterior respecto al mes actual",
    verify(spec) {
      const metric = Object.values(spec.elements).find((block) => block.type === "MetricCard" && /Variación de costo de nómina/i.test(String(block.props.label)));
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(metric && Array.isArray(rows) && rows.length === 2, "expected growth metric and both payroll runs");
      const previous = rows.find((row) => String(row.period) < today.slice(0, 7));
      const current = rows.find((row) => String(row.period) === today.slice(0, 7));
      assert(previous && current, "expected previous and current month in the comparison");
      const amount = (row) => Number(row.amount ?? row.employerCost ?? row.gross ?? row.net);
      const expected = ((amount(current) - amount(previous)) / amount(previous)) * 100;
      assertClose(Number(String(metric.props.value).replace("%", "")), expected, "growth must use current minus previous divided by previous");
    },
  },
  {
    name: "monthly payroll spending trend with related measures",
    intent: "Muestra cuánto estoy pagando en nómina al mes",
    verify(spec) {
      const chart = findBlock(spec, "LineChartCard");
      const data = chart?.props.data;
      const series = chart?.props.series;
      assert(Array.isArray(data) && data.length === 12, "expected the available twelve-month payroll trend");
      assert(Array.isArray(series) && series.length === 3 && /costo empresa.*bruto.*neto/i.test(String(chart.props.description)), "the trend must distinguish employer cost, gross, and net payroll");
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 12, "the payroll trend needs one auditable row per month");
      assert(rows.at(-1)?.period === today.slice(0, 7), "the last data point must be the current month");
      assert(rows.every((row) => Number(row.employerCost) === Number(row.gross) + Number(row.employerTaxes)), "employer payroll cost must reconcile to gross plus employer contributions");
    },
  },
  {
    name: "monthly purchase and operating expense trend has complete source history",
    intent: "Compara la evolución mensual de compras y gastos operativos de los últimos 6 meses en líneas",
    verify(spec) {
      const plan = spec.state?.multiBusiness?.plan;
      const chart = findBlock(spec, "LineChartCard");
      const data = chart?.props.data;
      const series = chart?.props.series;
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(plan?.range && plan.range.to === today.slice(0, 7), "the range must end in the current month");
      assert(plan.range.from === (() => { const date = new Date(Date.UTC(year, month - 1 - 5, 1)); return date.toISOString().slice(0, 7); })(), "the range must cover exactly the requested six calendar months");
      assert(plan.metrics?.some((metric) => metric.source === "purchaseOrders") && plan.metrics.some((metric) => metric.source === "expenseEntries"), "both requested ERP sources must be present in the server plan");
      assert(Array.isArray(series) && series.length === 2 && Array.isArray(data) && data.length === 6, "the line chart must show two measures over six aligned months");
      assert(data.every((row) => series.every((item) => Number.isFinite(Number(row[item.key])) && Number(row[item.key]) > 0)), "each month must contain source-backed purchase and expense totals");
      assert(Array.isArray(rows) && rows.length === 12 && rows.every((row) => Number(row.value) > 0 && Number(row.records) > 0 && row.coverage === "Con registros"), "the evidence table must show positive, covered source totals for both measures in all six months");
    },
  },
  {
    name: "monthly sales lines show units and invoiced amount on separate axes",
    intent: "Gráfico de líneas por mes de ventas de este año: unidades vendidas e importe facturado, en ejes separados",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      const chart = findBlock(spec, "LineChartCard");
      const table = findBlock(spec, "DataTable");
      const root = findBlock(spec, "TableFocus");
      const rows = table?.props.data;
      assert(plan?.source === "salesLines" && plan.groupBy === "date" && plan.timeGrain === "month" && plan.view === "line", "the chart must retain monthly sales-line history for the requested year");
      assert(root?.props.title?.includes("por mes") && !root.props.title.includes("por día"), "the canvas heading must describe the same monthly grain as its chart and table");
      assert(plan.measures?.map((measure) => measure.field).join(",") === "quantity,subtotal", "both units and invoiced amount must be measures from the same sales lines");
      assert(plan.measures[0].axis === "left" && plan.measures[1].axis === "right", "the count and currency measures must use explicitly distinct axes");
      assert(chart?.props.series?.some((series) => series.key === "quantity" && series.axis === "left") && chart.props.series.some((series) => series.key === "subtotal" && series.axis === "right"), "each requested line must appear on its own labeled axis");
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.date && Number.isFinite(Number(row.quantity)) && Number.isFinite(Number(row.subtotal))), "the evidence table must reconcile each monthly point to quantity and revenue");
      assert(rows.length === month, `the simulated annual history must contain one bucket for each elapsed month (${month})`);
      assert(chart.props.data.length === rows.length, "chart and table must expose the same monthly periods");
    },
  },
  {
    name: "payroll, purchases, and sales on a comparable period",
    intent: "Gráfico mostrando nómina vs compras vs ventas",
    verify(spec) {
      const chart = findBlock(spec, "BarChartCard");
      const data = chart?.props.data;
      assert(Array.isArray(data) && data.length === 3, "expected all three requested measures in one chart");
      for (const label of ["Costo de nómina", "Compras", "Ventas"]) assert(data.some((row) => row.name === label && Number(row.value) > 0), `missing comparable measure: ${label}`);
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 3, "chart values must have an auditable basis table");
    },
  },
  {
    name: "late attendance today with employee identity",
    intent: "Tabla de empleados que llegaron tarde hoy con nombre y departamento",
    verify(spec) {
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length > 0, "expected late attendance records for today");
      assert(rows.every((row) => row.date === today && row.status === "Tardanza"), "result must contain only today's late arrivals");
      assert(rows.every((row) => row.employee && row.department), "each attendance record must identify employee and department");
    },
  },
  {
    name: "sales joined to current stock by product",
    intent: "Tabla por producto de unidades vendidas este mes y existencias actuales",
    verify(spec) {
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 0, "expected products with sales and current stock");
      assert(Array.isArray(columns) && columns.some((column) => column.key === "stockAvailable"), "the table must include the current stock snapshot");
      assert(columns.some((column) => /unidades/i.test(String(column.label))), "the table must preserve requested sales units");
      assert(rows.every((row) => row.product && Number.isFinite(Number(row.quantity)) && Number.isFinite(Number(row.stockAvailable))), "each row must identify a product and both measures");
      assert(new Set(rows.map((row) => row.product)).size === rows.length, "the product-level join must not duplicate product rows");
    },
  },
  {
    name: "Jev chooses generated recipe for a new retention explorer",
    intent: "Build a new interactive explorer to compare customer retention by signup cohort, plan, and country, with a monthly trend for each customer",
    context: { area: "retention", period: { from: "2025-10-01", to: "2026-09-30", label: "Oct 25 — Sep 26" } },
    verify(spec, events) {
      const diagnostics = events.map((event) => event.diagnostics).filter(Boolean);
      assert(diagnostics.some((item) => item.uiMemory?.decision === "generate_recipe"), "Jev must identify a genuine new interaction pattern");
      assert(diagnostics.some((item) => item.mode === "luna" && item.stopReason === "validated-generated-recipe-composition"), "the generate_recipe choice must execute Luna's generated composition path");
      assert(Array.isArray(spec.elements[spec.root]?.children) && spec.elements[spec.root].children.length > 0, "the generated view must contain rendered evidence");
      const explorer = findBlock(spec, "RetentionExplorer");
      const customers = explorer?.props.data;
      assert(Array.isArray(customers) && customers.length >= 1000, "the view must include the named customer-level population, not only an aggregate retention chart");
      assert(customers.every((customer) => customer.id && customer.name && customer.cohort && customer.plan && customer.country), "every customer must preserve identity and all three requested dimensions");
      assert(customers.every((customer) => Array.isArray(customer.history) && customer.history.length === 12 && customer.history.every((point) => point.month && (point.retained === null || typeof point.retained === "boolean"))), "each customer must retain twelve monthly, eligibility-aware trend points");
      assert(spec.elements[spec.root].children.some((id) => spec.elements[id]?.type === "RetentionExplorer"), "the generated root must actually render the retention explorer");
    },
  },
  {
    name: "Jev keeps an ordinary investigation on existing composition",
    intent: "Show me why enterprise revenue dropped this month",
    source: "suggestion",
    context: { area: "revenue", segment: "Enterprise", investigation: "enterprise_decline", period: { from: monthStart, to: monthEnd, label: today.slice(0, 7) } },
    verify(_spec, events) {
      const diagnostics = events.map((event) => event.diagnostics).filter(Boolean);
      assert(diagnostics.some((item) => item.uiMemory?.decision === "compose_existing"), "Jev must distinguish an existing composition from new UI generation");
      assert(diagnostics.some((item) => item.mode === "jev" && item.stopReason === "finish"), "compose_existing must execute Jev's existing-candidate composition path");
      assert(!diagnostics.some((item) => item.mode === "luna"), "Luna generation must not run when Jev chose existing composition");
    },
  },
  {
    name: "English overview preserves aggregate revenue, customers, and churn",
    intent: "Show a concise revenue overview with monthly recurring revenue, active customers, and churn trend",
    context: { area: "overview", period: { from: "2025-10-01", to: "2026-09-30", label: "Oct 25 — Sep 26" } },
    verify(spec) {
      const chart = findBlock(spec, "LineChartCard");
      const series = chart?.props.series;
      const data = chart?.props.data;
      assert(Array.isArray(series), "expected the requested combined time-series chart");
      assert(series.map((item) => item.key).join(",") === "revenue,customers,churn", "the graph must contain exactly recurring revenue, active customer count, and churn");
      assert(chart.props.xKey === "month" && Array.isArray(data) && data.length === 12, "the three aggregates must share the same monthly timeline");
      assert(data.every((row) => Number.isFinite(Number(row.revenue)) && Number.isFinite(Number(row.customers)) && Number.isFinite(Number(row.churn))), "each monthly point must contain all three source-backed measures");
    },
  },
  {
    name: "replenishment table filters below-minimum stock and calculates shortage",
    intent: "Tabla de productos que necesitan reposición: SKU, producto, almacén, unidades actuales y unidades faltantes para llegar al mínimo",
    verify(spec) {
      assert(spec.state?.erp?.collection === "stock" && spec.state?.erp?.mode === "low", "the request must select below-minimum inventory, not the full catalog");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => Number(row.available) < Number(row.minimum)), "every row must actually need replenishment");
      assert(Array.isArray(columns) && columns.some((column) => column.key === "missingUnits"), "the table must expose missing units");
      assert(rows.every((row) => row.id && row.product && row.warehouse && Number(row.missingUnits) === Number(row.minimum) - Number(row.available)), "each row must identify SKU, product, warehouse, and exact shortage");
    },
  },
  {
    name: "unbounded credit-note ranking retains every customer and unconsumed balance",
    intent: "¿Cuánto de las notas de crédito emitidas a cada cliente sigue sin consumirse, ordenado de mayor a menor?",
    verify(spec) {
      const plan = spec.state?.business?.plan;
      assert(plan?.source === "creditNotes" && plan.groupBy === "customer" && plan.limit === 30, "the plan must rank customer balances without inventing a one-row limit");
      assert(plan.measures?.some((measure) => measure.field === "remainingAmount") && plan.orderBy?.field === "remainingAmount" && plan.orderBy.direction === "desc", "the ranked measure must be unconsumed credit, descending");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      assert(Array.isArray(rows) && rows.length > 1 && rows.every((row) => row.customer && Number.isFinite(Number(row.remainingAmount))), "the answer must identify and quantify more than one customer");
      assert(rows.map((row) => Number(row.remainingAmount)).join(",") === [...rows].map((row) => Number(row.remainingAmount)).sort((a, b) => b - a).join(","), "customer balances must be ordered from largest to smallest");
    },
  },
  {
    name: "absence request is not silently answered with tardiness-only data",
    intent: "Muéstrame ausencias y tardanzas por empleado esta semana, no como resumen, necesito los nombres",
    verify(spec, events) {
      const diagnostics = events.map((event) => event.diagnostics).filter(Boolean);
      assert(diagnostics.some((item) => item.stopReason === "request-not-answerable"), "the app must mark absent attendance data as unanswerable");
      const finding = findBlock(spec, "FindingCard");
      assert(/ausencias/i.test(String(finding?.props.body)) && /calendario laboral/i.test(String(finding?.props.body)), "the explanation must say what source is missing");
      assert(!findBlock(spec, "DataTable"), "do not present tardiness-only rows as an answer to absences plus tardiness");
    },
  },
  {
    name: "absenteeism rate is rejected without scheduled-work denominator",
    intent: "Tasa de ausentismo por departamento durante esta semana",
    verify(spec, events) {
      const diagnostics = events.map((event) => event.diagnostics).filter(Boolean);
      assert(diagnostics.some((item) => item.stopReason === "request-not-answerable"), "the app must reject a rate without absence and scheduled-work data");
      const finding = findBlock(spec, "FindingCard");
      assert(/ausencias/i.test(String(finding?.props.body)) && /jornadas u horas programadas/i.test(String(finding?.props.body)), "explain that a work schedule is required for the denominator");
      assert(!findBlock(spec, "DataTable"), "do not substitute attendance punctuality as an absenteeism rate");
    },
  },
  {
    name: "overdue supplier invoices include per-invoice days past due",
    intent: "Lista cada factura de proveedor que está vencida, con su fecha de vencimiento, monto y días de atraso",
    verify(spec) {
      const erp = spec.state?.erp;
      assert(erp?.collection === "vendorBills" && erp.mode === "overdue", "the view must use supplier bills and the overdue filter");
      const table = findBlock(spec, "DataTable");
      const rows = table?.props.data;
      const columns = table?.props.columns;
      assert(Array.isArray(rows) && rows.length > 0 && rows.every((row) => row.id && row.supplier && row.status === "Pendiente" && row.due < today && Number(row.amount) > 0), "every overdue bill must remain individually identified and open");
      assert(Array.isArray(columns) && columns.some((column) => /d[ií]as de atraso/i.test(String(column.label))), "the table must include the requested derived aging column");
      assert(rows.every((row) => Number(row.daysPastDue) > 0), "each overdue invoice must show positive days past due");
    },
  },
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertClose(actual, expected, message, tolerance = 0.02) {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${message}: got ${actual}, expected ${expected}`);
}

function findBlock(spec, type, predicate = () => true) {
  return Object.values(spec?.elements ?? {}).find((block) => block.type === type && predicate(block));
}

async function runScenario(scenario) {
  const waitMs = Math.max(0, lastRequestAt + minimumRequestIntervalMs - Date.now());
  if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs));
  lastRequestAt = Date.now();
  const response = await fetch(`${baseUrl}/api/compose`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ intent: scenario.intent, source: scenario.source ?? "text", context: scenario.context ?? context }),
    signal: AbortSignal.timeout(50_000),
  });
  const body = await response.text();
  assert(response.ok, `${scenario.name}: API returned HTTP ${response.status}: ${body.slice(0, 300)}`);
  const events = body.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const complete = events.findLast((event) => event.type === "complete");
  assert(complete?.spec?.elements, `${scenario.name}: no completed dashboard spec returned`);
  try {
    scenario.verify(complete.spec, events);
  } catch (error) {
    const summary = Object.values(complete.spec.elements).map((block) => {
      const rows = block.props?.data;
      const columns = block.props?.columns;
      return { type: block.type, title: block.props?.title, message: String(block.props?.body ?? block.props?.description ?? "").slice(0, 180) || undefined, rowCount: Array.isArray(rows) ? rows.length : undefined, columnLabels: Array.isArray(columns) ? columns.map((column) => column.label) : undefined };
    });
    const diagnostics = events.filter((event) => event.diagnostics).map((event) => event.diagnostics);
    throw new Error(`${error instanceof Error ? error.message : String(error)}; returned blocks: ${JSON.stringify(summary)}; planner diagnostics: ${JSON.stringify(diagnostics)}`);
  }
  return complete.spec;
}

const selectedScenarios = scenarios.filter((scenario) => !scenarioFilter || scenario.name.toLowerCase().includes(scenarioFilter));
assert(selectedScenarios.length > 0, `no eval scenario matches filter: ${scenarioFilter}`);
console.log(`Production ERP fidelity evals: ${baseUrl} (${today})${scenarioFilter ? ` · filter=${scenarioFilter}` : ""}`);
let failures = 0;
for (const scenario of selectedScenarios) {
  try {
    await runScenario(scenario);
    console.log(`PASS ${scenario.name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${scenario.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
console.log(`${selectedScenarios.length - failures}/${selectedScenarios.length} scenarios passed`);
if (failures) process.exitCode = 1;
