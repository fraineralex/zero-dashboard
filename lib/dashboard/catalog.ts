import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";

const span = z.enum(["hero", "half", "wide"]).optional();
const base = { title: z.string(), description: z.string().optional(), span };
export const scatterPropsSchema = z.object({ ...base, xLabel: z.string().min(1).max(45), yLabel: z.string().min(1).max(45), xFormat: z.enum(["dop", "number"]), yFormat: z.enum(["dop", "number"]), data: z.array(z.object({ id: z.string().min(1), name: z.string().min(1), rank: z.number().int().positive(), x: z.number().finite(), y: z.number().finite() })).min(1).max(30) }).refine((props) => new Set(props.data.map((point) => point.id)).size === props.data.length);
const datum = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
const series = z.array(z.object({
  key: z.string(),
  label: z.string(),
  format: z.enum(["currency", "dop", "percent", "number"]).optional(),
  axis: z.enum(["left", "right"]).optional(),
}));

export const matrixPropsSchema = z.object({ ...base, rowLabel: z.string(), columnLabel: z.string(), measureLabel: z.string(), columns: z.array(z.string()).min(1).max(100), rows: z.array(z.object({ label: z.string(), values: z.array(z.number().finite().nullable()).max(100) })).min(1).max(30), mode: z.enum(["matrix", "heatmap"]), format: z.enum(["dop", "number"]), rowTotals: z.array(z.number().finite()).optional(), columnTotals: z.array(z.number().finite()).optional(), total: z.number().finite().optional() }).refine((props) => props.rows.every((row) => row.values.length === props.columns.length) && (!props.rowTotals || props.rowTotals.length === props.rows.length) && (!props.columnTotals || props.columnTotals.length === props.columns.length));

export const dataTablePropsSchema = z.object({ ...base, data: z.array(datum), columns: z.array(z.object({ key: z.string(), label: z.string(), format: z.string().optional() })), rowAction: z.string().optional(), currency: z.enum(["DOP"]).optional(), total: z.number().optional(), totals: z.record(z.string(), z.number().finite()).optional(), primaryValueKey: z.string().max(80).optional(), identityKey: z.string().max(80).optional(), rowLabel: z.string().min(1).max(80).optional() }).refine((props) => [props.primaryValueKey, props.identityKey, ...Object.keys(props.totals ?? {})].every((key) => key === undefined || props.columns.some((column) => column.key === key)), { message: "La identidad, el resultado principal y los totales deben pertenecer a columnas visibles." });
const retentionExplorerPropsSchema = z.object({
  ...base,
  data: z.array(z.object({
    id: z.string(), name: z.string(), cohort: z.string(), plan: z.string(), country: z.string(), status: z.string(), joinedMonth: z.number().int().min(0).max(11),
    history: z.array(z.object({ month: z.string(), retained: z.boolean().nullable() })).length(12),
  })).min(1).max(5000),
}).refine((props) => props.data.every((customer) => customer.history.every((point, index) => point.retained === null ? index < customer.joinedMonth : index >= customer.joinedMonth)), { message: "Retention history must be null before signup and observed after signup." });

export const dashboardCatalog = defineCatalog(schema, {
  components: {
    ScatterChartCard: { props: scatterPropsSchema, description: "Two independent numeric axes with original units, identified entity points, exact tooltips and a matching evidence table. Never substitute bars or normalize units." },
    OverviewGrid: { props: z.object({ title: z.string(), subtitle: z.string() }), slots: ["default"], description: "Balanced overview layout with four KPI positions and a dominant chart." },
    AnalysisGrid: { props: z.object({ title: z.string(), subtitle: z.string(), periodLabel: z.string().optional() }), slots: ["default"], description: "Analytical layout for a metric, evidence charts, and supporting tables." },
    ComparisonLayout: { props: z.object({ title: z.string(), subtitle: z.string() }), slots: ["default"], description: "Side-by-side comparison layout with a shared trend and detailed table." },
    EntityDetail: { props: z.object({ title: z.string(), subtitle: z.string() }), slots: ["default"], description: "Customer or entity detail layout with identity, KPIs, timelines, and records." },
    TableFocus: { props: z.object({ title: z.string(), subtitle: z.string(), periodLabel: z.string().optional() }), slots: ["default"], description: "Investigation layout centered on a large ranked table." },
    InvestigationLayout: { props: z.object({ title: z.string(), subtitle: z.string() }), slots: ["default"], description: "Evidence-led investigation with a primary finding and supporting proof." },
    StoryLayout: { props: z.object({ title: z.string(), subtitle: z.string() }), slots: ["default"], description: "Narrative analytical layout for a funnel or sequential story." },
    MetricCard: { props: z.object({ label: z.string(), value: z.string(), delta: z.string().optional(), tone: z.enum(["positive", "negative", "neutral"]).optional(), helper: z.string().optional(), action: z.string().optional(), span }), description: "A configured metric with a value, comparison, and optional approved drill-down." },
    LineChartCard: { props: z.object({ ...base, data: z.array(datum), xKey: z.string(), series, format: z.string().optional(), action: z.string().optional() }), description: "A responsive shadcn line chart for time-series evidence." },
    AreaChartCard: { props: z.object({ ...base, data: z.array(datum), xKey: z.string(), series, format: z.string().optional() }), description: "A responsive shadcn area chart for volume or usage trends." },
    BarChartCard: { props: z.object({ ...base, data: z.array(datum), xKey: z.string(), series, format: z.string().optional(), horizontal: z.boolean().optional() }), description: "A responsive shadcn bar chart for discrete contribution comparisons." },
    PieChartCard: { props: z.object({ ...base, data: z.array(datum), nameKey: z.string(), valueKey: z.string(), format: z.string().optional(), unitLabel: z.string().optional() }), description: "Prepared responsive pie chart for explicit part-to-whole requests. Uses application-owned categorical values, exact tooltip amounts, a visible legend, and theme tokens." },
    ComparisonChart: { props: z.object({ ...base, data: z.array(datum), xKey: z.string(), series, format: z.string().optional() }), description: "A two-series shadcn chart for explicit comparisons." },
    DataTable: { props: dataTablePropsSchema, description: "Responsive table with visible identity, requested primary result, sorting and filtering. primaryValueKey identifies the requested answer column; identityKey identifies a visible entity column; rowLabel describes an aggregate row. These references must exist in columns, never point at hidden data." },
    MatrixCard: { props: matrixPropsSchema, description: "A two-dimensional pivot or heatmap with named headers, exact cell values, null for absent combinations, and additive-only totals calculated from source records. Horizontal scrolling preserves all columns on small screens." },
    EntityTrendTable: { props: z.object({ ...base, data: z.array(z.object({ id: z.string(), name: z.string(), segment: z.string(), status: z.string(), current: z.number(), previous: z.number(), change: z.number(), annualized: z.number(), history: z.array(z.object({ month: z.string(), value: z.number() })) })) }), description: "A searchable, sortable entity explorer combining identity, current billing, change, and individual trends with multi-entity comparison." },
    RetentionExplorer: { props: retentionExplorerPropsSchema, description: "Interactive named-customer retention explorer with signup cohort, plan, country filters, monthly retained-rate trends, and selected individual histories. Null means not yet eligible; retained means positive MRR." },
    CustomerRanking: { props: z.object({ ...base, data: z.array(z.object({ rank: z.number(), id: z.string(), name: z.string(), segment: z.string(), value: z.number() })) }), description: "Prepared responsive shadcn Table for named customer billing rankings. Shows requested rows, exact monetary values, proportional contribution, and group total; use instead of a generic chart for top/bottom customers." },
    BillingLedger: { props: z.object({ ...base, data: z.array(z.object({ id: z.string(), name: z.string(), segment: z.string(), billedAt: z.string(), billedOn: z.string(), amount: z.number() })) }), description: "Prepared date-ordered billing event ledger showing identifiable customers, exact amounts, and issue dates. For latest/recent billing requests only." },
    SegmentTable: { props: z.object({ ...base, data: z.array(datum) }), description: "Segment performance list with approved Enterprise drill-down." },
    InsightCard: { props: z.object({ eyebrow: z.string(), title: z.string(), body: z.string(), stat: z.string(), actionLabel: z.string().optional(), actionIntent: z.string().optional(), span, tone: z.string().optional() }), description: "A concise deterministic insight backed by prepared analytics." },
    FindingCard: { props: z.object({ label: z.string(), title: z.string(), body: z.string(), value: z.string(), valueLabel: z.string() }), description: "Primary finding for an analytical investigation." },
    CustomerHeader: { props: z.object({ name: z.string(), segment: z.string(), status: z.string(), detail: z.string() }), description: "Identity and risk header for a configured customer." },
    MovementCard: { props: z.object({ ...base, data: z.array(datum) }), description: "MRR movement ledger for start, expansion, new, contraction, and churn." },
    ContributionCard: { props: z.object({ ...base, data: z.array(datum), total: z.number() }), description: "Contribution breakdown showing each prepared factor's share of a total." },
    SignalList: { props: z.object({ ...base, items: z.array(z.object({ label: z.string(), value: z.string(), detail: z.string() })) }), description: "Compact evidence list for product, payment, and contract signals." },
    TimelineCard: { props: z.object({ ...base, data: z.array(datum) }), description: "Chronological account event timeline." },
    FunnelCard: { props: z.object({ ...base, data: z.array(datum) }), description: "Acquisition funnel with absolute and step-conversion values." },
    CohortCard: { props: z.object({ ...base, data: z.array(datum) }), description: "Retention cohort matrix with month-one, month-three, and month-six values." },
    ComparisonSummary: { props: z.object({ label: z.string(), value: z.string(), delta: z.string(), detail: z.string(), tone: z.string() }), description: "One side of an entity versus cohort comparison." },
  },
  actions: {},
});
