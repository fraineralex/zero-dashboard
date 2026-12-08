"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, ArrowUpRight, CircleAlert, Command, LayoutGrid, Moon, RotateCcw, Send, Settings2, Sparkles, Sun, X } from "lucide-react";
import dynamic from "next/dynamic";
import { type CSSProperties, type FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ExportControl } from "@/components/dashboard/export-control";
import { localizeSpec } from "@/lib/dashboard/locale";
import { useLocale } from "@/lib/dashboard/use-locale";
import { SHOWCASE_VIEWS } from "@/lib/dashboard/showcase";
import { cn } from "@/lib/utils";
import { useVox } from "@/lib/voice/use-vox";
import { useDashboardStore } from "@/store/dashboard-store";

const DashboardRenderer = dynamic(() => import("@/components/dashboard/registry").then((module) => module.DashboardRenderer), { ssr: false });

const viewGroups = [
  { label: "Compras y ventas", description: "Pedidos, proveedores y productos vendidos", items: ["Últimas 10 órdenes de compra a proveedores", "Últimas 10 órdenes de venta", "Compara compras y ventas", "Compras por proveedor", "Gráfico de tarta de los productos más vendidos"] },
  { label: "Clientes y facturación", description: "Identidades, importes y período exacto", items: ["Muéstrame los clientes que más facturaron hoy", "Gráfico de barras de facturas pendientes por cliente", "Últimas facturas de clientes"] },
  { label: "Nómina y personas", description: "Costo, variación y obligaciones patronales", items: ["Porcentaje de crecimiento de nómina del mes anterior respecto al mes actual", "Cuánto estoy pagando en nómina al mes", "Cuánto suman los pagos de impuestos de nómina por parte de la empresa", "Últimos registros de asistencia"] },
  { label: "Crédito, caja e inventario", description: "Documentos, consumo y existencias", items: ["Qué monto se le ha hecho notas de crédito este mes y cuáles han sido consumidas de ellas", "Muestra ventas de punto de venta por método de pago en gráfico de tarta", "Muéstrame los 5 tickets POS más recientes", "Productos sin stock", "Productos con inventario bajo"] },
  { label: "Contabilidad", description: "Asientos y obligaciones identificables", items: ["Últimos 10 asientos contables", "Últimas facturas de proveedores"] },
];

function Wordmark() {
  return <div className="wordmark"><span className="wordmark-mark"><i /><i /></span><strong>Zero</strong><span>Dash</span></div>;
}

const subscribeToTheme = (callback: () => void) => { window.addEventListener("zero-theme-change", callback); return () => window.removeEventListener("zero-theme-change", callback); };
const getTheme = (): "light" | "dark" => document.documentElement.dataset.theme === "light" ? "light" : "dark";

function ThemeToggle() {
  const { t } = useLocale();
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "dark");
  useLayoutEffect(() => {
    const saved = window.localStorage.getItem("zero-theme");
    const resolved = saved === "light" || saved === "dark" ? saved : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.dataset.theme = resolved;
    window.dispatchEvent(new Event("zero-theme-change"));
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("zero-theme", next);
    window.dispatchEvent(new Event("zero-theme-change"));
  };
  const light = theme === "light";
  return <button className="icon-button theme-toggle" aria-label={light ? t("Activar modo oscuro") : t("Activar modo claro")} title={light ? t("Activar modo oscuro") : t("Activar modo claro")} onClick={toggle}>{light ? <Moon size={15} /> : <Sun size={15} />}</button>;
}

function DeveloperPanel() {
  const { t } = useLocale();
  const open = useDashboardStore((state) => state.developerMode);
  const setOpen = useDashboardStore((state) => state.setDeveloperMode);
  const diagnostics = useDashboardStore((state) => state.diagnostics);
  const context = useDashboardStore((state) => state.context);
  return <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay className="dialog-overlay subtle" /><Dialog.Content className="developer-panel"><Dialog.Description className="sr-only">{t("Inspecciona el modo de composición, candidatos resueltos, componentes seleccionados, contexto y tiempos.")}</Dialog.Description><div className="developer-heading"><div><p>{t("Inspector de composición")}</p><Dialog.Title>{t("Modo desarrollador")}</Dialog.Title></div><Dialog.Close aria-label={t("Cerrar modo desarrollador")}><X size={16} /></Dialog.Close></div><div className="developer-section"><span>{t("Origen de entrada")}</span><strong>{diagnostics.source}</strong><span>{t("Modo de composición")}</span><strong>{diagnostics.mode}</strong><span>{t("Distribución")}</span><strong>{diagnostics.layout}</strong><span>{t("Candidatos resueltos")}</span><strong>{diagnostics.candidateCount || t("Predeterminado determinista")}</strong>{diagnostics.uiMemory ? <><span>{t("Decisión de UI Memory")}</span><strong>{diagnostics.uiMemory.decision}</strong><span>{t("Origen de la decisión")}</span><strong>{diagnostics.uiMemory.source}</strong>{diagnostics.uiMemory.recipeId ? <><span>{t("Receta")}</span><strong>{diagnostics.uiMemory.recipeId} v{diagnostics.uiMemory.recipeVersion}</strong></> : null}</> : null}</div><div className="developer-section"><p className="developer-label">{t("Tiempos medidos")}</p><span>{t("Resolución")}</span><strong>{diagnostics.resolverMs} ms</strong><span>{t("Primer spec válido")}</span><strong>{diagnostics.firstSpecMs} ms</strong><span>{t("Total")}</span><strong>{diagnostics.totalMs} ms</strong></div><div className="developer-section"><p className="developer-label">{t("Contexto analítico")}</p><pre>{JSON.stringify(context, null, 2)}</pre></div><div className="developer-components"><p>{t("Componentes seleccionados")} · {diagnostics.selectedComponents.length}</p><div>{diagnostics.selectedComponents.map((component, index) => <span key={`${component}-${index}`}>{component}</span>)}</div></div><p className="developer-note">{t("El lienzo se recompone con componentes aprobados y datos verificados. El modelo no genera JSX ni importes arbitrarios.")}</p></Dialog.Content></Dialog.Portal></Dialog.Root>;
}

function VoxControl() {
  const { locale, t } = useLocale();
  const submitIntent = useDashboardStore((state) => state.submitIntent);
  const status = useDashboardStore((state) => state.status);
  const onFinal = useCallback((text: string) => submitIntent(text, "voice"), [submitIntent]);
  const vox = useVox(onFinal, status === "composing", locale);
  const { active, stop } = vox;
  const start = vox.start;
  useEffect(() => {
    const activate = () => start();
    window.addEventListener("zero-voice-start", activate);
    return () => window.removeEventListener("zero-voice-start", activate);
  }, [start]);
  const state = vox.processing || status === "composing" ? "working" : vox.listening ? "listening" : "connecting";
  const label = state === "working" ? "Transformando tu vista" : state === "listening" ? "Te escucho" : "Preparando la escucha";
  useEffect(() => {
    if (!active) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") stop(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [active, stop]);
  return <>
    <button type="button" className={cn("composer-voice", vox.active && "active")} onClick={vox.active ? vox.stop : vox.start} aria-label={vox.active ? t("Terminar modo voz") : t("Activar modo voz")} aria-pressed={vox.active} disabled={!vox.active && status === "composing"} title={t("Modo voz")}>
      <span className="voice-mini-orb" aria-hidden="true" /><span>{t("Voz")}</span>
    </button>
    {vox.active || vox.error ? createPortal(<>
      <aside className="voice-float" aria-label={t("Modo voz")} data-state={state} data-speaking={vox.level > 0.05 && vox.listening} style={{ "--voice-level": vox.listening ? vox.level : 0 } as CSSProperties}>
        <button type="button" className="voice-floating-button" aria-label={t(vox.error ? "Cerrar modo voz" : "Terminar modo voz")} title={t(vox.error ? "Cerrar modo voz" : "Terminar modo voz")} onClick={() => { vox.stop(); vox.clearError(); }}>
          <span className="voice-orb" aria-hidden="true"><div /><div /><div /></span><span className="voice-orb-stop"><X size={18} /></span>
        </button>
        <span className="voice-float-state" role="status">{t(vox.error ? "No pude conectar la voz" : label)}</span>
      </aside>
      {vox.transcript || vox.error ? <div className="voice-subtitles" role={vox.error ? "alert" : "status"} aria-live="polite"><span>{vox.error ? t(vox.error) : vox.transcript}</span></div> : null}
    </>, document.body) : null}
  </>;
}

function HeaderComposer() {
  const { t } = useLocale();
  const submitIntent = useDashboardStore((state) => state.submitIntent);
  const cancelComposition = useDashboardStore((state) => state.cancelComposition);
  const status = useDashboardStore((state) => state.status);
  const setCommandOpen = useDashboardStore((state) => state.setCommandOpen);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent) => { event.preventDefault(); const next = value.trim(); if (!next || status === "composing") return; void submitIntent(next, "text"); setValue(""); };
  useEffect(() => { const onKeyDown = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); inputRef.current?.focus(); } }; window.addEventListener("keydown", onKeyDown); return () => window.removeEventListener("keydown", onKeyDown); }, []);
  return <form className="header-composer" onSubmit={submit}><Command size={15} /><label className="sr-only" htmlFor="canvas-intent">{t("¿Qué quieres ver?")}</label><input ref={inputRef} id="canvas-intent" value={value} onChange={(event) => setValue(event.target.value)} placeholder={t("Pide, compara o cambia lo que quieras ver…")} maxLength={500} autoComplete="off" /><button type="button" className="library-trigger" aria-label={t("Ideas")} onClick={() => setCommandOpen(true)}><LayoutGrid size={14} /><span>{t("Ideas")}</span></button><VoxControl />{status === "composing" ? <button type="button" className="header-submit cancel" onClick={cancelComposition}>{t("Detener")}</button> : <button type="submit" className="header-submit" disabled={!value.trim()} aria-label={t("Crear vista")}><Send size={14} /></button>}</form>;
}

function EmptyCanvas() {
  const { t } = useLocale();
  const submitIntent = useDashboardStore((state) => state.submitIntent);
  const status = useDashboardStore((state) => state.status);
  const cancel = useDashboardStore((state) => state.cancelComposition);
  const [value, setValue] = useState("");
  const busy = status === "composing";
  const submit = (event: FormEvent) => { event.preventDefault(); if (value.trim() && !busy) void submitIntent(value, "text"); };
  return <section className="zero-welcome">
    <span className="welcome-eyebrow"><span />{t("Un dashboard sin dashboard")}</span>
    <h1>{t("¿Qué quieres ver")}<br /><span>{t("el día de hoy?")}</span></h1>
    <p>{t("Haz una pregunta o prueba una de abajo.")}</p>
    <form className="welcome-composer" onSubmit={submit}><Sparkles size={19} /><label htmlFor="welcome-intent" className="sr-only">{t("Describe lo que quieres ver hoy")}</label><input id="welcome-intent" value={value} onChange={(event) => setValue(event.target.value)} placeholder={t("Por ejemplo, ¿quiénes son mis mejores clientes?")} maxLength={500} autoComplete="off" disabled={busy} /><button type="button" className="welcome-voice" onClick={() => window.dispatchEvent(new Event("zero-voice-start"))} disabled={busy}><span className="voice-mini-orb" />{t("Usar voz")}</button><button type={busy ? "button" : "submit"} className="welcome-submit" aria-label={busy ? t("Detener generación") : t("Crear mi vista")} onClick={busy ? cancel : undefined} disabled={!busy && !value.trim()}>{busy ? <X size={18} /> : <ArrowUpRight size={20} />}</button></form>
    <div className="welcome-examples">{SHOWCASE_VIEWS.map((view, index) => <button key={view.id} onClick={() => void submitIntent(t(view.intent), "suggestion")} disabled={busy}><span className="example-number">0{index + 1}</span><strong>{t(view.label)}</strong><span>{t(view.kind)}<ArrowUpRight size={13} /></span></button>)}</div>
    <footer>{t("Texto o voz · Datos de una empresa ficticia · Tú eliges la vista")}</footer>
  </section>;
}

function CommandCenter() {
  const { t } = useLocale();
  const open = useDashboardStore((state) => state.commandOpen);
  const setOpen = useDashboardStore((state) => state.setCommandOpen);
  const submitIntent = useDashboardStore((state) => state.submitIntent);
  const status = useDashboardStore((state) => state.status);
  const [value, setValue] = useState("");
  const submit = (intent: string) => { const next = intent.trim(); if (!next || status === "composing") return; void submitIntent(next, "suggestion"); setValue(""); };
  return <Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Portal><Dialog.Overlay className="dialog-overlay" /><Dialog.Content className="view-library"><div className="library-heading"><div><span><Sparkles size={12} /> {t("Inteligencia de negocio")}</span><Dialog.Title>{t("Crea una vista")}</Dialog.Title><Dialog.Description>{t("Empieza con una idea y hazla tuya.")}</Dialog.Description></div><Dialog.Close aria-label={t("Cerrar biblioteca")}><X size={17} /></Dialog.Close></div><form className="library-composer" onSubmit={(event) => { event.preventDefault(); submit(value); }}><Command size={16} /><label htmlFor="library-intent" className="sr-only">{t("Describe una pregunta o visualización…")}</label><input id="library-intent" autoFocus value={value} onChange={(event) => setValue(event.target.value)} placeholder={t("Describe una pregunta o visualización…")} /><button aria-label={t("Crear vista")} disabled={!value.trim()}><span>{t("Crear vista")}</span><ArrowUpRight size={14} /></button></form><div className="view-groups">{viewGroups.map((group, index) => <section key={t(group.label)}><span>0{index + 1}</span><div><h3>{t(group.label)}</h3><p>{t(group.description)}</p></div><div className="view-options">{group.items.map((item) => <button key={item} onClick={() => submit(item)}><span>{t(item)}</span><ArrowUpRight size={13} /></button>)}</div></section>)}</div><footer className="library-footer"><span>{t("Cada vista se puede editar en el lienzo.")}</span><span>{t("Eliminar · duplicar · redimensionar · recombinar")}</span></footer></Dialog.Content></Dialog.Portal></Dialog.Root>;
}

export function DashboardApp() {
  const { locale, t, setLocale } = useLocale();
  const spec = useDashboardStore((state) => state.spec);
  const revision = useDashboardStore((state) => state.revision);
  const status = useDashboardStore((state) => state.status);
  const error = useDashboardStore((state) => state.error);
  const history = useDashboardStore((state) => state.history);
  const lastIntent = useDashboardStore((state) => state.lastIntent);
  const goBack = useDashboardStore((state) => state.goBack);
  const resetCanvas = useDashboardStore((state) => state.resetCanvas);
  const setDeveloperMode = useDashboardStore((state) => state.setDeveloperMode);
  const setCommandOpen = useDashboardStore((state) => state.setCommandOpen);
  const blockCount = spec.elements[spec.root]?.children?.length ?? 0;
  const displaySpec = localizeSpec(spec, locale);
  const rememberedRecipe = spec.state?.uiMemory as { recipeName?: string; recipeVersion?: number } | undefined;
  const previousBlockCount = useRef(blockCount);
  const resultAnchor = useRef<HTMLDivElement>(null);
  useEffect(() => { const onKeyDown = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "d") { event.preventDefault(); setDeveloperMode(true); } }; window.addEventListener("keydown", onKeyDown); return () => window.removeEventListener("keydown", onKeyDown); }, [setDeveloperMode]);
  const announcement = useMemo(() => {
    if (status === "composing") return t("Preparando tu vista");
    if (error) return t(error);
    if (!blockCount) return "";
    const title = String(displaySpec.elements[displaySpec.root]?.props.title ?? t("Vista lista"));
    return `${title}. ${blockCount} ${t("bloques")}.`;
  }, [status, error, blockCount, displaySpec, t]);
  useEffect(() => {
    if (previousBlockCount.current === 0 && blockCount > 0) resultAnchor.current?.focus();
    previousBlockCount.current = blockCount;
  }, [blockCount]);

  return <div className={cn("app-shell single-canvas", !blockCount && "is-empty")}>
    <header className="app-header"><Wordmark /><HeaderComposer /><div className="header-actions">
      {history.length ? <button className="header-text-action" aria-label={t("Deshacer último cambio")} onClick={goBack}><ArrowLeft size={14} /><span>{t("Deshacer")}</span></button> : null}
      {blockCount ? <><ExportControl disabled={status === "composing"} /><button className="header-text-action" aria-label={t("Reiniciar lienzo")} onClick={resetCanvas}><RotateCcw size={14} /><span>{t("Reiniciar")}</span></button></> : null}
      <label className="language-picker"><span className="sr-only">{t("Idioma")}</span><select aria-label={t("Idioma")} value={locale} onChange={(event) => setLocale(event.target.value as "es" | "en")}><option value="es">ES</option><option value="en">EN</option></select></label><ThemeToggle /><button className="icon-button" aria-label={t("Abrir inspector")} onClick={() => setDeveloperMode(true)}><Settings2 size={15} /></button>
    </div></header>
    <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
    <main className="analytics-canvas" aria-busy={status === "composing"}>
      {blockCount ? <div className="canvas-controlbar"><div><span className={cn("live-dot", status === "composing" && "working")} /><strong>{blockCount} {t("bloques")}</strong>{rememberedRecipe ? <span className="memory-badge"><Sparkles size={11} />{t("Vista reutilizada")}</span> : lastIntent ? <p title={lastIntent}>{lastIntent}</p> : <p>{t("Tu lienzo, a tu manera")}</p>}</div><button onClick={() => setCommandOpen(true)}><LayoutGrid size={14} />{t("Explorar ideas")}</button></div> : null}
      {error ? <div className="inline-error" role="alert"><CircleAlert size={15} /><span>{t(error)}</span><button onClick={resetCanvas}>{t("Reiniciar")}</button></div> : null}
      <div className={cn("composition-status", status === "composing" && "visible")} aria-hidden={status !== "composing"}><span /><p>{t("Preparando tu vista")}</p></div>
      {!blockCount ? <EmptyCanvas /> : <div id="canvas-export-target" ref={resultAnchor} tabIndex={-1}><div className="spec-transition" key={revision}><DashboardRenderer spec={displaySpec} loading={status === "composing"} /></div><footer className="canvas-signature"><strong>Zero Dash</strong><span>{t("Un dashboard sin dashboard")} · {t("Datos de demostración")}</span></footer></div>}
    </main><CommandCenter /><DeveloperPanel />
  </div>;
}
