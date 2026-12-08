import { spanishToEnglish } from "@/lib/dashboard/i18n/english-map";

type PresentationLocale = "es" | "en";

const spanishMonths = [
  ["enero", "January"], ["febrero", "February"], ["marzo", "March"], ["abril", "April"],
  ["mayo", "May"], ["junio", "June"], ["julio", "July"], ["agosto", "August"],
  ["septiembre", "September"], ["octubre", "October"], ["noviembre", "November"], ["diciembre", "December"],
] as const;

const capitalizedMonths = spanishMonths.map(([es, en]) => [es[0].toUpperCase() + es.slice(1), en] as const);

function translateFragment(text: string): string {
  if (spanishToEnglish[text]) return spanishToEnglish[text];
  const folded = text.toLowerCase();
  const insensitive = Object.entries(spanishToEnglish).find(([key]) => key.toLowerCase() === folded);
  return insensitive?.[1] ?? text;
}

export function applyPresentationPatterns(text: string, locale: PresentationLocale): string {
  if (locale !== "en") return text;
  let result = text;
  const replacements: Array<[RegExp, string | ((match: RegExpMatchArray) => string)]> = [
    [/^(\d+) registros de (.+)$/, (match) => {
      const phrase = `registros de ${match[2]}`;
      const translated = translateFragment(phrase) !== phrase.toLowerCase()
        ? translateFragment(phrase)
        : translateFragment(phrase.toLowerCase());
      return `${match[1]} ${translated}`;
    }],
    [/^(\d+) registros$/, (match) => `${match[1]} records`],
    [/^(\d+) registros · (.+)$/, (match) => `${match[1]} records · ${match[2].split(" · ").map((part) => translateFragment(part.trim())).join(" · ")}`],
    [/^Últimos (\d+) (.+)$/, (match) => `Latest ${match[1]} ${translateFragment(match[2].toLowerCase())}`],
    [/^Últimas (\d+) (.+)$/, (match) => `Latest ${match[1]} ${translateFragment(match[2].toLowerCase())}`],
    [/^(\d+) (.+) de mayor importe$/, (match) => `${match[1]} ${translateFragment(match[2].toLowerCase())} by highest amount`],
    [/^(\d+) (.+) vencidas$/, (match) => `${match[1]} overdue ${translateFragment(match[2].toLowerCase())}`],
    [/^Empresa demo · República Dominicana · (.+)$/, (match) => `Demo company · Dominican Republic · ${match[1]}`],
    [/^Total ([^·]+)$/, (match) => `Total ${translateFragment(match[1])}`],
    [/^Total de los (\d+) registros$/, (match) => `Total of ${match[1]} records`],
    [/^Total de los (\d+) registros mostrados$/, (match) => `Total of ${match[1]} records shown`],
    [/^(\d+) de (\d+) registros$/, (match) => `${match[1]} of ${match[2]} records`],
    [/^(\d+) clientes identificados$/, (match) => `${match[1]} identified customers`],
    [/^(\d+) clientes identificados · más reciente primero$/, (match) => `${match[1]} identified customers · most recent first`],
    [/^(\d+) grupos · (.+?) · datos simulados$/, (match) => `${match[1]} groups · ${match[2]} · simulated data`],
    [/^Ordenar por (.+)$/, (match) => `Sort by ${translateFragment(match[1])}`],
    [/^Orden descendente: mayor valor primero antes de seleccionar (\d+) grupos · detalle exacto en la tabla$/, (match) => `Descending: highest value first, then select ${match[1]} groups · exact amounts in the table`],
    [/^([^·]+) por ([^·]+)$/, (match) => `${translateFragment(match[1])} by ${translateFragment(match[2])}`],
    [/^Total de (.+)$/i, (match) => {
      if (/^los \d+ registros$/i.test(match[1])) return `Total of ${match[1].replace(/\D+/g, "")} records`;
      return `Total ${translateFragment(match[1])}`;
    }],
  ];
  const applyRule = (pattern: RegExp, replacement: string | ((match: RegExpMatchArray) => string)) => {
    const match = result.match(pattern);
    if (!match) return;
    result = typeof replacement === "function" ? replacement(match) : result.replace(pattern, replacement);
  };
  for (let pass = 0; pass < 4; pass += 1) {
  const before = result;
    for (const [pattern, replacement] of replacements) applyRule(pattern, replacement);
    if (before === result) break;
  }
  for (const [es, en] of [...capitalizedMonths, ...spanishMonths]) {
    result = result.replace(new RegExp(`\\b${es}\\b`, "gi"), en);
  }
  result = result
    .replace(/\bdatos simulados\b/gi, "simulated data")
    .replace(/\bDatos simulados\b/g, "Simulated data")
    .replace(/\bMes actual\b/g, "Current month")
    .replace(/\bMes anterior\b/g, "Previous month")
    .replace(/\bimportes comparables en\b/g, "comparable amounts in")
    .replace(/\bmás reciente primero\b/g, "most recent first")
    .replace(/\bmayor importe primero\b/g, "highest amount first");
  return result;
}