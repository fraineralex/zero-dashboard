import type { ErpCollection } from "@/lib/erp/demo";

export type ErpTableColumn = { key: string; label: string; format?: string };

export const erpTableColumns: Record<ErpCollection, ErpTableColumn[]> = {
  purchaseOrders: [{ key: "id", label: "Orden" }, { key: "date", label: "Fecha" }, { key: "supplier", label: "Proveedor" }, { key: "items", label: "Ítems" }, { key: "amount", label: "Total", format: "dop" }, { key: "status", label: "Estado" }],
  purchaseLines: [{ key: "date", label: "Fecha" }, { key: "purchaseOrderId", label: "Orden de compra" }, { key: "productId", label: "SKU" }, { key: "product", label: "Producto" }, { key: "supplier", label: "Proveedor" }, { key: "quantity", label: "Cantidad" }, { key: "unitPrice", label: "Costo unitario", format: "dop" }, { key: "subtotal", label: "Subtotal", format: "dop" }],
  salesOrders: [{ key: "id", label: "Orden" }, { key: "date", label: "Fecha" }, { key: "customer", label: "Cliente" }, { key: "items", label: "Ítems" }, { key: "amount", label: "Total", format: "dop" }, { key: "status", label: "Estado" }],
  salesLines: [{ key: "product", label: "Producto" }, { key: "quantity", label: "Unidades" }, { key: "subtotal", label: "Venta", format: "dop" }, { key: "orderId", label: "Orden" }],
  vendorBills: [{ key: "id", label: "Factura" }, { key: "supplier", label: "Proveedor" }, { key: "date", label: "Emisión" }, { key: "due", label: "Vencimiento" }, { key: "amount", label: "Importe", format: "dop" }, { key: "status", label: "Estado" }],
  customerInvoices: [{ key: "id", label: "Factura" }, { key: "customer", label: "Cliente" }, { key: "date", label: "Emisión" }, { key: "due", label: "Vencimiento" }, { key: "amount", label: "Importe", format: "dop" }, { key: "status", label: "Estado" }],
  creditNotes: [{ key: "id", label: "Nota" }, { key: "date", label: "Fecha" }, { key: "customer", label: "Cliente" }, { key: "amount", label: "Emitido", format: "dop" }, { key: "appliedAmount", label: "Aplicado", format: "dop" }, { key: "remainingAmount", label: "Disponible", format: "dop" }],
  posTickets: [{ key: "id", label: "Ticket" }, { key: "date", label: "Fecha" }, { key: "cashier", label: "Cajera" }, { key: "register", label: "Caja" }, { key: "paymentMethod", label: "Pago" }, { key: "amount", label: "Cobrado", format: "dop" }],
  expenseEntries: [{ key: "id", label: "Registro" }, { key: "date", label: "Fecha" }, { key: "category", label: "Categoría" }, { key: "description", label: "Concepto" }, { key: "amount", label: "Importe", format: "dop" }],
  journalEntries: [{ key: "id", label: "Asiento" }, { key: "date", label: "Fecha" }, { key: "reference", label: "Referencia" }, { key: "account", label: "Cuenta" }, { key: "debit", label: "Débito", format: "dop" }, { key: "credit", label: "Crédito", format: "dop" }],
  stock: [{ key: "id", label: "SKU" }, { key: "product", label: "Producto" }, { key: "warehouse", label: "Almacén" }, { key: "available", label: "Disponible" }, { key: "minimum", label: "Mínimo" }, { key: "status", label: "Estado" }],
  payroll: [{ key: "id", label: "Empleado" }, { key: "employee", label: "Nombre" }, { key: "department", label: "Departamento" }, { key: "gross", label: "Bruto", format: "dop" }, { key: "deductions", label: "Descuentos", format: "dop" }, { key: "net", label: "Neto", format: "dop" }],
  payrollRuns: [{ key: "period", label: "Mes" }, { key: "gross", label: "Bruto", format: "dop" }, { key: "net", label: "Neto", format: "dop" }, { key: "employerTaxes", label: "Aportes empresa", format: "dop" }, { key: "employerCost", label: "Costo total", format: "dop" }],
  payrollCostLines: [{ key: "period", label: "Mes" }, { key: "category", label: "Categoría" }, { key: "basis", label: "Base" }, { key: "amount", label: "Costo", format: "dop" }],
  payrollCostAllocations: [{ key: "period", label: "Mes" }, { key: "department", label: "Departamento" }, { key: "category", label: "Categoría" }, { key: "allocationBasis", label: "Asignación" }, { key: "amount", label: "Costo", format: "dop" }],
  payrollTaxPayments: [{ key: "id", label: "Pago" }, { key: "date", label: "Fecha" }, { key: "type", label: "Concepto" }, { key: "amount", label: "Pagado", format: "dop" }, { key: "status", label: "Estado" }],
  attendance: [{ key: "date", label: "Fecha" }, { key: "employee", label: "Empleado" }, { key: "department", label: "Departamento" }, { key: "checkIn", label: "Entrada" }, { key: "checkOut", label: "Salida" }, { key: "status", label: "Estado" }],
};

export const erpCollectionLabels: Record<ErpCollection, string> = {
  purchaseOrders: "órdenes de compra a proveedores",
  purchaseLines: "líneas de compra",
  salesOrders: "órdenes de venta",
  salesLines: "líneas de venta",
  vendorBills: "facturas de proveedores",
  customerInvoices: "facturas de clientes",
  creditNotes: "notas de crédito",
  posTickets: "tickets POS",
  expenseEntries: "gastos registrados",
  journalEntries: "asientos contables",
  stock: "productos en inventario",
  payroll: "registros de nómina",
  payrollRuns: "nóminas mensuales",
  payrollCostLines: "componentes del costo de nómina",
  payrollCostAllocations: "costos de nómina por departamento",
  payrollTaxPayments: "pagos patronales",
  attendance: "registros de asistencia",
};

export function allErpPresentationStrings(): string[] {
  const columnLabels = Object.values(erpTableColumns).flatMap((columns) => columns.map((column) => column.label));
  const collectionLabels = Object.values(erpCollectionLabels);
  const capitalizedCollections = collectionLabels.map((label) => label[0].toUpperCase() + label.slice(1));
  return [...new Set([...columnLabels, ...collectionLabels, ...capitalizedCollections])];
}