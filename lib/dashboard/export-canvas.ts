"use client";

export async function exportCanvasImage() {
  const target = document.getElementById("canvas-export-target");
  if (!target) throw new Error("Primero crea una vista para exportarla.");
  await document.fonts.ready;
  const { toPng } = await import("html-to-image");
  const background = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
  const url = await toPng(target, {
    pixelRatio: 2,
    backgroundColor: background || "#f7f7f6",
    filter: (node) => !(node instanceof Element && (node.hasAttribute("data-export-ignore") || node.matches(".block-controls, .recharts-tooltip-wrapper, .erp-table-toolbar, .erp-table-pagination, .erp-sort-button svg"))),
  });
  const link = document.createElement("a");
  link.href = url;
  link.download = "zero-dash-lienzo.png";
  document.body.append(link);
  link.click();
  // Retain the anchor until the browser has begun its download.
  setTimeout(() => link.remove(), 1000);
}
