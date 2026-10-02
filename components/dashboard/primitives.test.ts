import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PieChartCard } from "./primitives";

describe("pie values without hover", () => {
  const render = (data: { name: string; value: number }[]) => renderToStaticMarkup(createElement(PieChartCard, {
    props: { title: "Payroll", data, nameKey: "name", valueKey: "value", format: "dop", chartStyle: "donut" },
  }));

  it("shows identities, exact amounts, shares and total outside the tooltip", () => {
    const html = render([{ name: "Ventas", value: 208224 }, { name: "Compras", value: 198644 }]);
    expect(html).toContain("Ventas");
    expect(html).toContain("RD$208,224");
    expect(html).toContain("RD$198,644");
    expect(html).toContain("RD$406,868");
    expect(html).toContain("51.2%");
    expect(html).toContain("48.8%");
  });

  it("keeps zero and tiny categories identifiable in the visible legend", () => {
    const html = render([{ name: "Principal", value: 100000 }, { name: "Pequeña", value: 1 }, { name: "Sin costo", value: 0 }]);
    expect(html).toContain("Pequeña");
    expect(html).toContain("Sin costo");
    expect(html).toContain("RD$1");
    expect(html).toContain("RD$0");
    expect(html).toContain("0.0%");
  });

  it("does not draw a fictional distribution for an all-zero period", () => {
    expect(render([{ name: "Ventas", value: 0 }])).toContain("pie-empty");
  });
});
