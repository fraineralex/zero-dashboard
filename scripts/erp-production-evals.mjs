const baseUrl = (process.argv[2] ?? "https://zero-dashboard-m1cm.vercel.app").replace(/\/$/, "");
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

const scenarios = [
  {
    name: "mixed expense and payroll category pie",
    intent: "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc",
    verify(spec) {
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
    name: "latest 10 customer invoices with identities and amounts",
    intent: "Muéstrame los 10 últimos usuarios que facturaron con sus nombres y monto",
    verify(spec) {
      const rows = findBlock(spec, "DataTable")?.props.data;
      assert(Array.isArray(rows) && rows.length === 10, "expected exactly 10 latest invoice records");
      assert(rows.every((row) => row.customer && Number.isFinite(Number(row.amount))), "each invoice must identify its customer and amount");
      assert(rows.every((row) => row.id), "each invoice row must preserve its invoice identity");
      for (let index = 1; index < rows.length; index++) assert(String(rows[index - 1].date) >= String(rows[index].date), "invoices must be newest first");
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
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertClose(actual, expected, message, tolerance = 0.02) {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${message}: got ${actual}, expected ${expected}`);
}

function findBlock(spec, type) {
  return Object.values(spec?.elements ?? {}).find((block) => block.type === type);
}

async function runScenario(scenario) {
  const response = await fetch(`${baseUrl}/api/compose`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ intent: scenario.intent, source: "text", context }),
    signal: AbortSignal.timeout(50_000),
  });
  const body = await response.text();
  assert(response.ok, `${scenario.name}: API returned HTTP ${response.status}: ${body.slice(0, 300)}`);
  const events = body.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const complete = events.findLast((event) => event.type === "complete");
  assert(complete?.spec?.elements, `${scenario.name}: no completed dashboard spec returned`);
  scenario.verify(complete.spec);
  return complete.spec;
}

console.log(`Production ERP fidelity evals: ${baseUrl} (${today})`);
let failures = 0;
for (const scenario of scenarios) {
  try {
    await runScenario(scenario);
    console.log(`PASS ${scenario.name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${scenario.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
console.log(`${scenarios.length - failures}/${scenarios.length} scenarios passed`);
if (failures) process.exitCode = 1;
