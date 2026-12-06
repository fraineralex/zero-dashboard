import { describe, expect, it } from "vitest";
import { businessSources, discoverBusinessSources, isAttendanceAbsenceQuestion, isLateArrivalQuestion, isMonthlyPayrollDepartmentQuestion, isPayrollCostBreakdownQuestion, looksLikeBusinessQuestion, payrollCostDetailCategory, requestedBusinessDimensions, requestedPayrollComponentCategories } from "@/lib/erp/source-discovery";

describe("semantic ERP source discovery", () => {
  it("separates payroll cost components from general operating expenses", () => {
    const intent = "grafico de tarta que distribuya las categorias de gastos e nominas. sario, comisiones, horas extra, impuestos, etc";
    expect(isPayrollCostBreakdownQuestion(intent)).toBe(true);
    expect(discoverBusinessSources(intent)).toEqual(["payrollCostLines"]);
    expect(isPayrollCostBreakdownQuestion("Gráfico de tarta de gastos por categoría")).toBe(false);
    expect(discoverBusinessSources("Gráfico de tarta de gastos por categoría")).toEqual(["expenseEntries"]);
  });
  it("recognizes salary component mixes even without the word payroll", () => {
    const intent = "¿Qué porcentaje del gasto total corresponde a salarios, comisiones, horas extra e impuestos patronales?";
    expect(isPayrollCostBreakdownQuestion(intent)).toBe(true);
    expect(discoverBusinessSources(intent)).toContain("payrollCostLines");
  });
  it("resolves an explicitly named payroll component from the source category catalog", () => {
    const categories = ["Bono extraordinario", "Seguro complementario"];
    const intent = "¿Cuánto pagamos de bono extraordinario de nómina este mes?";
    expect(payrollCostDetailCategory(intent, categories)).toBe("Bono extraordinario");
    expect(discoverBusinessSources(intent, categories)).toEqual(["payrollCostLines"]);
    expect(payrollCostDetailCategory("¿Cuánto pagamos en nómina este mes?", categories)).toBeNull();
    expect(payrollCostDetailCategory("Comisiones y bono extraordinario de nómina", categories)).toBeNull();
  });
  it("routes explicit TSS and INFOTEP payments to paid records only", () => {
    const intent = "Gráfico de líneas de pagos de TSS e INFOTEP patronales mes a mes durante los últimos 12 meses";
    expect(discoverBusinessSources(intent)).toEqual(["payrollTaxPayments"]);
    expect(requestedBusinessDimensions(intent)).toEqual(["type", "period"]);
  });
  it("extracts both dimensions named as matrix rows and columns", () => {
    const intent = "Tabla dinámica de órdenes de compra de este mes, proveedores como filas y estado de la orden como columnas, usando el importe";
    expect(requestedBusinessDimensions(intent)).toEqual(["supplier", "status"]);
    expect(discoverBusinessSources(intent)).toEqual(["purchaseOrders"]);
  });
  it("distinguishes purchase line items from purchase orders", () => {
    const intent = "Muestrame las últimas 10 líneas de compra con nombre del producto, proveedor, cantidad y costo unitario";
    expect(discoverBusinessSources(intent)).toEqual(["purchaseLines"]);
    expect(discoverBusinessSources("Últimas 10 órdenes de compra a proveedores")).toEqual(["purchaseOrders"]);
    expect(discoverBusinessSources("Gráfico de líneas de compras por semana y proveedor")).toContain("purchaseOrders");
    expect(requestedBusinessDimensions(intent)).toEqual(["product", "supplier"]);
  });
  it("preserves the requested order of product and warehouse dimensions", () => {
    expect(requestedBusinessDimensions("Tabla de inventario por producto y almacén con disponible y stock mínimo")).toEqual(["product", "warehouse"]);
  });
  it("recognizes account as the requested journal-entry dimension", () => {
    const intent = "Asientos contables de este mes por cuenta con débito y crédito";
    expect(requestedBusinessDimensions(intent)).toEqual(["account"]);
    expect(discoverBusinessSources(intent)).toEqual(["journalEntries"]);
  });
  it("routes balance-of-trial wording to journal movements rather than a generic statement", () => {
    const intent = "Balance de comprobación por cuenta de este mes con saldos deudores y acreedores";
    expect(discoverBusinessSources(intent)).toEqual(["journalEntries"]);
    expect(requestedBusinessDimensions(intent)).toEqual(["account"]);
  });
  it("extracts only the payroll components explicitly requested for a departmental table", () => {
    expect(requestedPayrollComponentCategories("Tabla con salario base, comisiones y horas extra por departamento para septiembre de 2026")).toEqual(["Salario base", "Comisiones", "Horas extra"]);
    expect(requestedPayrollComponentCategories("Impuestos patronales de nómina por departamento")).toEqual(["TSS patronal", "INFOTEP patronal"]);
    expect(requestedPayrollComponentCategories("Salario base, comisiones, horas extra e impuestos patronales")).toEqual(["Salario base", "Comisiones", "Horas extra", "TSS patronal", "INFOTEP patronal"]);
  });
  it("treats remuneration and partidas as payroll cost-category language", () => {
    const intent = "Gráfico circular con el reparto por partidas de remuneraciones: salario, comisiones, horas extra e impuestos patronales";
    expect(isPayrollCostBreakdownQuestion(intent)).toBe(true);
    expect(discoverBusinessSources(intent)).toContain("payrollCostLines");
  });
  it.each([
    ["grafico de torta con el porcentage que se lleva cada deparmento en nomina", "payrollCostAllocations"],
    ["¿Qué suplidores concentran más cuentas por pagar?", "vendorBills"],
    ["¿Quiénes llegaron tarde al trabajo?", "attendance"],
    ["Dame los productos agotados", "stock"],
    ["Reparte las ventas por artículo", "salesLines"],
    ["¿Cuánto fue a TSS patronal?", "payrollTaxPayments"],
  ])("discovers %s", (intent, source) => {
    expect(discoverBusinessSources(intent)).toContain(source);
    expect(looksLikeBusinessQuestion(intent)).toBe(true);
  });

  it("offers the full factual catalog for unfamiliar business phrasing", () => {
    expect(discoverBusinessSources("¿Cuál fue el movimiento de caja de la quincena?")).toHaveLength(businessSources.length);
    expect(looksLikeBusinessQuestion("¿Cuál fue el movimiento de caja de la quincena?")).toBe(true);
    expect(looksLikeBusinessQuestion("Analyze churn and cohort retention")).toBe(false);
  });

  it.each([
    "Tarta de notas de crédito consumidas y disponibles este mes",
    "Notas de crédito consumidas y disponibles",
    "Donut del crédito disponible",
    "Matriz de asientos por cuenta",
    "Ponches de la última semana",
  ])("does not bypass semantic planning for the direct request %s", (intent) => {
    expect(looksLikeBusinessQuestion(intent)).toBe(true);
  });

  it("discovers a monthly cost-center source without changing undated employee payroll", () => {
    expect(isMonthlyPayrollDepartmentQuestion("Gráfico de tarta del costo de nómina por departamento este mes")).toBe(true);
    expect(discoverBusinessSources("Gráfico de tarta del costo de nómina por departamento este mes")).toEqual(["payrollCostAllocations"]);
    expect(discoverBusinessSources("Gráfico de tarta de nómina neta por departamento")).toEqual(["payroll"]);
  });

  it("recognizes natural late-arrival wording and explicitly requested employee columns", () => {
    const intent = "Tabla de empleados que llegaron tarde hoy con nombre y departamento";
    expect(isLateArrivalQuestion(intent)).toBe(true);
    expect(discoverBusinessSources(intent)).toEqual(["attendance"]);
    expect(requestedBusinessDimensions(intent)).toEqual(["employee", "department"]);
    expect(requestedBusinessDimensions("Tabla de productos con SKU, nombre, stock disponible y mínimo")).not.toContain("employee");
    expect(isLateArrivalQuestion("Listado de tardanzas por área esta semana")).toBe(true);
  });
  it("treats names requested for cashier sales as cashier identity, not a second employee dimension", () => {
    const intent = "Muestra las ventas del punto de venta de la última hora por cajera, con sus nombres y montos";
    expect(requestedBusinessDimensions(intent)).toEqual(["cashier"]);
    expect(discoverBusinessSources(intent)).toEqual(["posTickets"]);
  });

  it.each([
    "Tasa de ausentismo por departamento durante esta semana",
    "Inasistencias por empleado",
    "Faltas injustificadas del personal por área",
  ])("routes unsupported absence terminology to attendance: %s", (intent) => {
    expect(isAttendanceAbsenceQuestion(intent)).toBe(true);
    expect(discoverBusinessSources(intent)).toEqual(["attendance"]);
    expect(looksLikeBusinessQuestion(intent)).toBe(true);
  });

  it("does not mistake personal payroll for a request to list people", () => {
    const intent = "Reparte en porciones el costo de personal del mes por rubro: salario base, comisión, extra y cargas sociales";
    expect(requestedBusinessDimensions(intent)).toEqual(["category"]);
    expect(requestedBusinessDimensions("Costo de personal por departamentos y personas")).toEqual(["department", "employee"]);
  });
});
