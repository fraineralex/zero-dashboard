"use client";

import type { z } from "zod";
import { CartesianGrid, LabelList, Scatter, ScatterChart, XAxis, YAxis } from "recharts";
import { CardFrame } from "./primitives";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import type { scatterPropsSchema } from "@/lib/dashboard/catalog";
import { analyticalSeriesColor } from "@/lib/dashboard/chart-palette";
import { formatValue } from "@/lib/dashboard/value-format";

type Props = z.infer<typeof scatterPropsSchema>;
type Point = Props["data"][number];
function PointTooltip({ active, payload, props }: { active?: boolean; payload?: readonly { payload?: Point }[]; props: Props }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const exact = (value: number, format: string) => formatValue(value, format === "dop" ? "dopExact" : format);
  return <div className="rounded-md border border-border bg-background p-3 text-xs shadow-xl">
    <p className="mb-2 font-medium">{point.rank}. {point.name}</p>
    <p>{props.xLabel}: <strong>{exact(point.x, props.xFormat)}</strong></p>
    <p>{props.yLabel}: <strong>{exact(point.y, props.yFormat)}</strong></p>
  </div>;
}

export function ScatterChartCard({ props }: { props: Props }) {
  return <CardFrame {...props}>
    <div className="mb-3 flex flex-wrap justify-between gap-2 px-4 pt-2 text-xs text-muted-foreground"><span>X · {props.xLabel}{props.xFormat === "dop" ? " (RD$)" : ""}</span><span>Y · {props.yLabel}{props.yFormat === "dop" ? " (RD$)" : ""}</span></div>
    <ChartContainer config={{ points: { label: props.title, color: analyticalSeriesColor(1) } }} className="chart-standard" aria-label={`${props.title}; eje X ${props.xLabel}; eje Y ${props.yLabel}; identidades y valores en la tabla siguiente`}>
      <ScatterChart accessibilityLayer margin={{ top: 20, right: 24, bottom: 12, left: 0 }}>
        <CartesianGrid stroke="var(--grid-line)" />
        <XAxis type="number" dataKey="x" name={props.xLabel} tickLine={false} axisLine={false} minTickGap={32} tickFormatter={(value) => formatValue(value, props.xFormat)} />
        <YAxis type="number" dataKey="y" name={props.yLabel} tickLine={false} axisLine={false} width={props.yFormat === "dop" ? 84 : 54} tickFormatter={(value) => formatValue(value, props.yFormat)} />
        <ChartTooltip cursor={{ strokeDasharray: "3 3" }} content={<PointTooltip props={props} />} />
        <Scatter name={props.title} data={props.data} fill="var(--color-points)" isAnimationActive={false}>
          <LabelList dataKey="rank" position="top" className="chart-value-label" />
        </Scatter>
      </ScatterChart>
    </ChartContainer>
  </CardFrame>;
}
