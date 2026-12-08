"use client";

import { type ReactNode, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpDown, ArrowUpRight, Check, ChevronRight, CircleAlert, Minus, Search, X } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Label, LabelList, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { analyticalSeriesColor } from "@/lib/dashboard/chart-palette";
import { useLocale } from "@/lib/dashboard/use-locale";
import { formatValue } from "@/lib/dashboard/value-format";
import { signedBarDomain } from "@/lib/dashboard/chart-domain";
import { needsVisibleLinePoints, normalizedSeriesValues } from "@/lib/dashboard/chart-series";
import { horizontalBarLayout } from "@/lib/dashboard/bar-layout";
import { mobileTableRecord, type TableColumn, type TablePresentation } from "@/lib/dashboard/table-presentation";
import { useDashboardStore } from "@/store/dashboard-store";

type BaseCardProps = { title: string; description?: string; span?: string };
type Series = { key: string; label: string; format?: "currency" | "dop" | "percent" | "number"; axis?: "left" | "right" };
type ChartRow = Record<string, string | number | boolean | null>;
type BillingProfile = { id: string; name: string; segment: string; status: string; current: number; previous: number; change: number; annualized: number; history: { month: string; value: number }[] };
type RetentionProfile = { id: string; name: string; cohort: string; plan: string; country: string; status: string; joinedMonth: number; history: { month: string; retained: boolean | null }[] };
const exactUsd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const spanClass = (span?: string) => span ? `span-${span}` : undefined;

const axisWidth = (format?: string) => format === "dop" ? 84 : format === "currency" ? 64 : 54;

export function CardFrame({ title, description, span, children, className }: BaseCardProps & { children: ReactNode; className?: string }) {
  return (
    <section className={cn("dashboard-card", spanClass(span), className)}>
      <header className="card-heading">
        <div><h2>{title}</h2>{description ? <p>{description}</p> : null}</div>
      </header>
      {children}
    </section>
  );
}

export function Layout({ props, children, variant }: { props: { title: string; subtitle: string; periodLabel?: string }; children?: ReactNode; variant: string }) {
  return (
    <div className="canvas-document">
      <div className="canvas-title-row">
        <div><p className="canvas-kicker">{props.subtitle}</p><h1>{props.title}</h1></div>
        {props.periodLabel ? <div className="period-control"><span>{props.periodLabel}</span></div> : null}
      </div>
      <div className={cn("dashboard-grid", `layout-${variant}`)}>{children}</div>
    </div>
  );
}

export function MetricCard({ props }: { props: { label: string; value: string; delta?: string; tone?: string; helper?: string; action?: string; span?: string } }) {
  const navigate = useDashboardStore((state) => state.navigate);
  const tone = props.tone ?? "neutral";
  const Icon = tone === "positive" ? ArrowUpRight : tone === "negative" ? ArrowDownRight : Minus;
  const content = (
    <>
      <div className="metric-topline"><span>{props.label}</span>{props.action ? <ChevronRight size={14} /> : null}</div>
      <strong className="metric-value">{props.value}</strong>
      <div className="metric-foot">{props.delta ? <span className={cn("metric-delta", `tone-${tone}`)}><Icon size={13} />{props.delta}</span> : null}<span>{props.helper}</span></div>
    </>
  );
  if (props.action) return <button className={cn("metric-card dashboard-card", spanClass(props.span))} onClick={() => navigate(props.action as "revenue" | "customers" | "retention" | "acquisition")}>{content}</button>;
  return <section className={cn("metric-card dashboard-card", spanClass(props.span))}>{content}</section>;
}

function chartConfig(series: Series[]): ChartConfig {
  return Object.fromEntries(series.map((item, index) => [item.key, { label: item.label, color: analyticalSeriesColor(index) }]));
}

export function LineChartCard({ props }: { props: BaseCardProps & { data: ChartRow[]; xKey: string; series: Series[]; format?: string; action?: string } }) {
  const navigate = useDashboardStore((state) => state.navigate);
  const formats = new Set(props.series.map((item) => item.format ?? props.format ?? "number"));
  const normalized = formats.size > 1 && !props.series.some((item) => item.axis !== undefined);
  const normalizedKeys = new Map(props.series.map((item) => [item.key, `${item.key}Normalized`]));
  const normalizedColumns = new Map(props.series.map((item) => [item.key, normalizedSeriesValues(props.data, item.key)]));
  const chartData = normalized ? props.data.map((row, index) => ({
    ...row,
    ...Object.fromEntries(props.series.map((item) => [normalizedKeys.get(item.key)!, normalizedColumns.get(item.key)![index]])),
  })) : props.data;
  const displaySeries = props.series.map((item) => ({ ...item, displayKey: normalized ? normalizedKeys.get(item.key)! : item.key }));
  const displayConfig = Object.fromEntries(displaySeries.map((item, index) => [item.displayKey, { label: item.label, color: analyticalSeriesColor(index) }]));
  const leftSeries = props.series.find((item) => item.axis !== "right") ?? props.series[0];
  const rightSeries = props.series.find((item) => item.axis === "right");
  const latest = props.data.at(-1) ?? {};
  const summary = props.series.map((series) => `${series.label}: ${formatValue(latest[series.key], series.format ?? props.format)}`).join(" · ");
  const chart = <ChartContainer config={normalized ? displayConfig : chartConfig(props.series)} className="chart-standard" aria-label={`${props.title} chart`}>
          <LineChart data={chartData} margin={{ top: !normalized && props.series.length === 1 && props.data.length <= 6 ? 28 : 12, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid-line)" />
            <XAxis dataKey={props.xKey} tickLine={false} axisLine={false} tickMargin={10} interval="preserveStartEnd" minTickGap={24} />
            <YAxis yAxisId="left" domain={normalized ? [0, 100] : undefined} tickLine={false} axisLine={false} width={normalized ? 42 : axisWidth(leftSeries?.format ?? props.format)} tickFormatter={(value) => normalized ? `${Math.round(value)}` : formatValue(value, leftSeries?.format ?? props.format)} />
            {!normalized && rightSeries ? <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} width={axisWidth(rightSeries.format)} tickFormatter={(value) => formatValue(value, rightSeries.format)} /> : null}
            <ChartTooltip cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }} content={<ChartTooltipContent formatter={(value, name, item) => { const source = props.series.find((series) => series.label === name); const actual = normalized && source ? item.payload?.[source.key] : value; return formatValue(actual as string | number, source?.format ?? props.format); }} />} />
            {displaySeries.map((series, index) => <Line key={series.key} name={series.label} yAxisId={normalized ? "left" : series.axis ?? "left"} dataKey={series.displayKey} type="monotone" stroke={`var(--color-${series.displayKey})`} strokeWidth={index === 0 ? 2.2 : 1.8} strokeDasharray={index > 2 ? "4 3" : undefined} dot={needsVisibleLinePoints(chartData, series.displayKey) ? { r: 3.5, strokeWidth: 1 } : false} activeDot={{ r: 3 }} isAnimationActive={false}>
              {!normalized && props.series.length === 1 && props.data.length <= 6 ? <LabelList dataKey={series.key} position="top" offset={12} formatter={(value) => formatValue(value, series.format ?? props.format)} className="chart-value-label" /> : null}
            </Line>)}
            {props.series.length > 1 ? <ChartLegend verticalAlign="top" /> : null}
          </LineChart>
        </ChartContainer>;
  return (
    <CardFrame {...props} description={normalized ? `${props.description ?? "Comparative movement"} · Normalized range 0–100` : props.description}>
      <p className="sr-only">{summary}</p>
      {props.action
        ? <button className="chart-action-layer" aria-label={`Open ${props.action}`} onClick={() => navigate(props.action as "revenue")}>{chart}</button>
        : <div className="chart-action-layer">{chart}</div>}
    </CardFrame>
  );
}

export function ComparisonChart(props: Parameters<typeof LineChartCard>[0]) {
  return <LineChartCard {...props} />;
}

export function AreaChartCard({ props }: { props: BaseCardProps & { data: ChartRow[]; xKey: string; series: Series[]; format?: string } }) {
  const firstSeries = props.series[0];
  const latest = props.data.at(-1) ?? {};
  const summary = props.series.map((series) => `${series.label}: ${formatValue(latest[series.key], series.format ?? props.format)}`).join(" · ");
  return (
    <CardFrame {...props}>
      <p className="sr-only">{summary}</p>
      <ChartContainer config={chartConfig(props.series)} className="chart-standard" aria-label={`${props.title} chart`}>
        <AreaChart data={props.data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
          <defs>{props.series.map((series) => <linearGradient key={series.key} id={`fill-${series.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={`var(--color-${series.key})`} stopOpacity={0.18} /><stop offset="95%" stopColor={`var(--color-${series.key})`} stopOpacity={0} /></linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="var(--grid-line)" />
          <XAxis dataKey={props.xKey} tickLine={false} axisLine={false} tickMargin={10} interval="preserveStartEnd" />
          <YAxis tickLine={false} axisLine={false} width={axisWidth(firstSeries?.format ?? props.format)} tickFormatter={(value) => formatValue(value, firstSeries?.format ?? props.format)} />
          <ChartTooltip content={<ChartTooltipContent formatter={(value, name) => formatValue(value, props.series.find((item) => item.label === name)?.format ?? props.format)} />} />
          {props.series.map((series) => <Area key={series.key} name={series.label} dataKey={series.key} type="monotone" stroke={`var(--color-${series.key})`} fill={`url(#fill-${series.key})`} strokeWidth={2} isAnimationActive={false} />)}
          {props.series.length > 1 ? <ChartLegend verticalAlign="top" height={24} /> : null}
        </AreaChart>
      </ChartContainer>
    </CardFrame>
  );
}

export function BarChartCard({ props }: { props: BaseCardProps & { data: ChartRow[]; xKey: string; series: Series[]; format?: string; horizontal?: boolean } }) {
  const firstSeries = props.series[0];
  const hasNegative = props.data.some((row) => props.series.some((series) => typeof row[series.key] === "number" && Number(row[series.key]) < 0));
  const categoryWidth = props.horizontal ? Math.min(190, Math.max(128, ...props.data.map((row) => String(row[props.xKey] ?? "").length * 6.6 + 12))) : 0;
  const categoryLength = Math.max(16, Math.floor((categoryWidth - 12) / 6.6));
  const showHorizontalLabels = props.horizontal && !hasNegative && props.series.length === 1;
  const valueFormat = firstSeries?.format ?? props.format;
  const label = (value: unknown) => formatValue(value, valueFormat === "dop" ? "dopExact" : valueFormat);
  const summary = props.series.map((series) => `${series.label}: ${formatValue(props.data.reduce((sum, row) => sum + Number(row[series.key] ?? 0), 0), series.format ?? props.format)}`).join(" · ");
  const layout = horizontalBarLayout(props.data.length, props.series.length, showHorizontalLabels ? props.data.map((row) => label(row[firstSeries.key])) : []);
  return (
    <CardFrame {...props}>
      <p className="sr-only">{summary}</p>
      <div className={props.horizontal ? "horizontal-bar-viewport" : undefined} tabIndex={props.horizontal && layout.scroll ? 0 : undefined} role={props.horizontal && layout.scroll ? "region" : undefined} aria-label={props.horizontal && layout.scroll ? `${props.title}: desplázate para ver todos los grupos` : undefined}>
      <ChartContainer config={chartConfig(props.series)} className="chart-standard" style={props.horizontal ? { height: layout.height } : undefined} aria-label={`${props.title} chart`}>
        <BarChart data={props.data} layout={props.horizontal ? "vertical" : "horizontal"} margin={{ top: props.horizontal ? 12 : props.data.length <= 6 ? 23 : 12, right: props.horizontal ? layout.rightMargin : 10, bottom: 0, left: props.horizontal ? 8 : 0 }}>
          <CartesianGrid vertical={props.horizontal} horizontal={!props.horizontal} stroke="var(--grid-line)" />
          {props.horizontal ? <YAxis dataKey={props.xKey} type="category" tickLine={false} axisLine={false} width={categoryWidth} tickFormatter={(value: string) => value.length > categoryLength ? `${value.slice(0, categoryLength - 1)}…` : value} /> : <XAxis dataKey={props.xKey} tickLine={false} axisLine={false} tickMargin={10} />}
          {props.horizontal ? <XAxis type="number" domain={signedBarDomain} tickLine={false} axisLine={false} tickMargin={8} minTickGap={35} interval="preserveStartEnd" tickFormatter={(value) => formatValue(value, firstSeries?.format ?? props.format)} /> : <YAxis domain={signedBarDomain} tickLine={false} axisLine={false} width={axisWidth(firstSeries?.format ?? props.format)} tickFormatter={(value) => formatValue(value, firstSeries?.format ?? props.format)} />}
          <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent formatter={(value, name) => formatValue(value, props.series.find((item) => item.label === name)?.format ?? props.format)} />} />
          {props.series.map((series) => <Bar key={series.key} name={series.label} dataKey={series.key} fill={`var(--color-${series.key})`} radius={props.horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false}>
            {!hasNegative && !props.horizontal && props.series.length === 1 && props.data.length <= 6 ? props.data.map((row, index) => <Cell key={String(row[props.xKey])} fill={analyticalSeriesColor(index)} />) : null}
            {showHorizontalLabels ? <LabelList dataKey={series.key} position="right" offset={8} formatter={(value) => label(value)} className="chart-value-label" /> : null}
            {!hasNegative && !props.horizontal && props.data.length * props.series.length <= 6 ? <LabelList dataKey={series.key} position="top" formatter={(value) => formatValue(Number(value ?? 0), series.format ?? props.format)} className="chart-value-label" /> : null}
          </Bar>)}
          {props.series.length > 1 ? <ChartLegend verticalAlign="top" height={24} /> : null}
        </BarChart>
      </ChartContainer>
      </div>
    </CardFrame>
  );
}

export function PieChartCard({ props }: { props: BaseCardProps & { data: ChartRow[]; nameKey: string; valueKey: string; format?: string; unitLabel?: string; chartStyle?: "donut" } }) {
  const { t } = useLocale();
  const values = props.data.map((row, index) => ({ name: String(row[props.nameKey] ?? ""), value: Number(row[props.valueKey] ?? 0), color: `var(--pie-${(index % 12) + 1})` })).filter((row) => Number.isFinite(row.value) && row.value >= 0);
  // Zero parts remain identifiable in the legend; only positive parts draw arcs.
  const slices = values.filter((row) => row.value > 0);
  const total = values.reduce((sum, row) => sum + row.value, 0);
  const maximum = values.reduce((best, row) => row.value > best.value ? row : best, { name: "", value: 0 });
  const exact = (value: number) => props.format === "currency"
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value)
    : props.format === "dop" ? new Intl.NumberFormat("es-DO", { style: "currency", currency: "DOP", maximumFractionDigits: 0 }).format(value)
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);

  return <CardFrame {...props} className="pie-chart-card">
    {total > 0 ? <div className="pie-card-body">
      <ChartContainer config={{ value: { label: props.title } }} className="pie-graphic" aria-label={`${props.title}: ${values.map((row) => `${row.name} ${exact(row.value)}`).join(", ")}`}>
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={props.chartStyle === "donut" ? "48%" : 0} outerRadius="68%" paddingAngle={slices.length > 1 ? 1 : 0} stroke="var(--panel)" strokeWidth={slices.length > 1 ? 2 : 0} isAnimationActive={false}
            labelLine={false}
            label={slices.length <= 6 && slices.every((row) => row.value / total >= 0.04) ? ({ x, y, textAnchor, value }) => <text x={x} y={y} textAnchor={textAnchor} dominantBaseline="middle" className="pie-value-label"><tspan x={x}>{formatValue(Number(value), props.format)}</tspan><tspan x={x} dy="15" className="pie-share-label">{((Number(value) / total) * 100).toFixed(1)}%</tspan></text> : false}>
            {slices.map((row) => <Cell key={row.name} fill={row.color} />)}
            {props.chartStyle === "donut" ? <Label position="center" content={({ viewBox }) => {
              if (!viewBox) return null;
              // Recharts 3 resolves center labels against the Cartesian chart viewport.
              const cx = "cx" in viewBox ? Number(viewBox.cx) : Number(viewBox.x ?? 0) + Number(viewBox.width ?? 0) / 2;
              const cy = "cy" in viewBox ? Number(viewBox.cy) : Number(viewBox.y ?? 0) + Number(viewBox.height ?? 0) / 2;
              return <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" className="pie-center-label"><tspan x={cx} dy="-4">{formatValue(total, props.format)}</tspan><tspan x={cx} dy="20" className="pie-center-caption">{t("Suma del período")}</tspan></text>;
            }} /> : null}
          </Pie>
          <ChartTooltip content={({ active, payload }) => {
            const entry = payload?.[0];
            const value = Number(entry?.value ?? 0);
            if (!active || !entry) return null;
            return <div className="chart-tooltip pie-tooltip"><span>{String(entry.name)}</span><strong>{exact(value)}</strong><small>{total ? ((value / total) * 100).toFixed(1) : "0"}% {t("del período")}</small></div>;
          }} />
        </PieChart>
      </ChartContainer>
      <div className="pie-detail">
        <div className="pie-summary"><span>{props.unitLabel ?? t("Suma del período")}</span><strong>{exact(total)}</strong><small>{t("Mayor porción")}: {maximum.name} · {exact(maximum.value)}</small></div>
        <ol className="pie-legend">{values.map((row) => <li key={row.name}><span className="pie-swatch" style={{ background: row.color }} /><span>{row.name}</span><span className="pie-part-amount">{exact(row.value)}</span><strong>{total ? ((row.value / total) * 100).toFixed(1) : "0"}%</strong></li>)}</ol>
      </div>
    </div> : <p className="pie-empty">{t("No hay valores positivos para este período.")}</p>}
  </CardFrame>;
}

export function InsightCard({ props }: { props: { eyebrow: string; title: string; body: string; stat: string; actionLabel?: string; actionIntent?: string; span?: string; tone?: string } }) {
  const submit = useDashboardStore((state) => state.submitIntent);
  return (
    <section className={cn("dashboard-card insight-card", spanClass(props.span))}>
      <div className="insight-icon"><CircleAlert size={16} /></div>
      <p className="eyebrow">{props.eyebrow}</p>
      <strong className={cn("insight-stat", props.tone === "negative" && "negative")}>{props.stat}</strong>
      <h2>{props.title}</h2>
      <p className="insight-body">{props.body}</p>
      {props.actionLabel && props.actionIntent ? <button className="text-action" onClick={() => submit(props.actionIntent!, "suggestion")}>{props.actionLabel}<ChevronRight size={14} /></button> : null}
    </section>
  );
}

export function FindingCard({ props }: { props: { label: string; title: string; body: string; value: string; valueLabel: string } }) {
  return <section className="dashboard-card finding-card span-wide"><div><p className="eyebrow">{props.label}</p><h2>{props.title}</h2><p>{props.body}</p></div><div className="finding-value"><strong>{props.value}</strong><span>{props.valueLabel}</span></div></section>;
}

export function CustomerHeader({ props }: { props: { name: string; segment: string; status: string; detail: string } }) {
  return <section className="entity-header span-wide"><div className="entity-monogram">AC</div><div className="entity-copy"><p>{props.segment}</p><h2>{props.name}</h2><span>{props.detail}</span></div><span className="risk-badge">{props.status}</span></section>;
}

export function DataTable({ props }: { props: BaseCardProps & TablePresentation & { data: Record<string, unknown>[]; columns: TableColumn[]; rowAction?: string; currency?: string; total?: number; totals?: Record<string, number> } }) {
  const { t } = useLocale();
  const openCustomer = useDashboardStore((state) => state.openCustomer);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; descending: boolean } | null>(null);
  const [page, setPage] = useState(0);
  const filteredRows = query ? props.data.filter((row) => props.columns.some((column) => String(row[column.key] ?? "").toLocaleLowerCase("es-DO").includes(query.toLocaleLowerCase("es-DO")))) : props.data;
  const visibleRows = sort ? [...filteredRows].sort((left, right) => {
    const a = left[sort.key];
    const b = right[sort.key];
    const comparison = typeof a === "number" && typeof b === "number" ? a - b : String(a ?? "").localeCompare(String(b ?? ""), "es-DO", { numeric: true });
    return sort.descending ? -comparison : comparison;
  }) : filteredRows;
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const activePage = Math.min(page, pageCount - 1);
  const displayedRows = visibleRows.slice(activePage * pageSize, (activePage + 1) * pageSize);
  const toggleSort = (key: string) => { setSort((current) => current?.key === key ? { key, descending: !current.descending } : { key, descending: false }); setPage(0); };
  const totalColumn = mobileTableRecord({}, props.columns, props).primary;
  const cellValue = (row: Record<string, unknown>, column: TableColumn) => formatValue(row[column.key], column.format === "dop" ? "dopExact" : column.format);
  return (
    <CardFrame {...props} className="table-card">
      <div className="erp-table-toolbar">
        <span><span className="erp-source-dot" />{t(`${visibleRows.length} de ${props.data.length} registros`)}</span>
        <label><Search size={14} /><span className="sr-only">{t("Filtrar registros")}</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder={t("Filtrar esta vista…")} /></label>
        <select className="erp-mobile-sort" aria-label={t("Ordenar registros")} value={sort ? `${sort.key}:${sort.descending ? "desc" : "asc"}` : "default"} onChange={(event) => { const [key, direction] = event.target.value.split(":"); setSort(key === "default" ? null : { key, descending: direction === "desc" }); setPage(0); }}>
          <option value="default">{t("Orden original")}</option>{props.columns.flatMap((column) => [<option key={`${column.key}:asc`} value={`${column.key}:asc`}>{column.label} ↑</option>, <option key={`${column.key}:desc`} value={`${column.key}:desc`}>{column.label} ↓</option>])}
        </select>
      </div>
      <div className="table-scroll"><Table className="erp-table"><TableHeader><TableRow>{props.columns.map((column) => <TableHead key={column.key} aria-sort={sort?.key === column.key ? sort.descending ? "descending" : "ascending" : "none"}><button type="button" className="erp-sort-button" onClick={() => toggleSort(column.key)} aria-label={t(`Ordenar por ${column.label}`)}>{column.label}<ArrowUpDown size={11} /></button></TableHead>)}</TableRow></TableHeader><TableBody>{displayedRows.map((row, index) => {
        const acmeRow = String(row.id ?? "").includes("acme");
        const actionable = Boolean(props.rowAction && acmeRow);
        return <TableRow key={String(row.id ?? row.customer ?? index)} className={actionable ? "drilldown-row" : undefined}>{props.columns.map((column) => <TableCell key={column.key} className={cn(column.format === "dop" && "erp-amount", column.key === "status" && "erp-status-cell", column.key === "customer" && actionable && "drilldown-cell")}>{column.key === "status" ? <span className="erp-status">{cellValue(row, column)}</span> : column.key === "customer" && actionable ? <button type="button" className="drilldown-button" onClick={() => openCustomer("acme")} aria-label={t("Abrir detalle del cliente")}><span>{cellValue(row, column)}</span><ChevronRight size={13} /></button> : cellValue(row, column)}</TableCell>)}</TableRow>;
      })}{visibleRows.length === 0 ? <TableRow><TableCell colSpan={props.columns.length}>{t("No hay coincidencias en esta vista.")}</TableCell></TableRow> : null}</TableBody></Table></div>
      <div className="erp-mobile-records">{displayedRows.map((row, index) => {
        const record = mobileTableRecord(row, props.columns, { ...props, rowLabel: props.rowLabel ?? t("Resultado solicitado") });
        return <article key={String(row.id ?? index)} className="erp-mobile-record">
          <div className="erp-mobile-record-head">
            <strong>{record.identity}</strong>
            {record.primary ? <div className="erp-mobile-primary"><span>{record.primary.label}</span><b>{cellValue(row, record.primary)}</b></div> : null}
          </div>
          <div className="erp-mobile-fields">{record.details.map((column) => <div key={column.key}><span>{column.label}</span><strong>{cellValue(row, column)}</strong></div>)}</div>
        </article>;
      })}{visibleRows.length === 0 ? <p className="erp-mobile-empty">{t("No hay coincidencias en esta vista.")}</p> : null}</div>
      {pageCount > 1 ? <div className="erp-table-pagination"><span>{t("Página")} {activePage + 1} {t("de")} {pageCount}</span><div><button type="button" onClick={() => setPage(Math.max(0, activePage - 1))} disabled={activePage === 0}>{t("Anterior")}</button><button type="button" onClick={() => setPage(Math.min(pageCount - 1, activePage + 1))} disabled={activePage >= pageCount - 1}>{t("Siguiente")}</button></div></div> : null}
      {props.totals && !query ? <div className="erp-table-totals" aria-label={t("Totales de las filas visibles")}>{Object.entries(props.totals).map(([key, value]) => {
        const column = props.columns.find((candidate) => candidate.key === key);
        return column ? <div className="erp-table-total-item" key={key}><span>Total {column.label}</span><strong>{formatValue(value, column.format === "dop" ? "dopExact" : column.format)}</strong></div> : null;
      })}</div> : typeof props.total === "number" && !query ? <div className="erp-table-total"><span>{t(`Total de los ${props.data.length} registros`)}</span><strong>{formatValue(props.total, totalColumn?.format === "dop" ? "dopExact" : totalColumn?.format)}</strong></div> : null}
    </CardFrame>
  );
}

export function CustomerRanking({ props }: { props: BaseCardProps & { data: { rank: number; id: string; name: string; segment: string; value: number }[] } }) {
  const { t } = useLocale();
  const maximum = Math.max(...props.data.map((row) => row.value), 1);
  const total = props.data.reduce((sum, row) => sum + row.value, 0);
  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  return <CardFrame {...props} className="customer-ranking-card">
    <div className="customer-ranking-meta"><span>{t(`${props.data.length} clientes identificados`)}</span><span>{t("USD · datos demo")}</span></div>
    <Table className="customer-ranking-table">
      <TableHeader><TableRow>
        <TableHead className="ranking-index">#</TableHead>
        <TableHead>{t("Cliente")}</TableHead>
        <TableHead className="ranking-share">{t("Peso en el grupo")}</TableHead>
        <TableHead className="ranking-amount">{t("Facturación")}</TableHead>
      </TableRow></TableHeader>
      <TableBody>{props.data.length ? props.data.map((row) => <TableRow key={row.id}>
        <TableCell className="ranking-index"><span className="ranking-position">{String(row.rank).padStart(2, "0")}</span></TableCell>
        <TableCell><div className="ranking-identity"><strong title={row.name}>{row.name}</strong><span>{row.segment} · {row.id}</span></div></TableCell>
        <TableCell className="ranking-share"><div className="ranking-share-content"><span className="ranking-track"><span style={{ width: `${(row.value / maximum) * 100}%` }} /></span><span>{total ? `${((row.value / total) * 100).toFixed(1)}%` : "0%"}</span></div></TableCell>
        <TableCell className="ranking-amount">{currency.format(row.value)}</TableCell>
      </TableRow>) : <TableRow><TableCell colSpan={4} className="ranking-empty">{t("No hay clientes para este período.")}</TableCell></TableRow>}</TableBody>
      {props.data.length ? <TableFooter><TableRow><TableCell colSpan={2}>{t("Total del grupo")}</TableCell><TableCell className="ranking-share">100%</TableCell><TableCell className="ranking-amount">{currency.format(total)}</TableCell></TableRow></TableFooter> : null}
    </Table>
  </CardFrame>;
}

export function BillingLedger({ props }: { props: BaseCardProps & { data: { id: string; name: string; segment: string; billedAt: string; billedOn: string; amount: number }[] } }) {
  const { t } = useLocale();
  const total = props.data.reduce((sum, row) => sum + row.amount, 0);
  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  return <CardFrame {...props} className="customer-ranking-card billing-ledger-card">
    <div className="customer-ranking-meta"><span>{t(`${props.data.length} clientes identificados · más reciente primero`)}</span><span>{t("USD · registros simulados")}</span></div>
    <Table className="customer-ranking-table billing-ledger-table">
      <TableHeader><TableRow>
        <TableHead className="ranking-index">#</TableHead>
        <TableHead>{t("Cliente")}</TableHead>
        <TableHead className="ledger-date">{t("Fecha de emisión")}</TableHead>
        <TableHead className="ranking-amount"><span className="ledger-full-label">{t("Importe facturado")}</span><span className="ledger-short-label">{t("Importe")}</span></TableHead>
      </TableRow></TableHeader>
      <TableBody>{props.data.map((row, index) => <TableRow key={`${row.id}-${row.billedAt}`}>
        <TableCell className="ranking-index"><span className="ranking-position">{String(index + 1).padStart(2, "0")}</span></TableCell>
        <TableCell><div className="ranking-identity"><strong title={row.name}>{row.name}</strong><span>{row.segment} · {row.id}</span><time className="ledger-mobile-date" dateTime={row.billedAt}>{row.billedOn}</time></div></TableCell>
        <TableCell className="ledger-date"><time dateTime={row.billedAt}>{row.billedOn}</time></TableCell>
        <TableCell className="ranking-amount">{currency.format(row.amount)}</TableCell>
      </TableRow>)}</TableBody>
      <TableFooter><TableRow><TableCell colSpan={3}>{t(`Total de los ${props.data.length} registros mostrados`)}</TableCell><TableCell className="ranking-amount">{currency.format(total)}</TableCell></TableRow></TableFooter>
    </Table>
  </CardFrame>;
}

function Sparkline({ values, positive }: { values: number[]; positive: boolean }) {
  const width = 104;
  const height = 30;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || 1;
  const points = values.map((value, index) => `${(index / Math.max(1, values.length - 1)) * width},${height - ((value - min) / spread) * (height - 4) - 2}`).join(" ");
  return <svg className={cn("billing-sparkline", positive ? "positive" : "negative")} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Billing trend ${positive ? "up" : "down"}`}><polyline points={points} fill="none" vectorEffect="non-scaling-stroke" /></svg>;
}

export function EntityTrendTable({ props }: { props: BaseCardProps & { data: BillingProfile[] } }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"current" | "change">("current");
  const [selected, setSelected] = useState<string[]>([]);
  const rows = useMemo(() => props.data
    .filter((profile) => `${profile.name} ${profile.segment} ${profile.status}`.toLowerCase().includes(query.toLowerCase()))
    .toSorted((a, b) => sort === "current" ? b.current - a.current : b.change - a.change), [props.data, query, sort]);
  const selectedProfiles = props.data.filter((profile) => selected.includes(profile.id));
  const compareData = selectedProfiles[0]?.history.map((point, index) => ({ month: point.month, ...Object.fromEntries(selectedProfiles.map((profile) => [profile.id, profile.history[index]?.value ?? 0])) })) ?? [];
  const compareConfig = Object.fromEntries(selectedProfiles.map((profile, index) => [profile.id, { label: profile.name, color: ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "#d07a42"][index] }]));
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 4 ? [...current, id] : current);
  return <CardFrame {...props} className="entity-trend-card">
    <div className="entity-explorer-toolbar"><label><Search size={14} /><span className="sr-only">Search customers</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer, segment or status…" /></label><div><span>{rows.length} identified</span><button onClick={() => setSort((current) => current === "current" ? "change" : "current")}><ArrowUpDown size={13} />Sort by {sort === "current" ? "billing" : "change"}</button></div></div>
    {selectedProfiles.length ? <div className="comparison-tray"><div className="comparison-tray-heading"><div><span>Live comparison</span><strong>{selectedProfiles.length === 1 ? "Select another customer" : `${selectedProfiles.length} billing trajectories`}</strong></div><div>{selectedProfiles.map((profile) => <button key={profile.id} onClick={() => toggle(profile.id)}>{profile.name}<X size={11} /></button>)}</div></div>{selectedProfiles.length > 1 ? <ChartContainer config={compareConfig} className="comparison-mini-chart" aria-label="Selected customer billing comparison"><LineChart data={compareData} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}><CartesianGrid vertical={false} stroke="var(--grid-line)" /><XAxis dataKey="month" tickLine={false} axisLine={false} interval="preserveStartEnd" /><YAxis tickLine={false} axisLine={false} width={50} tickFormatter={(value) => formatValue(value, "currency")} /><ChartTooltip content={<ChartTooltipContent formatter={(value) => formatValue(value, "currency")} />} />{selectedProfiles.map((profile) => <Line key={profile.id} name={profile.name} dataKey={profile.id} type="monotone" stroke={`var(--color-${profile.id})`} strokeWidth={2} dot={false} isAnimationActive={false} />)}<ChartLegend verticalAlign="top" height={24} /></LineChart></ChartContainer> : <p className="comparison-hint">Select up to four customers to compare them without leaving this view.</p>}</div> : null}
    <div className="entity-trend-scroll"><table className="entity-trend-table"><thead><tr><th aria-label="Compare" /><th>Customer</th><th>Monthly billing</th><th>Change</th><th>12-month trend</th><th>Status</th></tr></thead><tbody>{rows.map((profile) => { const active = selected.includes(profile.id); return <tr key={profile.id} className={active ? "selected" : undefined}><td><button className="entity-select" aria-label={`${active ? "Remove" : "Add"} ${profile.name} ${active ? "from" : "to"} comparison`} aria-pressed={active} onClick={() => toggle(profile.id)}>{active ? <Check size={12} /> : null}</button></td><td><div className="entity-identity"><span>{profile.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span><div><strong>{profile.name}</strong><em>{profile.segment} · {profile.id}</em></div></div></td><td><strong>{exactUsd.format(profile.current)}</strong><small>{exactUsd.format(profile.annualized)} annualized</small></td><td><span className={profile.change >= 0 ? "positive" : "negative"}>{profile.change >= 0 ? "+" : ""}{profile.change.toFixed(1)}%</span><small>vs previous month</small></td><td><Sparkline values={profile.history.map((point) => point.value)} positive={profile.change >= 0} /></td><td><span className={cn("entity-status", `status-${profile.status}`)}>{profile.status.replace("_", " ")}</span></td></tr>; })}</tbody></table></div>
  </CardFrame>;
}

export function RetentionExplorer({ props }: { props: BaseCardProps & { data: RetentionProfile[] } }) {
  const [groupBy, setGroupBy] = useState<"cohort" | "plan" | "country">("cohort");
  const [cohort, setCohort] = useState("All cohorts");
  const [plan, setPlan] = useState("All plans");
  const [country, setCountry] = useState("All countries");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => props.data.filter((customer) =>
    (cohort === "All cohorts" || customer.cohort === cohort)
    && (plan === "All plans" || customer.plan === plan)
    && (country === "All countries" || customer.country === country)
    && `${customer.name} ${customer.id} ${customer.cohort} ${customer.plan} ${customer.country} ${customer.status}`.toLowerCase().includes(query.toLowerCase())),
  [props.data, cohort, plan, country, query]);
  const groups = useMemo(() => [...new Set(props.data.filter((customer) =>
    (cohort === "All cohorts" || customer.cohort === cohort)
    && (plan === "All plans" || customer.plan === plan)
    && (country === "All countries" || customer.country === country),
  ).map((customer) => customer[groupBy]))].toSorted(), [props.data, cohort, plan, country, groupBy]);
  const groupKeys = useMemo(() => new Map(groups.map((key, index) => [key, `group${index}`])), [groups]);
  const chartData = useMemo(() => props.data.filter((customer) =>
    (cohort === "All cohorts" || customer.cohort === cohort)
    && (plan === "All plans" || customer.plan === plan)
    && (country === "All countries" || customer.country === country),
  ).reduce<Record<string, unknown>[]>((points, customer) => {
    customer.history.forEach((point, index) => {
      const bucket = points[index] ?? { month: point.month };
      if (point.retained !== null) {
        const key = customer[groupBy];
        const group = bucket[key] as { retained: number; eligible: number } | undefined;
        const next = group ?? { retained: 0, eligible: 0 };
        next.eligible += 1;
        if (point.retained) next.retained += 1;
        bucket[key] = next;
      }
      points[index] = bucket;
    });
    return points;
  }, []).map((point) => Object.fromEntries(Object.entries(point).map(([key, value]) => [key === "month" ? key : groupKeys.get(key) ?? key, typeof value === "object" && value !== null ? Math.round(((value as { retained: number; eligible: number }).retained / (value as { retained: number; eligible: number }).eligible) * 1000) / 10 : value]))), [props.data, cohort, plan, country, groupBy, groupKeys]);
  const chartConfig = Object.fromEntries(groups.map((key, index) => [groupKeys.get(key)!, { label: key, color: analyticalSeriesColor(index) }]));
  const selectedProfiles = props.data.filter((customer) => selected.includes(customer.id));
  const comparisonData = selectedProfiles[0]?.history.map((point, index) => ({ month: point.month, ...Object.fromEntries(selectedProfiles.map((customer) => { const historyPoint = customer.history[index]; return [customer.id, historyPoint.retained === null ? null : historyPoint.retained ? 100 : 0]; })) })) ?? [];
  const comparisonConfig = Object.fromEntries(selectedProfiles.map((customer, index) => [customer.id, { label: customer.name, color: analyticalSeriesColor(index) }]));
  const activeCount = filtered.filter((customer) => customer.status !== "canceled").length;
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 4 ? [...current, id] : current);
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const distinct = (key: "cohort" | "plan" | "country") => [...new Set(props.data.map((customer) => customer[key]))].toSorted();
  return <CardFrame {...props} className="retention-explorer-card">
    <div className="retention-explorer-summary"><div><strong>{filtered.length.toLocaleString()}</strong><span>identified customers</span></div><div><strong>{activeCount.toLocaleString()}</strong><span>not canceled in latest month</span></div><div><strong>{selectedProfiles.length}/4</strong><span>customers compared</span></div></div>
    <div className="retention-explorer-controls">
      <label>Group trend by<select value={groupBy} onChange={(event) => setGroupBy(event.target.value as typeof groupBy)}><option value="cohort">Signup cohort</option><option value="plan">Plan</option><option value="country">Country</option></select></label>
      <label>Signup cohort<select value={cohort} onChange={(event) => { setCohort(event.target.value); setPage(0); }}><option>All cohorts</option>{distinct("cohort").map((value) => <option key={value}>{value}</option>)}</select></label>
      <label>Plan<select value={plan} onChange={(event) => { setPlan(event.target.value); setPage(0); }}><option>All plans</option>{distinct("plan").map((value) => <option key={value}>{value}</option>)}</select></label>
      <label>Country<select value={country} onChange={(event) => { setCountry(event.target.value); setPage(0); }}><option>All countries</option>{distinct("country").map((value) => <option key={value}>{value}</option>)}</select></label>
      <label className="retention-search"><Search size={14} /><span className="sr-only">Search customers</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Find a customer…" /></label>
    </div>
    <div className="retention-chart-heading"><div><strong>Monthly retention by {groupBy === "cohort" ? "signup cohort" : groupBy}</strong><span>Eligible customers retained with positive MRR</span></div><span>{groups.length} groups</span></div>
    {groups.length ? <ChartContainer config={chartConfig} className="retention-overview-chart" aria-label={`Monthly retention by ${groupBy}`}><LineChart data={chartData} margin={{ top: 9, right: 8, bottom: 0, left: 0 }}><CartesianGrid vertical={false} stroke="var(--grid-line)" /><XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" /><YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={42} tickFormatter={(value) => `${value}%`} /><ChartTooltip content={<ChartTooltipContent formatter={(value) => `${Number(value).toFixed(1)}%`} />} /><ChartLegend verticalAlign="top" height={32} />{groups.map((group) => <Line key={group} name={group} dataKey={groupKeys.get(group)} type="monotone" connectNulls={false} stroke={`var(--color-${groupKeys.get(group)})`} strokeWidth={2} dot={false} activeDot={{ r: 3 }} isAnimationActive={false} />)}</LineChart></ChartContainer> : <p className="retention-empty">No customers match these filters.</p>}
    {selectedProfiles.length ? <div className="retention-comparison"><header><div><strong>Individual customer histories</strong><span>Positive MRR = retained · before signup = not eligible</span></div><div>{selectedProfiles.map((customer) => <button key={customer.id} onClick={() => toggle(customer.id)}>{customer.name}<X size={12} /></button>)}</div></header><ChartContainer config={comparisonConfig} className="retention-compare-chart" aria-label="Selected customers monthly retention"><LineChart data={comparisonData} margin={{ top: 7, right: 8, bottom: 0, left: 0 }}><CartesianGrid vertical={false} stroke="var(--grid-line)" /><XAxis dataKey="month" tickLine={false} axisLine={false} interval="preserveStartEnd" /><YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={42} tickFormatter={(value) => `${value}%`} /><ChartTooltip content={<ChartTooltipContent formatter={(value) => value == null ? "Not yet eligible" : `${Number(value)}%`} />} />{selectedProfiles.map((customer) => <Line key={customer.id} name={customer.name} dataKey={customer.id} type="stepAfter" connectNulls={false} stroke={`var(--color-${customer.id})`} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />)}</LineChart></ChartContainer></div> : null}
    <div className="retention-table-heading"><div><strong>Customer-level evidence</strong><span>Select up to four customers to compare histories</span></div><span>{filtered.length ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, filtered.length)} of ${filtered.length.toLocaleString()}` : "0 results"}</span></div>
    <div className="retention-table-scroll"><table className="retention-table"><thead><tr><th aria-label="Compare" /><th>Customer</th><th>Signup cohort</th><th>Plan</th><th>Country</th><th>Eligible months retained</th><th>Status</th></tr></thead><tbody>{pageRows.map((customer) => { const active = selected.includes(customer.id); const eligible = customer.history.filter((point) => point.retained !== null); const rate = eligible.length ? eligible.filter((point) => point.retained).length / eligible.length * 100 : 0; return <tr key={customer.id}><td><button className="retention-select" aria-label={`${active ? "Remove" : "Add"} ${customer.name} ${active ? "from" : "to"} comparison`} aria-pressed={active} onClick={() => toggle(customer.id)}>{active ? <Check size={12} /> : null}</button></td><td><div className="retention-identity"><strong>{customer.name}</strong><small>{customer.id}</small></div></td><td>{customer.cohort}</td><td>{customer.plan}</td><td>{customer.country}</td><td><span className="retention-rate-track"><i style={{ width: `${rate}%` }} /></span><strong>{rate.toFixed(0)}%</strong></td><td><span className={`entity-status status-${customer.status}`}>{customer.status.replace("_", " ")}</span></td></tr>; })}{!pageRows.length ? <tr><td colSpan={7} className="retention-no-results">No customers match these filters.</td></tr> : null}</tbody></table></div>
    <footer className="retention-pagination"><span>Retention is a demo proxy derived from monthly recurring revenue, not an Odoo churn event.</span><div><button disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</button><span>Page {page + 1} of {pageCount}</span><button disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Next</button></div></footer>
  </CardFrame>;
}

export function SegmentTable({ props }: { props: BaseCardProps & { data: Record<string, unknown>[] } }) {
  const navigate = useDashboardStore((state) => state.navigate);
  return <CardFrame {...props}><div className="segment-list">{props.data.map((item) => {
    const actionable = item.name === "Enterprise";
    const content = <>
      <span>{String(item.name)}</span>
      <strong>{formatValue(item.value as number, "currency")}</strong>
      <em className={Number(item.change) < 0 ? "negative" : "positive"}>{Number(item.change) > 0 ? "+" : ""}{String(item.change)}%</em>
      {actionable ? <ChevronRight size={14} /> : <span aria-hidden="true" />}
    </>;
    return actionable
      ? <button key={String(item.name)} onClick={() => navigate("revenue", "Enterprise")}>{content}</button>
      : <div key={String(item.name)} className="segment-row-static">{content}</div>;
  })}</div></CardFrame>;
}

export function MovementCard({ props }: { props: BaseCardProps & { data: Record<string, unknown>[] } }) {
  return <CardFrame {...props}><div className="movement-list">{props.data.map((item, index) => <div key={String(item.name)}><span className="movement-index">0{index + 1}</span><span>{String(item.name)}</span><strong className={Number(item.value) < 0 ? "negative" : ""}>{formatValue(item.value as number, "currency")}</strong></div>)}</div></CardFrame>;
}

export function ContributionCard({ props }: { props: BaseCardProps & { data: Record<string, unknown>[]; total: number } }) {
  return <CardFrame {...props}><div className="contribution-list">{props.data.map((item) => { const value = Number(item.value); return <div key={String(item.name)}><div><span>{String(item.name)}</span><strong>{formatValue(value, "currency")}</strong></div><div className="contribution-track"><span style={{ width: `${Math.min(100, (value / props.total) * 100)}%` }} /></div></div>; })}</div></CardFrame>;
}

export function SignalList({ props }: { props: BaseCardProps & { items: { label: string; value: string; detail: string }[] } }) {
  return <CardFrame {...props}><div className="signal-list">{props.items.map((item) => <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong><em>{item.detail}</em></div>)}</div></CardFrame>;
}

export function TimelineCard({ props }: { props: BaseCardProps & { data: Record<string, unknown>[] } }) {
  return <CardFrame {...props}><ol className="timeline-list">{props.data.map((item) => <li key={String(item.date) + String(item.title)}><span className="timeline-dot" /><time>{String(item.date)}</time><div><strong>{String(item.title)}</strong><p>{String(item.detail)}</p></div></li>)}</ol></CardFrame>;
}

export function FunnelCard({ props }: { props: BaseCardProps & { data: Record<string, unknown>[] } }) {
  const max = Number(props.data[0]?.value ?? 1);
  return <CardFrame {...props}><div className="funnel-list">{props.data.map((item, index) => <div key={String(item.stage)}><span>{String(item.stage)}</span><div className="funnel-track"><span style={{ width: `${Math.max(9, Number(item.value) / max * 100)}%` }} /></div><strong>{formatValue(item.value as number)}</strong>{index > 0 ? <em>{((Number(item.value) / Number(props.data[index - 1].value)) * 100).toFixed(1)}%</em> : <em>100%</em>}</div>)}</div></CardFrame>;
}

export function CohortCard({ props }: { props: BaseCardProps & { data: Record<string, unknown>[] } }) {
  return <CardFrame {...props}><div className="cohort-grid"><span>Cohort</span><span>M1</span><span>M3</span><span>M6</span>{props.data.flatMap((row) => [<strong key={`${row.cohort}-c`}>{String(row.cohort)}</strong>, ...["m1", "m3", "m6"].map((key) => <em key={`${row.cohort}-${key}`} style={{ opacity: Number(row[key]) ? 0.35 + Number(row[key]) / 155 : 0.08 }}>{Number(row[key]) ? `${row[key]}%` : "—"}</em>)])}</div></CardFrame>;
}

export function ComparisonSummary({ props }: { props: { label: string; value: string; delta: string; detail: string; tone: string } }) {
  return <section className="dashboard-card comparison-summary"><p>{props.label}</p><strong>{props.value}</strong><span className={props.tone === "negative" ? "negative" : "positive"}>{props.delta}</span><small>{props.detail}</small></section>;
}
