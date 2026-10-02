"use client";
import { useLocale } from "@/lib/dashboard/use-locale";

import { Download, ImageDown, Printer } from "lucide-react";
import { useRef, useState } from "react";
import { exportCanvasImage } from "@/lib/dashboard/export-canvas";

export function ExportControl({ disabled }: { disabled: boolean }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const image = async () => {
    if (busy || disabled) return;
    setBusy(true);
    setError(null);
    try { await exportCanvasImage(); menu.current?.removeAttribute("open"); }
    catch (error) { setError(error instanceof Error ? error.message : "No pude exportar el lienzo."); }
    finally { setBusy(false); }
  };
  return <details className="export-control" ref={menu} onKeyDown={(event) => { if (event.key === "Escape") menu.current?.removeAttribute("open"); }}>
    <summary aria-label={t("Exportar lienzo")}><Download size={14} /><span>{t("Exportar")}</span></summary>
    <div className="export-menu">
      <strong>{t("Tu lienzo, listo para compartir")}</strong>
      <button type="button" onClick={() => void image()} disabled={busy || disabled}><ImageDown size={15} /><span>{busy ? t("Creando imagen…") : t("Descargar PNG")}<small>{t("Imagen de alta resolución")}</small></span></button>
      <button type="button" disabled={busy || disabled} onClick={() => { menu.current?.removeAttribute("open"); window.print(); }}><Printer size={15} /><span>{t("PDF / imprimir")}<small>{t("Guarda como PDF desde tu navegador")}</small></span></button>
      <p>{t("Incluye el lienzo y las filas mostradas.")}</p>
      {error ? <p className="export-error" role="alert">{error}</p> : null}
    </div>
  </details>;
}
