import type { DashboardElement, DashboardSpec } from "@/types/analytics";

/** Separate explicitly requested views, never measures joined inside one chart. */
export function splitAnalyticalRequest(intent: string): string[] {
  const view = "(?:(?:un[ao]?|otr[ao])\\s+)?(?:tabla|lista|listado|gr[aá]fico|tarta|torta|mapa de calor|matriz)\\b";
  return intent.split(new RegExp(`(?:\\s+(?:y|adem[aá]s|tambi[eé]n)\\s+|;\\s*)(?=${view})`, "i")).map((part) => part.trim()).filter(Boolean);
}

type Section = { intent: string; rootId: string; root: DashboardElement; state: DashboardSpec["state"]; ids: string[] };
type CompoundState = { intent: string; sections: Section[] };

export function combineAnalyticalViews(intent: string, parts: { intent: string; spec: DashboardSpec }[]): DashboardSpec {
  const requests = splitAnalyticalRequest(intent);
  if (parts.length < 2 || parts.length > 4 || requests.length !== parts.length || requests.some((request, index) => request !== parts[index].intent)) throw new Error("La composición debe conservar todas las vistas solicitadas, hasta cuatro por consulta.");
  const elements: Record<string, DashboardElement> = {};
  const children: string[] = [];
  const sections = parts.map(({ intent: request, spec }, index): Section => {
    if (!spec.elements[spec.root] || spec.state?.compound) throw new Error("Una sección debe ser una vista independiente válida.");
    const prefix = `section${index}_`;
    const ids = Object.keys(spec.elements).filter((id) => id !== spec.root);
    for (const id of ids) elements[prefix + id] = { ...spec.elements[id], children: spec.elements[id].children?.map((child) => prefix + child) };
    children.push(...(spec.elements[spec.root].children ?? []).map((id) => prefix + id));
    return { intent: request, rootId: spec.root, root: spec.elements[spec.root], state: spec.state, ids };
  });
  elements.root = { type: "AnalysisGrid", props: { title: `${parts.length} análisis en un solo lienzo`, subtitle: "Cada vista conserva su fuente, período y cálculo · datos simulados", periodLabel: "Períodos independientes" }, children };
  return { root: "root", state: { compound: { intent, sections } }, elements };
}

/** Restore each original view from visible nodes, not a hidden copy of its data. */
export function extractAnalyticalViews(intent: string, spec: DashboardSpec): { intent: string; spec: DashboardSpec }[] | null {
  const marker = spec.state?.compound as CompoundState | undefined;
  if (!marker || marker.intent !== intent || !Array.isArray(marker.sections) || marker.sections.length < 2 || marker.sections.length > 4) return null;
  const requests = splitAnalyticalRequest(intent);
  if (requests.length !== marker.sections.length) return null;
  const parts: { intent: string; spec: DashboardSpec }[] = [];
  for (const [index, section] of marker.sections.entries()) {
    if (section.intent !== requests[index] || !Array.isArray(section.ids) || section.ids.length > 20 || !section.root || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(section.rootId) || ["constructor", "prototype", "__proto__"].includes(section.rootId) || section.state?.compound) return null;
    const prefix = `section${index}_`;
    const elements: Record<string, DashboardElement> = {};
    for (const id of section.ids) {
      const element = spec.elements[prefix + id];
      if (!element) return null;
      if (element.children?.some((child) => !child.startsWith(prefix))) return null;
      elements[id] = { ...element, children: element.children?.map((child) => child.slice(prefix.length)) };
    }
    elements[section.rootId] = section.root;
    parts.push({ intent: section.intent, spec: { root: section.rootId, state: section.state, elements } });
  }
  const rebuilt = combineAnalyticalViews(intent, parts);
  return JSON.stringify(rebuilt.elements) === JSON.stringify(spec.elements) ? parts : null;
}
