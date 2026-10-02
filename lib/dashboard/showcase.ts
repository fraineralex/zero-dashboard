/** Demonstration prompts share the normal query path; no hard-coded business values. */
export const SHOWCASE_VIEWS = [
  { id: "payroll", label: "¿Cómo se distribuye mi nómina?", detail: "Un anillo, cuatro departamentos, cada porcentaje.", intent: "Muéstrame un gráfico de anillo del costo de nómina de este mes por departamento", kind: "Anillo", at: "05–14 s" },
  { id: "comparison", label: "¿Cómo van ventas, compras y nómina?", detail: "Tres áreas, el mismo mes, una comparación.", intent: "Gráfico mostrando nómina vs compras vs ventas", kind: "Comparación", at: "14–24 s" },
  { id: "customers", label: "¿Quiénes son mis mejores clientes?", detail: "Cinco nombres y lo que han facturado este mes.", intent: "Muéstrame los 5 clientes que más facturaron este mes con nombres y montos", kind: "Ranking", at: "24–34 s" },
] as const;
