export type Locale = "es" | "en";
export function browserLocale(language: string): Locale { return /^es(?:-|$)/i.test(language) ? "es" : "en"; }

const english: Record<string, string> = {
  "Cerrar biblioteca": "Close view library", "Cada vista se puede editar en el lienzo.": "Every view remains editable on the canvas.", "Eliminar · duplicar · redimensionar · recombinar": "Remove · duplicate · resize · recombine",
  "Categoría": "Category", "categoría": "category", "del período": "of the period", "Detalle por categoría": "Category breakdown",
  "No hay coincidencias en esta vista.": "No matches in this view.", "Totales de las filas visibles": "Visible row totals",
  "Salario + comisiones + horas extra = bruto; TSS e INFOTEP son aportes patronales, no ISR retenido · datos simulados": "Salary + commissions + overtime = gross pay; TSS and INFOTEP are employer contributions, not withheld income tax · simulated data",
  "Muéstrame un gráfico de anillo del costo de nómina de este mes por departamento": "Show me a donut chart of payroll cost by department this month",
  "Gráfico mostrando nómina vs compras vs ventas": "Payroll vs purchases vs sales",
  "Muéstrame los 5 clientes que más facturaron este mes con nombres y montos": "Show me the 5 customers who billed the most this month with names and amounts",
  "Suma del período": "Period total", "Mayor porción": "Largest share", "No hay valores positivos para este período.": "There are no positive values for this period.",
  "Anterior": "Previous", "Siguiente": "Next", "Página": "Page", "de": "of", "registros": "records", "Orden original": "Original order", "Ordenar registros": "Sort records",
  "Salario base": "Base salary", "Comisiones": "Commissions", "Horas extra": "Overtime", "TSS patronal": "Employer TSS", "INFOTEP patronal": "Employer INFOTEP",
  "Composición del costo de nómina": "Payroll cost composition", "Costo empresa de nómina": "Employer payroll cost",
  "Compras y ventas": "Purchases and sales", "Pedidos, proveedores y productos vendidos": "Orders, vendors and sold products",
  "Clientes y facturación": "Customers and billing", "Identidades, importes y período exacto": "Names, amounts and exact period",
  "Nómina y personas": "Payroll and people", "Costo, variación y obligaciones patronales": "Cost, change and employer contributions",
  "Crédito, caja e inventario": "Credit, cash and inventory", "Documentos, consumo y existencias": "Documents, usage and stock",
  "Asientos y obligaciones identificables": "Identifiable entries and obligations",
  "Últimas 10 órdenes de compra a proveedores": "Last 10 vendor purchase orders", "Últimas 10 órdenes de venta": "Last 10 sales orders",
  "Compara compras y ventas": "Compare purchases and sales", "Compras por proveedor": "Purchases by vendor", "Gráfico de tarta de los productos más vendidos": "Pie chart of best-selling products",
  "Muéstrame los clientes que más facturaron hoy": "Show customers who billed the most today", "Gráfico de barras de facturas pendientes por cliente": "Bar chart of unpaid invoices by customer",
  "Últimas facturas de clientes": "Latest customer invoices", "Porcentaje de crecimiento de nómina del mes anterior respecto al mes actual": "Payroll growth percentage from last month to this month",
  "Cuánto estoy pagando en nómina al mes": "How much am I paying in payroll per month", "Cuánto suman los pagos de impuestos de nómina por parte de la empresa": "How much do employer payroll tax payments total",
  "Últimos registros de asistencia": "Latest attendance records", "Qué monto se le ha hecho notas de crédito este mes y cuáles han sido consumidas de ellas": "Credit notes issued this month and which have been applied",
  "Muestra ventas de punto de venta por método de pago en gráfico de tarta": "Pie chart of point-of-sale revenue by payment method", "Muéstrame los 5 tickets POS más recientes": "Show the 5 most recent POS tickets",
  "Productos sin stock": "Out-of-stock products", "Productos con inventario bajo": "Low-stock products", "Últimos 10 asientos contables": "Last 10 journal entries", "Últimas facturas de proveedores": "Latest vendor bills",
  "Un dashboard sin dashboard": "A dashboard without a dashboard",
  "¿Qué quieres ver?": "What would you like to see?", "¿Qué quieres ver": "What would you like to see",
  "el día de hoy?": "today?", "Tu empresa tiene respuestas. Empieza con una pregunta.": "Your business has answers. Start with a question.",
  "El lienzo toma forma contigo.": "The canvas takes shape with you.",
  "Describe lo que quieres ver hoy": "Describe what you want to see today",
  "Por ejemplo, ¿quiénes son mis mejores clientes?": "For example, who are my best customers?",
  "Pide, compara o cambia lo que quieras ver…": "Ask, compare or change what you want to see…",
  "Usar voz": "Use voice", "Voz": "Voice", "Modo voz": "Voice mode", "Terminar modo voz": "End voice mode",
  "Activar modo voz": "Start voice mode", "Cerrar modo voz": "Close voice mode", "Te escucho": "Listening",
  "Transformando tu vista": "Transforming your view", "Preparando la escucha": "Connecting microphone",
  "No pude conectar la voz": "Could not connect voice", "Cerrar": "Close", "Terminar": "Stop",
  "No pude aplicar la petición. Puedes intentarlo otra vez.": "Could not apply your request. Please try again.",
  "Permite el micrófono en tu navegador para usar el modo voz.": "Allow microphone access in your browser to use voice mode.",
  "No se encontró un micrófono disponible.": "No microphone is available.",
  "El servicio de voz del navegador no está disponible. Intenta de nuevo.": "The browser speech service is unavailable. Please try again.",
  "No se pudo iniciar la escucha. Intenta de nuevo.": "Could not start listening. Please try again.",
  "El modo voz requiere reconocimiento del navegador, como en Chrome o Edge.": "Voice mode requires browser speech recognition, such as Chrome or Edge.",
  "Ideas": "Ideas", "Explorar ideas": "Explore ideas", "Crear vista": "Create view", "Crear mi vista": "Create my view",
  "Detener": "Stop", "Detener generación": "Stop generation", "Deshacer": "Undo", "Deshacer último cambio": "Undo last change",
  "Empezar de cero": "Start from zero", "De cero": "Reset", "Reiniciar": "Reset", "Reiniciar lienzo": "Reset canvas", "Preparando tu vista": "Preparing your view",
  "Tu lienzo, a tu manera": "Your canvas, your way", "Vista reutilizada": "Reused view", "bloques": "blocks",
  "Activar modo oscuro": "Switch to dark mode", "Activar modo claro": "Switch to light mode", "Abrir inspector": "Open inspector",
  "Idioma": "Language", "Texto o voz · Datos de una empresa ficticia · Tú eliges la vista": "Text or voice · Fictional company data · You choose the view",
  "Datos de demostración": "Demonstration data", "Exportar lienzo": "Export canvas", "Exportar": "Export",
  "Tu lienzo, listo para compartir": "Your canvas, ready to share", "Descargar PNG": "Download PNG", "Creando imagen…": "Creating image…",
  "Imagen de alta resolución": "High-resolution image", "PDF / imprimir": "PDF / print", "Guarda como PDF desde tu navegador": "Save as PDF from your browser",
  "Incluye el lienzo y las filas mostradas.": "Includes the canvas and visible rows.",
  "Controles del bloque": "Block controls", "Cambiar tamaño": "Resize", "Cambiar tamaño del bloque": "Resize block",
  "Duplicar bloque": "Duplicate block", "Eliminar bloque": "Remove block", "Filtrar registros": "Filter records",
  "Filtrar esta vista…": "Filter this view…", "Buscar…": "Search…", "Ordenar por": "Sort by",
  "¿Cómo se distribuye mi nómina?": "How is my payroll distributed?", "¿Cómo van ventas, compras y nómina?": "How do sales, purchases and payroll compare?",
  "¿Quiénes son mis mejores clientes?": "Who are my best customers?", "Anillo": "Donut", "Comparación": "Comparison", "Ranking": "Ranking",
  "Costo de nómina por departamento": "Payroll cost by department", "Detalle por departamento": "Department breakdown",
  "Costo de nómina": "Payroll cost", "Ventas": "Sales", "Compras": "Purchases", "Contabilidad": "Accounting", "Almacén": "Warehouse",
  "Departamento": "Department", "% del total": "% of total", "Mes actual": "Current month", "Mes anterior": "Previous month",
  "datos simulados": "simulated data", "Datos simulados": "Simulated data", "Empresa demo": "Demo company", "República Dominicana": "Dominican Republic",
  "Nómina vs compras vs ventas": "Payroll vs purchases vs sales", "Tres magnitudes, un período": "Three metrics, one period",
  "Costo empresa de nómina frente a órdenes de compra y de venta · no son flujos de caja": "Employer payroll cost vs purchase and sales orders · not cash flows",
  "Qué representa cada barra": "What each bar represents", "Misma moneda y mismo mes; conceptos contables diferentes": "Same currency and month; different accounting concepts",
  "Asignación demo proporcional al salario bruto; suma igual al costo empresarial mensual · datos simulados": "Demo allocation proportional to gross pay; reconciles with monthly employer cost · simulated data",
  "Clientes que más facturaron este mes": "Highest-billing customers this month", "Facturado por cliente": "Billed by customer", "Detalle por cliente": "Customer breakdown",
  "Cliente": "Customer", "Facturado": "Billed", "Importe": "Amount", "Medida": "Metric", "Base de cálculo": "Calculation basis", "Registros": "Records", "Módulo": "Module",
  "Bruto + aportes patronales": "Gross pay + employer contributions", "Órdenes de compra": "Purchase orders", "Órdenes de venta": "Sales orders", "Nómina": "Payroll",
  "Inteligencia de negocio": "Business intelligence", "Crea una vista": "Compose a view", "Describe una pregunta o visualización…": "Describe a question or visualization…",
  "Empieza con una idea y hazla tuya.": "Start with an idea and make it yours.",
  "Haz una pregunta o prueba una de abajo.": "Ask a question or try one below.",
  "Inspecciona el modo de composición, candidatos resueltos, componentes seleccionados, contexto y tiempos.": "Inspect composition mode, resolved candidates, selected components, context, and timings.",
  "Inspector de composición": "Composition inspector",
  "Modo desarrollador": "Developer mode",
  "Cerrar modo desarrollador": "Close developer mode",
  "Origen de entrada": "Input source",
  "Modo de composición": "Composition mode",
  "Distribución": "Layout",
  "Candidatos resueltos": "Candidates resolved",
  "Predeterminado determinista": "Deterministic default",
  "Decisión de UI Memory": "UI Memory decision",
  "Origen de la decisión": "Decision source",
  "Receta": "Recipe",
  "Tiempos medidos": "Measured timings",
  "Resolución": "Resolver",
  "Primer spec válido": "First valid spec",
  "Total": "Total",
  "Contexto analítico": "Analytics context",
  "Componentes seleccionados": "Selected components",
  "El lienzo se recompone con componentes aprobados y datos verificados. El modelo no genera JSX ni importes arbitrarios.": "The canvas is recomposed from approved components and verified data. The model does not generate arbitrary JSX or amounts.",
  "Vista lista": "View ready",
  "Lienzo vacío": "Blank canvas",
  "Construye exactamente la vista que necesitas.": "Build exactly the view you need.",
  "Abre la biblioteca de ideas o describe tus números, comparaciones y nivel de detalle.": "Open the view library or describe the numbers, comparisons, and level of detail you need.",
  "Agregar una vista": "Add a view",
  "Componente no reconocido": "Unknown component",
  "Abrir detalle del cliente": "Open customer detail",
};
const caseInsensitive = new Map(Object.entries(english).map(([key, value]) => [key.toLowerCase(), value]));

export function translate(text: string, locale: Locale): string {
  if (locale === "es") return text;
  if (english[text]) return english[text];
  const exact = caseInsensitive.get(text.toLowerCase());
  if (exact) return exact;
  const grouped = text.match(/^([^·]+) por ([^·]+)$/);
  if (grouped) return `${translate(grouped[1], locale)} by ${translate(grouped[2], locale)}`;
  const total = text.match(/^Total de (.+)$/i);
  if (total && !/^los \d+ registros$/.test(total[1])) return `Total ${translate(total[1], locale)}`;
  return text
    .replace(/^Orden descendente: mayor valor primero antes de seleccionar (\d+) grupos · detalle exacto en la tabla$/, "Descending: highest value first, then select $1 groups · exact amounts in the table")
    .replace(/^(\d+) grupos · facturas emitidas · datos simulados$/, "$1 groups · issued invoices · simulated data")
    .replace(/^(\d+) grupos · componentes del costo de nómina · datos simulados$/, "$1 groups · payroll cost components · simulated data")
    .replace(/^(\d+) grupos · Asignación demo proporcional al salario bruto; no es un costo real por centro contable$/, "$1 groups · demo allocation proportional to gross salary; not actual accounting-center costs")
    .replace(/^(\d+) de (\d+) registros$/, "$1 of $2 records")
    .replace(/^Total de los (\d+) registros$/, "Total of $1 records")
    .replace(/^Ordenar por /, "Sort by ")
    .replace(/datos simulados/g, "simulated data").replace(/Mes actual/g, "Current month").replace(/Mes anterior/g, "Previous month")
    .replace(/importes comparables en/g, "comparable amounts in")
    .replace(/Octubre/g, "October").replace(/Septiembre/g, "September");
}

/** Presentation only: never translate query keys, IDs, amounts or entity identities. */
export function localizeSpec<T>(spec: T, locale: Locale): T {
  if (locale === "es") return spec;
  const displayKeys = new Set(["title", "subtitle", "description", "label", "periodLabel", "unitLabel", "body", "eyebrow", "actionLabel", "helper", "valueLabel"]);
  const enumKeys = new Set(["department", "category", "measure", "basis", "module", "status"]);
  const visit = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") return displayKeys.has(key) || enumKeys.has(key) && Object.hasOwn(english, value) ? translate(value, locale) : value;
    if (Array.isArray(value)) return value.map((item) => visit(item, key));
    if (!value || typeof value !== "object") return value;
    const result = Object.fromEntries(Object.entries(value).map(([field, child]) => [field, visit(child, field)]));
    if (["PieChartCard", "BarChartCard"].includes(String(result.type))) {
      const props = result.props as Record<string, unknown>;
      const field = String(props.nameKey ?? props.xKey ?? "");
      if (Array.isArray(props.data)) props.data = props.data.map((row) => {
        if (typeof row[field] !== "string" || !Object.hasOwn(english, row[field])) return row;
        return { ...row, [field]: translate(row[field], locale) };
      });
    }
    return result;
  };
  return visit(spec) as T;
}
