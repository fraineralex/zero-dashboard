/** Normalize wording for intent matching only; never rewrite the user's displayed request. */
export function normalizeErpQuestion(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(?:deparmentos?|departementos?)\b/g, (match) => match.endsWith("s") ? "departamentos" : "departamento")
    .replace(/\bporcentage(?:s)?\b/g, "porcentaje")
    .replace(/\btortas?\b/g, "tarta")
    .replace(/\b(?:each|per)\s+customers?\b/g, "cada cliente")
    // Domain language aliases, not a rewrite of stored entity names or displayed requests.
    .replace(/\bthis month\b/g, "este mes").replace(/\b(?:last|previous) month\b/g, "mes anterior")
    .replace(/\b(?:highest.billing|most billed|billed the most)\b/g, "mas facturaron")
    .replace(/\bpayroll cost\b/g, "costo de nomina").replace(/\bpayroll\b/g, "nomina")
    .replace(/\bdepartments?\b/g, "departamento").replace(/\bdistribution|breakdown\b/g, "distribucion")
    .replace(/\bpurchases?\b/g, "compras").replace(/\bsales\b/g, "ventas").replace(/\bcustomers?\b/g, "clientes")
    .replace(/\bamounts?\b/g, "montos").replace(/\bnames?\b/g, "nombres").replace(/\binvoices?\b/g, "facturas")
    .replace(/\bbilling\b/g, "facturacion").replace(/\bchart|graph\b/g, "grafico")
    .replace(/\btable\b/g, "tabla").replace(/\bline\b/g, "linea").replace(/\bbar\b/g, "barras")
    .replace(/\btoday\b/g, "hoy").replace(/\bby\b/g, "por").replace(/\bwith\b/g, "con")
    .replace(/\bout of stock\b/g, "sin stock").replace(/\bproducts?\b/g, "productos");
}

export function isPieChartQuestion(value: string): boolean {
  return /\b(?:tartas?|pastel(?:es)?|pie|donuts?|donas?|anillos?|rosquillas?)\b|grafico circular/.test(normalizeErpQuestion(value));
}

export function requestedPieChartStyle(value: string): "donut" | undefined {
  return /\b(?:donuts?|donas?|anillos?|rosquillas?)\b/.test(normalizeErpQuestion(value)) ? "donut" : undefined;
}
