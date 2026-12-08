import "server-only";

import { experimental_composeSpec, experimental_createEvaluator, type Spec } from "@json-render/core";
import { z } from "zod";
import { dashboardCatalog } from "@/lib/dashboard/catalog";
import { CANVAS_DESIGN_GUIDELINES, validateCanvasDesign } from "@/lib/dashboard/design-system";
import { requestFidelityIssue, unavailableSpec } from "@/lib/dashboard/fidelity";
import { composeWithLuna } from "@/lib/dashboard/luna-composer";
import { resolveCandidates } from "@/lib/dashboard/candidates";
import { buildIntentSpec } from "@/lib/dashboard/specs";
import { buildContextualBusinessSpec, businessSourceAvailabilityIssue } from "@/lib/erp/business-question";
import { planBusinessWithLuna, shouldPlanBusinessWithLuna } from "@/lib/erp/luna-business-planner";
import { buildContextualMultiBusinessSpec, deterministicBusinessRatioPlan, deterministicCostCompositionPlan, isMultiBusinessQuestion, multiBusinessContextPeriodIssue } from "@/lib/erp/multi-business";
import { planMultiBusinessWithLuna } from "@/lib/erp/luna-multi-planner";
import { deterministicCapabilityDecision, evaluateCapabilityDecision } from "@/lib/ui-memory/decision";
import { uiCompositionStrategy } from "@/lib/ui-memory/strategy";
import { findUiRecipe } from "@/lib/ui-memory/registry";
import type { AnalyticsContext, DashboardSpec } from "@/types/analytics";
import { combineAnalyticalViews, splitAnalyticalRequest } from "@/lib/dashboard/compound";
import { safeCompositionFailure } from "@/lib/dashboard/safe-diagnostics";

export const runtime = "nodejs";
export const maxDuration = 45;

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const maxRequestBytes = 96_000;

const editSchema = z.object({
  baseIntent: z.string().trim().min(1).max(500),
});

const requestSchema = z.object({
  intent: z.string().trim().min(1).max(500),
  source: z.enum(["navigation", "suggestion", "text", "voice"]),
  context: z.object({
    area: z.enum(["overview", "revenue", "customers", "retention", "acquisition", "payments"]),
    segment: z.enum(["Enterprise", "Growth", "Pro", "Starter"]).optional(),
    entityType: z.enum(["customer", "plan", "country"]).optional(),
    entityId: z.string().max(80).optional(),
    period: z.object({ from: z.string().regex(isoDate), to: z.string().regex(isoDate), label: z.string().trim().min(1).max(80) }),
    comparison: z.object({ type: z.enum(["previous_period", "previous_year", "segment", "cohort"]), value: z.string().max(80).optional() }).optional(),
    investigation: z.enum(["enterprise_decline", "decline_customers", "customer_risk", "cohort_comparison"]).optional(),
  }),
  edit: editSchema.optional(),
  locale: z.enum(["es", "en"]).default("es"),
});

const windows = new Map<string, { count: number; resetAt: number }>();
const modelWindows = new Map<string, { count: number; resetAt: number }>();

function rateLimited(key: string) {
  const now = Date.now();
  if (windows.size > 5_000) {
    for (const [candidate, window] of windows) if (window.resetAt < now) windows.delete(candidate);
    if (windows.size > 5_000) windows.delete(windows.keys().next().value!);
  }
  const existing = windows.get(key);
  if (!existing || existing.resetAt < now) {
    windows.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  existing.count += 1;
  return existing.count > 20;
}

function modelRateLimited(key: string) {
  const now = Date.now();
  if (modelWindows.size > 5_000) {
    for (const [candidate, window] of modelWindows) if (window.resetAt < now) modelWindows.delete(candidate);
    if (modelWindows.size > 5_000) modelWindows.delete(modelWindows.keys().next().value!);
  }
  const existing = modelWindows.get(key);
  if (!existing || existing.resetAt < now) {
    modelWindows.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  existing.count += 1;
  return existing.count > 8;
}

function ndjson(value: unknown) {
  return `${JSON.stringify(value)}\n`;
}

function logCompositionFailure(stage: string, error: unknown) {
  console.warn("Canvas composition failure", safeCompositionFailure(stage, error));
}

async function readBodyWithLimit(request: Request, maxBytes: number) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) throw new Error("too-large");
    chunks.push(value);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function validIsoDate(value: string) {
  return isoDate.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function validContextDates(context: AnalyticsContext) {
  if (!validIsoDate(context.period.from) || !validIsoDate(context.period.to)) return false;
  if (context.period.from > context.period.to) return false;
  return true;
}

export async function POST(request: Request) {
  const clientKey = (request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local").slice(0, 80);
  if (rateLimited(clientKey)) return Response.json({ error: "Demasiadas consultas en un minuto. Inténtalo de nuevo en unos segundos." }, { status: 429 });
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxRequestBytes) {
    return Response.json({ error: "La consulta supera el tamaño permitido." }, { status: 413 });
  }

  let payload: z.infer<typeof requestSchema>;
  try {
    const raw = await readBodyWithLimit(request, maxRequestBytes);
    payload = requestSchema.parse(JSON.parse(raw));
    if (!validContextDates(payload.context as AnalyticsContext)) {
      return Response.json({ error: "El período solicitado no es válido." }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof Error && error.message === "too-large") {
      return Response.json({ error: "La consulta supera el tamaño permitido." }, { status: 413 });
    }
    return Response.json({ error: "La consulta no es válida. Revísala e inténtalo de nuevo." }, { status: 400 });
  }

  const context = payload.context as AnalyticsContext;
  const initialSpec = payload.edit ? buildIntentSpec(payload.edit.baseIntent, context) : undefined;
  if (initialSpec && !dashboardCatalog.validate(initialSpec).success) {
    return Response.json({ error: "No se pudo reconstruir el contexto de edición solicitado." }, { status: 400 });
  }
  const prepared = buildIntentSpec(payload.intent, context, initialSpec);
  const resolved = resolveCandidates(context, payload.intent, prepared);
  const preparedErp = Boolean(prepared.state?.erp || prepared.state?.business);
  const sourceAvailabilityIssue = payload.source === "navigation" ? null : businessSourceAvailabilityIssue(payload.intent);
  const fidelityIssue = payload.source === "navigation" ? null : requestFidelityIssue(payload.intent, prepared);
  const memoryRecipe = findUiRecipe(payload.intent);
  const focusedBilling = memoryRecipe?.id === "customer-billing-ranking" || memoryRecipe?.id === "recent-customer-billing";
  // A prepared/generated marker is not proof of fidelity. Re-plan rejected views too.
  // These curated billing recipes already provide exact identities, amounts, dates and limits;
  // routing them through another model plan adds failure modes without adding data or flexibility.
  const dynamicBusiness = payload.source !== "navigation" && !focusedBilling && (!prepared.state?.business || Boolean(fidelityIssue)) && (!preparedErp || Boolean(fidelityIssue)) && shouldPlanBusinessWithLuna(payload.intent);
  // Keep an already-prepared ERP view when it passed request-fidelity checks.
  // In particular, the demo has a source-backed payroll/purchases/sales comparison;
  // sending it back through multi-planning needlessly requires a model and can turn a
  // valid MVP answer into an unavailable state when Gateway credentials are absent.
  const multiBusiness = payload.source !== "navigation"
    && isMultiBusinessQuestion(payload.intent)
    && !(preparedErp && !fidelityIssue);
  const fallback = fidelityIssue ? unavailableSpec(fidelityIssue) : prepared;
  // Vercel injects runtime OIDC into the function Request, not process.env.
  // The Gateway validates this signed token; never forward it to the browser.
  const apiKey = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || request.headers.get("x-vercel-oidc-token");
  const allowModelCall = () => !modelRateLimited(clientKey);
  let modelReserved = false;
  const reserveModel = () => {
    if (!apiKey) return null;
    if (modelReserved) return apiKey;
    if (!allowModelCall()) return null;
    modelReserved = true;
    return apiKey;
  };
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: unknown) => controller.enqueue(encoder.encode(ndjson(value)));
      if (sourceAvailabilityIssue) {
        const unavailable = unavailableSpec(sourceAvailabilityIssue);
        const diagnostics = { mode: "deterministic", stopReason: "request-not-answerable", uiMemory: deterministicCapabilityDecision(memoryRecipe) };
        send({ type: "step", spec: unavailable, diagnostics });
        send({ type: "complete", spec: unavailable });
        controller.close();
        return;
      }
      const explicitPie = Object.values(fallback.elements).some((element) => element.type === "PieChartCard");
      const comparison = (prepared.state?.erp as { collection?: string } | undefined)?.collection === "moduleComparison";
      const sections = payload.source === "navigation" ? [] : splitAnalyticalRequest(payload.intent);
      if (sections.length > 1) {
        try {
          if (sections.length > 4) throw new Error("Máximo cuatro análisis por consulta.");
          const signal = AbortSignal.timeout(30_000);
          let planned = false;
          const partsPromise = Promise.all(sections.map(async (intent) => {
            let spec = buildIntentSpec(intent, context);
            if (requestFidelityIssue(intent, spec)) {
              const modelKey = reserveModel();
              if (!modelKey) throw new Error("La capacidad de planificación semántica está agotada temporalmente para esta sesión.");
              planned = true;
              if (isMultiBusinessQuestion(intent)) {
                const plan = await planMultiBusinessWithLuna(intent, signal);
                const contextIssue = multiBusinessContextPeriodIssue(plan, intent, context.period);
                if (contextIssue) throw new Error(contextIssue);
                spec = buildContextualMultiBusinessSpec(plan, intent, context.period);
              } else {
                spec = buildContextualBusinessSpec(await planBusinessWithLuna(intent, signal), intent, context.period);
              }
            }
            const issue = validateCanvasDesign(spec) ?? requestFidelityIssue(intent, spec);
            if (issue || !dashboardCatalog.validate(spec).success) throw new Error(issue ?? "Sección inválida.");
            return { intent, spec };
          }));
          const decisionPromise = (async () => {
            const fallbackDecision = deterministicCapabilityDecision(memoryRecipe);
            const modelKey = reserveModel();
            if (!modelKey) return fallbackDecision;
            try {
              const evaluate = experimental_createEvaluator({ model: "typesafe-ai/jev", apiKey: modelKey, timeoutMs: 10_000 });
              return await evaluateCapabilityDecision(payload.intent, memoryRecipe, evaluate, AbortSignal.timeout(4_500));
            } catch (error) {
              logCompositionFailure("jev-compound-preflight", error);
              return fallbackDecision;
            }
          })();
          const [parts, uiMemory] = await Promise.all([partsPromise, decisionPromise]);
          const generated = combineAnalyticalViews(payload.intent, parts);
          const issue = validateCanvasDesign(generated) ?? requestFidelityIssue(payload.intent, generated);
          if (issue || !dashboardCatalog.validate(generated).success) throw new Error(issue ?? "Composición inválida.");
          send({ type: "step", spec: generated, diagnostics: { mode: planned ? "luna" : "deterministic", stopReason: "validated-compound-analysis", sections: parts.length, uiMemory } });
          send({ type: "complete", spec: generated });
        } catch (error) {
          logCompositionFailure("compound-analysis", error);
          const unavailable = unavailableSpec("No pude conservar y verificar todas las vistas solicitadas. No se omitió ninguna silenciosamente.");
          send({ type: "step", spec: unavailable, diagnostics: { mode: "deterministic", stopReason: "compound-analysis-rejected" } });
          send({ type: "complete", spec: unavailable });
        } finally { controller.close(); }
        return;
      }
      if (multiBusiness) {
        let uiMemory = deterministicCapabilityDecision(memoryRecipe);
        const deterministicCompositionPlan = deterministicCostCompositionPlan(payload.intent);
        const deterministicPlan = deterministicCompositionPlan
          ?? deterministicBusinessRatioPlan(payload.intent);
        const modelKey = deterministicPlan ? apiKey : reserveModel();
        if (!modelKey && !deterministicPlan) {
          const unavailable = unavailableSpec("Esta comparación necesita planificación semántica y el modelo no está configurado en este entorno.");
          send({ type: "step", spec: unavailable, diagnostics: { mode: "development-fallback", stopReason: "multi-business-planner-unavailable", uiMemory } });
          send({ type: "complete", spec: unavailable });
          controller.close();
          return;
        }
        try {
          const [plan, decision] = await Promise.all([
            deterministicPlan ?? planMultiBusinessWithLuna(payload.intent, AbortSignal.timeout(24_000)),
            (async () => {
              try {
                if (!modelKey) return uiMemory;
                const evaluate = experimental_createEvaluator({ model: "typesafe-ai/jev", apiKey: modelKey, timeoutMs: 10_000 });
                return await evaluateCapabilityDecision(payload.intent, memoryRecipe, evaluate, AbortSignal.timeout(4_500));
              } catch (error) {
                logCompositionFailure("jev-multi-business-preflight", error);
                return uiMemory;
              }
            })(),
          ]);
          uiMemory = decision;
          const contextIssue = multiBusinessContextPeriodIssue(plan, payload.intent, context.period);
          if (contextIssue) {
            const unavailable = unavailableSpec(contextIssue);
            send({ type: "step", spec: unavailable, diagnostics: { mode: "deterministic", stopReason: "context-granularity-mismatch", uiMemory } });
            send({ type: "complete", spec: unavailable });
            return;
          }
          const generated = buildContextualMultiBusinessSpec(plan, payload.intent, context.period);
          const issue = validateCanvasDesign(generated) ?? requestFidelityIssue(payload.intent, generated);
          if (issue || !dashboardCatalog.validate(generated).success) throw new Error(issue ?? "Generated multi-business view failed catalog validation.");
          const deterministicReason = deterministicCompositionPlan
            ? "validated-deterministic-cost-composition"
            : "validated-deterministic-ratio";
          send({ type: "step", spec: generated, diagnostics: { mode: deterministicPlan ? "deterministic" : "luna", stopReason: deterministicPlan ? deterministicReason : "validated-multi-business-plan", uiMemory } });
          send({ type: "complete", spec: generated });
        } catch (error) {
          logCompositionFailure("multi-business-planning", error);
          const unavailable = unavailableSpec("No pude alinear todas las medidas solicitadas al mismo mes con registros verificables.");
          send({ type: "step", spec: unavailable, diagnostics: { mode: "deterministic", stopReason: "multi-business-plan-rejected", uiMemory } });
          send({ type: "complete", spec: unavailable });
        } finally {
          controller.close();
        }
        return;
      }
      if (dynamicBusiness) {
        let uiMemory = deterministicCapabilityDecision(memoryRecipe);
        const modelKey = reserveModel();
        if (!modelKey) {
          const unavailable = unavailableSpec("Esta pregunta requiere planificación semántica y el modelo no está configurado en este entorno.");
          send({ type: "step", spec: unavailable, diagnostics: { mode: "development-fallback", stopReason: "business-planner-unavailable", uiMemory } });
          send({ type: "complete", spec: unavailable });
          controller.close();
          return;
        }
        try {
          const signal = AbortSignal.timeout(24_000);
          const [firstPlan, decision] = await Promise.all([
            planBusinessWithLuna(payload.intent, signal),
            (async () => {
              try {
                const evaluate = experimental_createEvaluator({ model: "typesafe-ai/jev", apiKey: modelKey, timeoutMs: 10_000 });
                return await evaluateCapabilityDecision(payload.intent, memoryRecipe, evaluate, AbortSignal.timeout(4_500));
              } catch (error) {
                logCompositionFailure("jev-business-preflight", error);
                return uiMemory;
              }
            })(),
          ]);
          uiMemory = decision;
          let plan = firstPlan;
          let generated: DashboardSpec | undefined;
          let rejection: unknown;
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const candidate = buildContextualBusinessSpec(plan, payload.intent, context.period);
              const issue = validateCanvasDesign(candidate) ?? requestFidelityIssue(payload.intent, candidate);
              const catalogResult = dashboardCatalog.validate(candidate);
              if (issue || !catalogResult.success) throw new Error(issue ?? "Generated business view failed catalog validation.");
              generated = candidate;
              rejection = undefined;
              break;
            } catch (error) {
              rejection = error;
              if (attempt > 0 || signal.aborted) throw error;
              const reason = error instanceof Error ? error.message : "the generated view failed server validation";
              plan = await planBusinessWithLuna(
                payload.intent,
                signal,
                `The previous candidate was rejected after rendering: ${reason}. Preserve the user's request exactly and correct the source, measures, period, filters, grouping, order, and visualization that caused rejection.`,
              );
            }
          }
          if (!generated) throw rejection ?? new Error("Business query did not produce a verified view.");
          send({ type: "step", spec: generated, diagnostics: { mode: "luna", stopReason: "validated-business-query-plan", uiMemory } });
          send({ type: "complete", spec: generated });
        } catch (error) {
          logCompositionFailure("luna-business-planning", error);
          const unavailable = unavailableSpec("No pude verificar la fuente, el cálculo, el período y la visualización solicitados con los registros disponibles.");
          send({ type: "step", spec: unavailable, diagnostics: { mode: "deterministic", stopReason: "business-query-plan-rejected", uiMemory } });
          send({ type: "complete", spec: unavailable });
        } finally {
          controller.close();
        }
        return;
      }
      if (comparison) {
        if (fidelityIssue) {
          send({ type: "step", spec: fallback, diagnostics: { mode: "deterministic", stopReason: "comparison-data-unavailable" } });
          send({ type: "complete", spec: fallback });
          controller.close();
          return;
        }
        let uiMemory = deterministicCapabilityDecision(memoryRecipe);
        const modelKey = reserveModel();
        if (modelKey) {
          try {
            const evaluate = experimental_createEvaluator({ model: "typesafe-ai/jev", apiKey: modelKey, timeoutMs: 10_000 });
            uiMemory = await evaluateCapabilityDecision(payload.intent, memoryRecipe, evaluate, AbortSignal.timeout(4_500));
          } catch (error) {
            logCompositionFailure("jev-module-comparison", error);
          }
          try {
            const generated = await composeWithLuna(payload.intent, resolved.candidates, prepared, AbortSignal.timeout(10_000), payload.locale);
            const issue = requestFidelityIssue(payload.intent, generated);
            if (issue) throw new Error(issue);
            send({ type: "step", spec: generated, diagnostics: { mode: "luna", stopReason: "validated-module-comparison", uiMemory } });
            send({ type: "complete", spec: generated });
            controller.close();
            return;
          } catch (error) {
            logCompositionFailure("luna-module-comparison", error);
          }
        }
        send({ type: "step", spec: prepared, diagnostics: { mode: "deterministic", stopReason: modelKey ? "validated-comparison-fallback" : "comparison-model-unavailable", uiMemory } });
        send({ type: "complete", spec: prepared });
        controller.close();
        return;
      }
      const modelKey = reserveModel();
      if (fidelityIssue || focusedBilling || explicitPie || preparedErp || !modelKey) {
        // Explicit development path: all analysis and data are deterministic.
        // Production never silently claims an AI-selected composition here.
        const responseSpec = fidelityIssue ? unavailableSpec(fidelityIssue) : fallback;
        send({
          type: "step",
          spec: responseSpec,
          diagnostics: {
            mode: fidelityIssue || focusedBilling || explicitPie || preparedErp ? "deterministic" : "development-fallback",
            candidateCount: resolved.candidates.length,
            resolverMs: resolved.resolverMs,
            stopReason: fidelityIssue ? "request-not-answerable" : preparedErp ? "erp-data-contract" : focusedBilling ? "focused-billing-recipe" : explicitPie ? "explicit-pie-request" : apiKey ? "model-capacity-throttled" : "no-ai-gateway-credentials",
            uiMemory: deterministicCapabilityDecision(memoryRecipe),
          },
        });
        send({ type: "complete", spec: responseSpec });
        controller.close();
        return;
      }

      try {
        const evaluate = experimental_createEvaluator({ model: "typesafe-ai/jev", apiKey: modelKey, timeoutMs: 10_000 });
        let uiMemory = deterministicCapabilityDecision(memoryRecipe);
        try {
          uiMemory = await evaluateCapabilityDecision(payload.intent, memoryRecipe, evaluate, AbortSignal.timeout(4_500));
        } catch (error) {
          logCompositionFailure("jev-preflight", error);
          // Composition remains available when the optional capability preflight times out.
        }
        const compositionStrategy = uiCompositionStrategy(uiMemory, Boolean(memoryRecipe));
        if (compositionStrategy === "reuse_recipe") {
          send({ type: "step", spec: fallback, diagnostics: { mode: "deterministic", candidateCount: resolved.candidates.length, resolverMs: resolved.resolverMs, stopReason: "reused-prepared-recipe", uiMemory } });
          send({ type: "complete", spec: fallback });
          return;
        }
        let generatedRecipeFallback = false;
        if (compositionStrategy === "generate_recipe") {
          try {
            const generated = await composeWithLuna(payload.intent, resolved.candidates, fallback, AbortSignal.timeout(10_000), payload.locale);
            const issue = requestFidelityIssue(payload.intent, generated);
            if (issue) throw new Error(`Generated composition failed request fidelity: ${issue}`);
            send({ type: "step", spec: generated, diagnostics: { mode: "luna", candidateCount: resolved.candidates.length, resolverMs: resolved.resolverMs, stopReason: "validated-generated-recipe-composition", uiMemory } });
            send({ type: "complete", spec: generated, diagnostics: { mode: "luna", stopReason: "validated-generated-recipe-composition", uiMemory } });
            return;
          } catch (error) {
            logCompositionFailure("luna-recipe-generation", error);
            // Keep the answer available, but mark that Jev had to fall back to an existing composition.
            generatedRecipeFallback = true;
          }
        }
        for await (const event of experimental_composeSpec({
          catalog: dashboardCatalog,
          candidates: resolved.candidates,
          prompt: payload.intent,
          context: resolved.context,
          initialSpec: initialSpec as Spec | undefined,
          initialState: {},
          evaluate,
          strategy: "batch",
          maxSteps: 12,
          maxElements: 20,
          maxDepth: 4,
          signal: AbortSignal.timeout(12_000),
          instructions: {
            root: `Keep one continuous analytical canvas. Reconfigure the existing layout instead of modeling navigation to another page.\n${CANVAS_DESIGN_GUIDELINES}`,
            next: `Choose only configured evidence that answers the request. Preserve useful existing elements when the user asks to add, remove, compare, or restyle a measure.\n${CANVAS_DESIGN_GUIDELINES}`,
            parent: `Place evidence in the root layout default slot in analytical reading order. Multiple requested measures should share one chart when a prepared combined-series candidate exists.\n${CANVAS_DESIGN_GUIDELINES}`,
          },
        })) {
          const designIssue = validateCanvasDesign(event.spec as DashboardSpec);
          const answerIssue = requestFidelityIssue(payload.intent, event.spec as DashboardSpec);
          if (designIssue || answerIssue) {
            send({ type: event.type, spec: fallback, diagnostics: { mode: "deterministic", candidateCount: resolved.candidates.length, resolverMs: resolved.resolverMs, stopReason: designIssue ? `design-guardrail:${designIssue}` : "request-fidelity-guardrail", uiMemory } });
            continue;
          }
          if (event.type === "step") {
            send({ type: "step", spec: event.spec, diagnostics: { mode: "jev", candidateCount: resolved.candidates.length, resolverMs: resolved.resolverMs, ...(generatedRecipeFallback ? { stopReason: "generated-recipe-fallback-to-jev" } : {}), uiMemory } });
          } else {
            send({ type: "complete", spec: event.spec, diagnostics: { mode: "jev", stopReason: generatedRecipeFallback ? "generated-recipe-fallback-to-jev" : event.stopReason, uiMemory } });
          }
        }
      } catch (error) {
        logCompositionFailure("jev-composition", error);
        send({ type: "step", spec: fallback, diagnostics: { mode: "deterministic", candidateCount: resolved.candidates.length, resolverMs: resolved.resolverMs, stopReason: "model-composition-unavailable", uiMemory: deterministicCapabilityDecision(memoryRecipe) } });
        send({ type: "complete", spec: fallback });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
