export type SafeCompositionFailure = {
  stage: string;
  statusCode: number | null;
};

/** Exclude provider messages: they can contain prompts, account names, or business data. */
export function safeCompositionFailure(stage: string, error: unknown): SafeCompositionFailure {
  const detail = error && typeof error === "object"
    ? error as { statusCode?: unknown }
    : null;
  const statusCode = typeof detail?.statusCode === "number" && Number.isInteger(detail.statusCode) && detail.statusCode >= 100 && detail.statusCode <= 599
    ? detail.statusCode
    : null;
  return { stage, statusCode };
}
