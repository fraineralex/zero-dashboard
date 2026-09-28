"use client";

import { CardFrame } from "@/components/dashboard/primitives";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type MatrixProps = {
  title: string; description?: string; span?: string;
  rowLabel: string; columnLabel: string; measureLabel: string;
  columns: string[]; rows: { label: string; values: (number | null)[] }[];
  mode: "matrix" | "heatmap"; format: "dop" | "number";
  rowTotals?: number[]; columnTotals?: number[]; total?: number;
};

export function MatrixCard({ props }: { props: MatrixProps }) {
  const formatter = new Intl.NumberFormat("es-DO", props.format === "dop"
    ? { style: "currency", currency: "DOP", maximumFractionDigits: 2 }
    : { maximumFractionDigits: 2 });
  const format = (value: number | null) => value === null ? "—" : formatter.format(value);
  const values = props.rows.flatMap((row) => row.values).filter((value): value is number => value !== null);
  const peak = Math.max(0, ...values.map(Math.abs));
  const heatColor = (value: number | null) => props.mode !== "heatmap" || value === null || !peak ? undefined
    : `color-mix(in oklab, ${value < 0 ? "var(--negative)" : "hsl(var(--chart-2))"} ${8 + Math.abs(value) / peak * 24}%, var(--panel))`;
  const hasTotals = props.rowTotals !== undefined && props.columnTotals !== undefined && props.total !== undefined;

  return <CardFrame title={props.title} description={props.description} span={props.span} className="matrix-card">
    <div className="matrix-body">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>{props.rowLabel} × {props.columnLabel} · {props.measureLabel}</span>
      {props.mode === "heatmap" ? <span>Intensidad según magnitud · {format(0)} a {format(peak)}{values.some((value) => value < 0) ? " · negativos en rojo" : ""}</span> : null}
    </div>
    <Table aria-label={`${props.measureLabel} por ${props.rowLabel} y ${props.columnLabel}`}>
      <TableHeader><TableRow>
        <TableHead scope="col" className="sticky left-0 z-10 min-w-40 bg-card capitalize">{props.rowLabel}</TableHead>
        {props.columns.map((column) => <TableHead scope="col" key={column} className="min-w-32 text-right">{column || "Sin identificar"}</TableHead>)}
        {hasTotals ? <TableHead scope="col" className="text-right">Total visible</TableHead> : null}
      </TableRow></TableHeader>
      <TableBody>{props.rows.map((row, rowIndex) => <TableRow key={row.label}>
        <TableHead scope="row" className="sticky left-0 z-10 bg-card font-medium text-foreground">{row.label || "Sin identificar"}</TableHead>
        {row.values.map((value, index) => <TableCell key={props.columns[index]} className="whitespace-nowrap text-right text-foreground tabular-nums" style={{ backgroundColor: heatColor(value) }} title={`${row.label} · ${props.columns[index]}: ${value === null ? "Sin registros para esta combinación" : format(value)}`}>
          {format(value)}
        </TableCell>)}
        {hasTotals ? <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">{format(props.rowTotals![rowIndex])}</TableCell> : null}
      </TableRow>)}</TableBody>
      {hasTotals ? <TableFooter><TableRow>
        <TableHead scope="row" className="sticky left-0 z-10 bg-card text-foreground">Total visible</TableHead>
        {props.columnTotals!.map((value, index) => <TableCell key={props.columns[index]} className="whitespace-nowrap text-right tabular-nums">{format(value)}</TableCell>)}
        <TableCell className="whitespace-nowrap text-right tabular-nums">{format(props.total!)}</TableCell>
      </TableRow></TableFooter> : null}
    </Table>
    <p className="mt-3 text-xs text-muted-foreground">— Sin registros para esa combinación, no equivale a cero.{!hasTotals ? " No se suman promedios ni medidas no aditivas." : " Totales de los grupos visibles."}</p>
    </div>
  </CardFrame>;
}
