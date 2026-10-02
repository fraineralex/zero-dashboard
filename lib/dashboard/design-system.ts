import type { DashboardSpec } from "@/types/analytics";
import { dataTablePropsSchema, matrixPropsSchema, scatterPropsSchema } from "@/lib/dashboard/catalog";

export const CANVAS_DESIGN_GUIDELINES = [
  "Compose one responsive analytical canvas, never a new page or sidebar.",
  "Use only catalog components. Their presentation is prepared with shadcn primitives, Tailwind theme utilities, and dashboard tokens; never invent JSX, HTML, CSS, className, style, or colors.",
  "Prioritize the user's requested entity, measure, time period, granularity, sort order, and limit. Every visible card must describe that same analytical scope unless comparison is explicitly requested.",
  "For named customer rankings use CustomerRanking in TableFocus, preserving exact names, requested row count, rank, and non-abbreviated monetary values. Do not substitute a generic chart.",
  "For named customer histories use EntityTrendTable. For multiple measures in one plot use a prepared multi-series chart with correctly labeled units.",
  "For latest or recent named billing records use BillingLedger, sorted by event date descending, with the exact requested row count, names, dates, and amounts. Never replace it with revenue KPIs or a time-series chart.",
  "Honor explicit chart-form requests: a pie/tarta/pastel uses PieChartCard with categorical parts of one whole; do not substitute a customer view or a time-series line.",
  "Use the shared shadcn-inspired chart variants: labeled pies, donuts with a central total, labeled compact bars, and sparse labeled lines. PieChartCard always exposes exact amounts and percentages in its visible legend, without hover. For dense data keep readable legends or supporting tables instead of overlapping labels; never invent sample trends or change the requested chart form for aesthetics.",
  "Dispersión/scatter uses ScatterChartCard with two distinct numeric measures on independently labeled axes in original units. Preserve entity names, exact tooltips and matching evidence; never replace requested quantities with revenue or infer causality.",
  "For ERP requests preserve source, filters, aggregation, units, dates, and requested visualization as one contract. Zero stock means available = 0, never merely below minimum. Employer payroll taxes are not employee deductions; paid amounts are not accrued amounts.",
  "Keep the layout compact: no orphan cards, artificial empty columns, filler metrics, or redundant explanations. Put the primary answer first, then only useful supporting evidence.",
  "For DataTable set primaryValueKey to the requested result column and identityKey to a visible entity column when needed. Aggregate rows use rowLabel, not a fake identity or arbitrary row number. Mobile must preserve every requested field and the same units as desktop.",
  "Use existing surface, text, border, accent, and semantic tokens so the composition works in light and dark themes and on mobile.",
].join("\n");

const approvedTypes = new Set([
  "ScatterChartCard",
  "OverviewGrid", "AnalysisGrid", "ComparisonLayout", "EntityDetail", "TableFocus", "InvestigationLayout", "StoryLayout",
  "MetricCard", "LineChartCard", "AreaChartCard", "BarChartCard", "PieChartCard", "ComparisonChart", "DataTable", "EntityTrendTable", "RetentionExplorer",
  "CustomerRanking", "BillingLedger", "SegmentTable", "InsightCard", "FindingCard", "CustomerHeader", "MovementCard", "ContributionCard",
  "SignalList", "TimelineCard", "FunnelCard", "CohortCard", "ComparisonSummary", "MatrixCard",
]);
const layoutTypes = new Set(["OverviewGrid", "AnalysisGrid", "ComparisonLayout", "EntityDetail", "TableFocus", "InvestigationLayout", "StoryLayout"]);
const presentationKeys = new Set(["class", "className", "style", "css", "html", "color", "background", "backgroundColor", "fontFamily"]);

export function validateCanvasDesign(spec: DashboardSpec): string | null {
  if (!spec || !spec.elements || !spec.root || !spec.elements[spec.root]) return "missing-root";
  if (!layoutTypes.has(spec.elements[spec.root].type)) return "unapproved-layout";
  if (Object.keys(spec.elements).length > 20) return "too-many-blocks";

  for (const [id, element] of Object.entries(spec.elements)) {
    if (!approvedTypes.has(element.type)) return `unapproved-component:${id}`;
    if (element.type === "ScatterChartCard" && !scatterPropsSchema.safeParse(element.props).success) return `invalid-scatter:${id}`;
    if (element.type === "DataTable" && !dataTablePropsSchema.safeParse(element.props).success) return `invalid-table:${id}`;
    if (element.type === "MatrixCard") {
      const validation = matrixPropsSchema.safeParse(element.props);
      if (!validation.success) return `invalid-matrix:${id}:${validation.error.issues.map((issue) => `${issue.path.join(".")}:${issue.code}`).join(",")}`;
    }
    if (id !== spec.root && layoutTypes.has(element.type)) return `nested-layout:${id}`;
    if (Object.keys(element.props ?? {}).some((key) => presentationKeys.has(key))) return `unapproved-presentation:${id}`;
    if (element.children?.some((child) => !spec.elements[child])) return `missing-child:${id}`;
  }
  return null;
}
