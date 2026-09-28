import { normalizeErpQuestion } from "./question-language";

export type BusinessFamily = "payroll" | "expenses" | "sales" | "purchases" | "billing" | "pos";
export type SignedFamilyTerm = { family: BusinessFamily; coefficient: 1 | -1 };

const aliases: [BusinessFamily, RegExp][] = [
  ["pos", /^(?:punto de venta|pos|tickets?)$/],
  ["payroll", /^(?:nominas?|planillas?|salarios?|sueldos?)$/],
  ["expenses", /^(?:gastos?|egresos?)$/],
  ["billing", /^(?:facturacion|facturas? de clientes?)$/],
  ["purchases", /^(?:compras?|adquisiciones?)$/],
  ["sales", /^ventas?$/],
];

export function withoutCalendarAnnotations(expression: string): string {
  return normalizeErpQuestion(expression)
    .replace(/\bventas? pos\b/g, "pos")
    .replace(/\bdel\s+\d{1,2}\s+al\s+\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?20\d{2}\b/g, "")
    .replace(/\b20\d{2}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?\b/g, "")
    .replace(/\bultimos?\s+\d+\s+(?:meses|dias)\b/g, "")
    .replace(/\b(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?20\d{2}\b/g, "");
}

/** Compile only additions/subtractions of named ERP measures. No eval, literals or executable syntax. */
export function compileSignedExpression(expression: string): SignedFamilyTerm[] | null {
  const text = withoutCalendarAnnotations(expression);
  if (text.length > 500 || /\d|[*/=;{}\[\]]|\b(?:doble|triple|mitad|multiplica\w*|divid\w*|veces)\b/.test(text)) return null;
  // Unknown function-like syntax must not disappear when extracting business tokens.
  const calls = [...text.matchAll(/\b([a-z_]\w*)\(/g)];
  if (calls.some((match) => !["menos", "mas", "restando", "descontando", "suma"].includes(match[1]))) return null;
  const tokens = [...text.matchAll(/\bpunto de venta\b|\bfacturas? de clientes?\b|\b(?:pos|tickets?|nominas?|planillas?|salarios?|sueldos?|gastos?|egresos?|facturacion|compras?|adquisiciones?|ventas?|menos|mas|restando|descontando|y|e)\b|[()+−-]/g)].map((match) => match[0]);
  if (tokens.length > 40) return null;
  let cursor = 0;
  const parse = (outer: 1 | -1, depth: number): SignedFamilyTerm[] | null => {
    if (depth > 8) return null;
    let sign: 1 | -1 = 1;
    let needsOperand = true;
    let sawOperand = false;
    let unarySeen = false;
    const terms: SignedFamilyTerm[] = [];
    while (cursor < tokens.length && tokens[cursor] !== ")") {
      const token = tokens[cursor++];
      if (["+", "mas", "-", "−", "menos", "restando", "descontando", "y", "e"].includes(token)) {
        if (needsOperand && (sawOperand || unarySeen || token === "y" || token === "e")) return null;
        if (["-", "−", "menos", "restando", "descontando"].includes(token)) sign = -1;
        else if (token === "+" || token === "mas") sign = 1;
        needsOperand = true;
        unarySeen = true;
        continue;
      }
      if (!needsOperand) return null;
      if (token === "(") {
        const group = parse((outer * sign) as 1 | -1, depth + 1);
        if (!group?.length || tokens[cursor] !== ")") return null;
        cursor++;
        terms.push(...group);
      } else {
        const family = aliases.find(([, pattern]) => pattern.test(token))?.[0];
        if (!family) return null;
        terms.push({ family, coefficient: (outer * sign) as 1 | -1 });
      }
      sawOperand = true;
      needsOperand = false;
      unarySeen = false;
    }
    return sawOperand && !needsOperand ? terms : null;
  };
  const terms = parse(1, 0);
  if (cursor !== tokens.length || !terms || terms.length < 2 || terms.length > 5 || new Set(terms.map((term) => term.family)).size !== terms.length) return null;
  return terms;
}
