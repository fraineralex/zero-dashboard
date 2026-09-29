/** Fictional Dominican company dataset. Replace this provider with authenticated ERP API adapters. */
export type ErpRecord = Record<string, string | number>;
export type ErpCollection = "purchaseOrders" | "purchaseLines" | "salesOrders" | "salesLines" | "vendorBills" | "customerInvoices" | "creditNotes" | "posTickets" | "expenseEntries" | "journalEntries" | "stock" | "payroll" | "payrollRuns" | "payrollCostLines" | "payrollCostAllocations" | "payrollTaxPayments" | "attendance";

export interface ErpReadProvider {
  list(collection: ErpCollection): readonly ErpRecord[];
}

const suppliers = ["Distribuidora Cibao SRL", "Ferretería Nacional", "Empaques del Caribe", "TecnoSupply RD", "Alimentos del Norte", "Plásticos del Este", "Logística Quisqueya", "Soluciones Eléctricas", "Papelera Dominicana", "Insumos Industriales RD", "Grupo Antillas", "Comercial Duarte"];
const customers = ["Supermercados Colonial", "Farmacia Popular", "Grupo Turístico Bávaro", "Mercado Central SD", "Clínica del Este", "Hoteles Coral", "Ferretería del Norte", "Almacenes Duarte", "Comercial Ozama", "Distribuidora Vega", "Restaurante La Ceiba", "Servicios Quisqueya"];
const employees = ["Ana Martínez", "José Rodríguez", "María Pérez", "Carlos Fernández", "Laura Gómez", "Pedro Sánchez", "Isabel Jiménez", "Miguel Torres", "Sofía Castillo", "Daniel Ramírez", "Camila Reyes", "Andrés Núñez"];
const salespeople = [employees[0], employees[4], employees[8]];
const products = ["Café tostado 1 kg", "Arroz premium 25 lb", "Aceite vegetal 1 gal", "Leche UHT 1 L", "Papel higiénico 12 u", "Detergente 2 kg", "Harina de trigo 5 lb", "Agua mineral 500 ml", "Azúcar crema 5 lb", "Servilletas 200 u", "Habichuelas rojas 1 lb", "Jugo natural 1 L"];
export const demoToday = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const demoYear = demoToday.slice(0, 4);
const currentMonth = demoToday.slice(0, 7);
const shiftDate = (value: string, days: number) => new Date(Date.parse(`${value}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export function demoDateForIndex(index: number, today = demoToday): string {
  const day = Math.max(1, Number(today.slice(-2)) - 5 - index);
  return `${today.slice(0, 7)}-${String(day).padStart(2, "0")}`;
}
const date = (index: number) => demoDateForIndex(index);
const noteDate = (daysBefore: number) => shiftDate(demoToday, -daysBefore);
const shiftMonth = (month: string, offset: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + offset, 1)).toISOString().slice(0, 7);
export const demoMonthLabel = (month = currentMonth) => new Intl.DateTimeFormat("es-DO", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`)).replace(" de ", " ").replace(/^./, (letter) => letter.toUpperCase());
export function demoRollingMonths(month = currentMonth, count = 12) {
  return Array.from({ length: count }, (_, index) => {
    const period = shiftMonth(month, index - count + 1);
    return { period, label: new Intl.DateTimeFormat("es-DO", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${period}-01T00:00:00Z`)) };
  });
}
const attendanceDate = (daysBefore: number) => new Date(Date.parse(`${demoToday}T12:00:00Z`) - daysBefore * 86_400_000).toISOString().slice(0, 10);
const currentSalesOrders = customers.map((customer, index) => ({ id: `SO-${demoYear}-${String(291 - index).padStart(4, "0")}`, date: date(index), customer, salesperson: salespeople[index % salespeople.length], items: 2 + index % 8, amount: 32600 + (11 - index) * 10850, status: ["Por facturar", "Confirmada", "Entregada"][index % 3] }));
/** Historical orders are synthetic demo fixtures so annual questions have real monthly buckets, not a fabricated chart fallback. */
const historicalSalesOrders = demoRollingMonths(currentMonth, 12).slice(0, -1).flatMap(({ period }, monthIndex) => customers.map((customer, customerIndex) => {
  const day = 4 + (customerIndex * 3) % 20;
  const monthlyTrend = 0.68 + monthIndex * 0.032;
  const baseline = 32600 + (11 - customerIndex) * 8500;
  return {
    id: `SO-${period.replace("-", "")}-${String(customerIndex + 1).padStart(3, "0")}`,
    date: `${period}-${String(day).padStart(2, "0")}`,
    customer,
    salesperson: salespeople[customerIndex % salespeople.length],
    items: 2 + customerIndex % 8,
    amount: Math.round(baseline * monthlyTrend),
    status: ["Por facturar", "Confirmada", "Entregada"][customerIndex % 3],
  };
}));
const salesOrders = [...currentSalesOrders, ...historicalSalesOrders];
const payroll = employees.map((employee, index) => ({ id: `EMP-${String(101 + index)}`, employee, department: ["Ventas", "Compras", "Contabilidad", "Almacén"][index % 4], gross: 42000 + (11 - index) * 2850, deductions: 3800 + index * 270, net: 38200 + (11 - index) * 2850 - index * 270, status: "Calculada" }));
const payrollGross = payroll.reduce((sum, row) => sum + row.gross, 0);
const payrollNet = payroll.reduce((sum, row) => sum + row.net, 0);
const periods = demoRollingMonths();
const payrollRuns = periods.map(({ period, label }, index) => {
  const gross = payrollGross - (11 - index) * 6200;
  const net = payrollNet - (11 - index) * 5400;
  const tssEmployer = 68000 + index * 750;
  const infotepEmployer = 6300 + index * 70;
  return { id: `PAY-${period}`, period, month: label, gross, net, tssEmployer, infotepEmployer, employerTaxes: tssEmployer + infotepEmployer, employerCost: gross + tssEmployer + infotepEmployer, status: "Cerrada" };
});
const payrollTaxPayments = payrollRuns.flatMap((run) => [
  { id: `TSS-${run.period}`, period: run.period, date: `${run.period}-20`, type: "TSS patronal", amount: run.tssEmployer, status: "Pagado" },
  { id: `INF-${run.period}`, period: run.period, date: `${run.period}-21`, type: "INFOTEP patronal", amount: run.infotepEmployer, status: "Pagado" },
]);
/** Additive company-cost components: gross pay plus employer contributions, never employee withholdings. */
const payrollCostLines = payrollRuns.flatMap((run) => {
  const commission = Math.round(run.gross * 0.1);
  const overtime = Math.round(run.gross * 0.04);
  return [
    { category: "Salario base", amount: run.gross - commission - overtime, basis: "Remuneración bruta" },
    { category: "Comisiones", amount: commission, basis: "Remuneración bruta" },
    { category: "Horas extra", amount: overtime, basis: "Remuneración bruta" },
    { category: "TSS patronal", amount: run.tssEmployer, basis: "Aporte empresa" },
    { category: "INFOTEP patronal", amount: run.infotepEmployer, basis: "Aporte empresa" },
  ].map((line, index) => ({ id: `${run.id}-C${index + 1}`, period: run.period, ...line }));
});
/** Fictional cost-center allocation. Each month's category totals reconcile with payrollCostLines. */
const payrollCostAllocations = payrollCostLines.flatMap((line) => {
  const departments = [...new Set(payroll.map((employee) => employee.department))];
  let allocated = 0;
  return departments.map((department, index) => {
    const departmentGross = payroll.filter((employee) => employee.department === department).reduce((total, employee) => total + employee.gross, 0);
    const amount = index === departments.length - 1 ? line.amount - allocated : Math.round(line.amount * departmentGross / payrollGross);
    allocated += amount;
    return { id: `${line.id}-D${index + 1}`, period: line.period, department, category: line.category, amount, basis: line.basis, allocationBasis: "Muestra simulada · proporcional al salario bruto" };
  });
});
const salesLines = salesOrders.flatMap((order, orderIndex) => {
  const base = Math.floor(order.amount / order.items);
  return Array.from({ length: order.items }, (_, lineIndex) => {
    const productIndex = (orderIndex * 3 + lineIndex * 5) % products.length;
    const quantity = 2 + ((orderIndex + lineIndex * 3) % 11);
    const subtotal = lineIndex === order.items - 1 ? order.amount - base * (order.items - 1) : base;
    // Fictional historical cost snapshot, stored on the sale, not joined to current stock.
    const unitCostAtSale = 90 + productIndex * 40 + orderIndex % 3 * 5;
    const costOfSales = quantity * unitCostAtSale;
    return { id: `${order.id}-L${lineIndex + 1}`, orderId: order.id, date: order.date, customer: order.customer, salesperson: order.salesperson, productId: `SKU-${3201 + productIndex}`, product: products[productIndex], quantity, subtotal, unitCostAtSale, costOfSales, grossProfit: subtotal - costOfSales };
  });
});
const currentPurchaseOrders = suppliers.map((supplier, index) => ({ id: `PO-${demoYear}-${String(147 - index).padStart(4, "0")}`, date: date(index), supplier, items: 3 + index % 6, amount: 45800 + (11 - index) * 7190, status: ["Por aprobar", "Confirmada", "Recibida", "En tránsito"][index % 4] }));
/** Synthetic transactional history makes cross-module monthly trends useful and auditable in the demo. */
const historicalPurchaseOrders = demoRollingMonths(currentMonth, 12).slice(0, -1).flatMap(({ period }, monthIndex) => suppliers.map((supplier, supplierIndex) => ({
  id: `PO-${period.replace("-", "")}-${String(supplierIndex + 1).padStart(3, "0")}`,
  date: `${period}-${String(5 + (supplierIndex * 2) % 20).padStart(2, "0")}`,
  supplier,
  items: 3 + supplierIndex % 6,
  amount: Math.round((45800 + (11 - supplierIndex) * 7190) * (0.72 + monthIndex * 0.026)),
  status: ["Por aprobar", "Confirmada", "Recibida", "En tránsito"][supplierIndex % 4],
})));
const purchaseOrders = [...currentPurchaseOrders, ...historicalPurchaseOrders];
/** Purchase-order lines retain product and supplier identity; line subtotals reconcile exactly to each order. */
const purchaseLines = purchaseOrders.flatMap((order, orderIndex) => {
  let allocatedCents = 0;
  return Array.from({ length: Number(order.items) }, (_, lineIndex) => {
    const productIndex = (orderIndex * 7 + lineIndex * 5) % products.length;
    const quantity = lineIndex === Number(order.items) - 1 ? 1 : 1 + ((orderIndex + lineIndex * 3) % 5);
    const remainingLines = Number(order.items) - lineIndex;
    const remainingCents = Number(order.amount) * 100 - allocatedCents;
    const lineCents = lineIndex === Number(order.items) - 1
      ? remainingCents
      : Math.round(remainingCents / remainingLines / quantity) * quantity;
    allocatedCents += lineCents;
    const unitPrice = lineIndex === Number(order.items) - 1 ? lineCents / 100 : lineCents / quantity / 100;
    return {
      id: `${order.id}-L${lineIndex + 1}`,
      purchaseOrderId: order.id,
      date: order.date,
      supplier: order.supplier,
      productId: `SKU-${3201 + productIndex}`,
      product: products[productIndex],
      quantity,
      unitPrice,
      subtotal: lineCents / 100,
    };
  });
});
const expenseDefinitions = [
  { category: "Alquiler", description: "Local comercial", amount: 12500 },
  { category: "Servicios", description: "Electricidad", amount: 14250 },
  { category: "Logística", description: "Transporte", amount: 16000 },
  { category: "Marketing", description: "Campaña digital", amount: 17750 },
  { category: "Mantenimiento", description: "Equipos", amount: 19500 },
  { category: "Servicios", description: "Internet", amount: 21250 },
  { category: "Logística", description: "Entregas", amount: 23000 },
  { category: "Alquiler", description: "Almacén", amount: 24750 },
];
const currentExpenseEntries = expenseDefinitions.map((expense, index) => ({
  id: `EXP-${demoYear}-${String(81 - index).padStart(4, "0")}`,
  date: date(index),
  ...expense,
  status: "Registrado",
}));
const historicalExpenseEntries = demoRollingMonths(currentMonth, 12).slice(0, -1).flatMap(({ period }, monthIndex) => expenseDefinitions.map((expense, expenseIndex) => ({
  id: `EXP-${period.replace("-", "")}-${String(expenseIndex + 1).padStart(3, "0")}`,
  date: `${period}-${String(4 + (expenseIndex * 3) % 22).padStart(2, "0")}`,
  ...expense,
  amount: Math.round(expense.amount * (0.74 + monthIndex * 0.024)),
  status: "Registrado",
})));
const expenseEntries = [...currentExpenseEntries, ...historicalExpenseEntries];

/** Sample POS tickets, deliberately separate from quotations/orders and recurring revenue. */
export const demoPosTickets = Array.from({ length: 12 }, (_, index) => ({
  id: `POS-${demoYear}-${String(912 - index).padStart(4, "0")}`,
  date: date(index),
  register: ["Caja principal", "Caja tienda", "Caja sucursal"][index % 3],
  cashier: ["Ana Martínez", "Laura Gómez", "Sofía Castillo"][(index % 3 + Math.floor(index / 3)) % 3],
  paymentMethod: ["Tarjeta", "Efectivo", "Transferencia"][(index + Math.floor(index / 3)) % 3],
  items: 1 + index % 5,
  amount: 1840 + (11 - index) * 415 + (index % 3) * 230,
  status: "Pagado",
}));

/** Live-looking demo receipts; timestamps are simulated, never presented as real transactions. */
function currentPosTickets(): ErpRecord[] {
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const minutesSinceMidnight = Number(today.slice(11, 13)) * 60 + Number(today.slice(14, 16));
  return demoPosTickets.map((ticket, index) => {
    if (index >= 4) return ticket;
    // At local midnight, don't push every simulated "live" sale into yesterday.
    const minutesAgo = Math.min([5, 15, 27, 40][index], minutesSinceMidnight);
    const instant = new Date(now - minutesAgo * 60_000);
    const local = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instant);
    return { ...ticket, date: local.slice(0, 10), soldAt: instant.toISOString(), soldAtLocal: local.slice(11) };
  });
}

const data: Record<ErpCollection, ErpRecord[]> = {
  purchaseOrders,
  purchaseLines,
  salesOrders,
  salesLines,
  vendorBills: suppliers.map((supplier, index) => {
    const status = index % 3 === 0 ? "Pagada" : "Pendiente";
    const overdue = status === "Pendiente" && index % 3 === 1;
    const due = overdue ? shiftDate(demoToday, -(index + 1)) : status === "Pagada" ? shiftDate(demoToday, -(index + 2)) : shiftDate(demoToday, 9 + index);
    return { id: `BILL-${demoYear}-${String(88 - index).padStart(4, "0")}`, date: overdue ? shiftDate(due, -1) : date(index), supplier, due, amount: 29400 + (11 - index) * 6410, status };
  }),
  customerInvoices: [
    ...customers.map((customer, index) => {
      const status = index % 4 === 0 ? "Pagada" : "Por cobrar";
      const overdue = status === "Por cobrar" && index % 4 === 1;
      const due = overdue ? shiftDate(demoToday, -(index + 1)) : status === "Pagada" ? shiftDate(demoToday, -(index + 2)) : shiftDate(demoToday, 9 + index);
      return { id: `INV-${demoYear}-${String(327 - index).padStart(4, "0")}`, date: overdue ? shiftDate(due, -1) : date(index), customer, due, amount: 36500 + (11 - index) * 8840, status };
    }),
    ...customers.slice(0, 5).map((customer, index) => ({ id: `INV-DEMO-TODAY-${index + 1}`, date: demoToday, customer, due: demoToday, amount: 18450 + index * 7120, status: "Por cobrar" })),
  ],
  creditNotes: [
    { id: "NC-DEMO-001", date: noteDate(3), customer: customers[0], invoiceId: `INV-${demoYear}-0327`, amount: 18000, appliedAmount: 18000, remainingAmount: 0, status: "Aplicada" },
    { id: "NC-DEMO-002", date: noteDate(2), customer: customers[1], invoiceId: `INV-${demoYear}-0326`, amount: 12500, appliedAmount: 8000, remainingAmount: 4500, status: "Parcial" },
    { id: "NC-DEMO-003", date: noteDate(1), customer: customers[2], invoiceId: `INV-${demoYear}-0325`, amount: 9600, appliedAmount: 0, remainingAmount: 9600, status: "Disponible" },
    { id: "NC-DEMO-004", date: noteDate(0), customer: customers[3], invoiceId: `INV-${demoYear}-0324`, amount: 7100, appliedAmount: 7100, remainingAmount: 0, status: "Aplicada" },
  ],
  posTickets: demoPosTickets,
  expenseEntries,
  journalEntries: Array.from({ length: 12 }, (_, index) => {
    const group = Math.floor(index / 2);
    const customerSide = group < 3;
    const sourceIndex = customerSide ? group : group - 3;
    const amount = customerSide ? 36500 + (11 - sourceIndex) * 8840 : 29400 + (11 - sourceIndex) * 6410;
    return { id: `JE-${demoYear}-${String(441 - index).padStart(4, "0")}`, date: date(group), reference: `${customerSide ? "INV" : "BILL"}-${demoYear}-${String((customerSide ? 327 : 88) - sourceIndex).padStart(4, "0")}`, account: customerSide ? index % 2 === 0 ? "Cuentas por cobrar" : "Ingresos por ventas" : index % 2 === 0 ? "Compras de inventario" : "Cuentas por pagar", debit: index % 2 === 0 ? amount : 0, credit: index % 2 === 1 ? amount : 0 };
  }),
  stock: products.map((product, index) => { const available = [4, 0, 11, 16, 20, 8, 3, 0, 14, 6, 18, 9][index]; return { id: `SKU-${String(3201 + index)}`, product, warehouse: index % 2 ? "Santiago" : "Santo Domingo", available, minimum: 12, unitCost: 95 + index * 42, status: available === 0 ? "Sin stock" : available < 12 ? "Reponer" : "Disponible" }; }),
  payroll,
  payrollRuns,
  payrollCostLines,
  payrollCostAllocations,
  payrollTaxPayments,
  attendance: employees.map((employee, index) => ({ id: `ATT-${String(901 + index)}`, date: attendanceDate(index), employee, department: ["Ventas", "Compras", "Contabilidad", "Almacén"][index % 4], checkIn: index % 4 === 0 ? "08:18" : "07:58", checkOut: "17:02", status: index % 4 === 0 ? "Tardanza" : "A tiempo" })),
};

export const demoErpProvider: ErpReadProvider = { list: (collection) => collection === "posTickets" ? currentPosTickets() : data[collection] };
