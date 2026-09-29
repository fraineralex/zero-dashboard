import type { BusinessPlan } from "./business-question";
import type { ErpCollection, ErpReadProvider, ErpRecord } from "./demo";
import { erpFields } from "./query";
import { normalizeErpQuestion } from "./question-language";

export const relationshipIds = ["sales-stock", "sales-order", "purchase-order", "credit-invoice"] as const;
export type RelationshipId = typeof relationshipIds[number];
type RelatedField = { field: string; label: string; kind: "dimension" | "snapshot"; monetary?: boolean };
type Relationship = { source: ErpCollection; target: ErpCollection; leftKey: string; rightKey: string; identity: string[]; meaning: string; fields: Record<string, RelatedField> };
/** ERP metadata, not a list of prepared questions or views. All joins are many-to-one. */
export const relationships: Record<RelationshipId, Relationship> = {
  "sales-stock": { source: "salesLines", target: "stock", leftKey: "productId", rightKey: "id", identity: ["productId", "product"], meaning: "Ventas históricas relacionadas por SKU con inventario ACTUAL; no reconstruye stock histórico ni costo de ventas.", fields: {
    stockWarehouse: { field: "warehouse", label: "Almacén actual", kind: "dimension" },
    stockStatus: { field: "status", label: "Estado del stock actual", kind: "dimension" },
    stockAvailable: { field: "available", label: "Existencias actuales", kind: "snapshot" },
    stockMinimum: { field: "minimum", label: "Stock mínimo actual", kind: "snapshot" },
    stockUnitCost: { field: "unitCost", label: "Costo unitario actual", kind: "snapshot", monetary: true },
  } },
  "sales-order": { source: "salesLines", target: "salesOrders", leftKey: "orderId", rightKey: "id", identity: ["orderId"], meaning: "Cada línea pertenece a una orden identificada. El importe de la orden no se suma una vez por línea.", fields: {
    orderStatus: { field: "status", label: "Estado de la orden", kind: "dimension" },
    orderDate: { field: "date", label: "Fecha de la orden", kind: "dimension" },
  } },
  "purchase-order": { source: "purchaseLines", target: "purchaseOrders", leftKey: "purchaseOrderId", rightKey: "id", identity: ["purchaseOrderId"], meaning: "Cada línea se vincula con una orden de compra por su ID; los importes de la orden no se repiten ni se suman por línea.", fields: {
    purchaseOrderStatus: { field: "status", label: "Estado de la orden", kind: "dimension" },
    purchaseOrderDate: { field: "date", label: "Fecha de la orden", kind: "dimension" },
  } },
  "credit-invoice": { source: "creditNotes", target: "customerInvoices", leftKey: "invoiceId", rightKey: "id", identity: ["invoiceId"], meaning: "Nota de crédito vinculada a su factura original por ID. El período filtra la emisión de la nota, no la factura original.", fields: {
    invoiceStatus: { field: "status", label: "Estado de la factura original", kind: "dimension" },
    invoiceDate: { field: "date", label: "Emisión de factura original", kind: "dimension" },
    invoiceDue: { field: "due", label: "Vencimiento de factura original", kind: "dimension" },
    invoiceAmount: { field: "amount", label: "Importe de factura original", kind: "snapshot", monetary: true },
  } },
};

export function businessFields(plan: Pick<BusinessPlan, "source" | "relations">) {
  const base = erpFields[plan.source];
  const fields = (plan.relations ?? []).flatMap((id) => Object.hasOwn(relationships, id) && relationships[id].source === plan.source ? Object.entries(relationships[id].fields) : []);
  return { dimensions: [...(base?.dimensions ?? []), ...fields.filter(([, field]) => field.kind === "dimension").map(([key]) => key)], measures: [...(base?.measures ?? []), ...fields.filter(([, field]) => field.kind === "snapshot").map(([key]) => key)] };
}
export const relatedFields = (plan: BusinessPlan) => (plan.relations ?? []).flatMap((id) => Object.entries(relationships[id].fields));
export function assertRelatedGroupIdentity(plan: BusinessPlan, rows: readonly ErpRecord[]): void {
  for (const id of plan.relations ?? []) {
    const relation = relationships[id];
    if (plan.measures.some((measure) => relation.fields[measure.field]?.kind === "snapshot") && new Set(rows.map((row) => row[relation.leftKey])).size > 1) throw new Error("El nombre de agrupación reúne identidades distintas; usa SKU o ID para conservar el valor relacionado.");
  }
}
export function validateRelationships(plan: BusinessPlan): string | null {
  if (!plan.relations?.length) return null;
  if (plan.relations.length > 2 || new Set(plan.relations).size !== plan.relations.length || plan.relations.some((id) => !Object.hasOwn(relationships, id) || relationships[id].source !== plan.source)) return "La relación no está autorizada para este modelo.";
  for (const id of plan.relations) {
    const relation = relationships[id];
    const snapshots = plan.measures.filter((measure) => relation.fields[measure.field]?.kind === "snapshot");
    if (snapshots.some((measure) => !["min", "max"].includes(measure.aggregation ?? "sum"))) return "Un valor del registro relacionado se repite por cada documento: usa mínimo o máximo por su identidad, nunca la suma ni un promedio ponderado accidentalmente.";
    if (snapshots.length && (plan.derived || plan.comparePreviousMonth || plan.seriesBy || plan.view !== "table" && !plan.groupBy || plan.groupBy && !relation.identity.includes(plan.groupBy))) return "La medida relacionada debe conservar la identidad de su registro para no duplicar existencias o importes de factura.";
  }
  return null;
}

/** Never fan out rows. Missing matches stay missing; duplicate right keys are an error. */
export function enrichBusinessRows(plan: BusinessPlan, provider: ErpReadProvider): readonly ErpRecord[] {
  let rows = provider.list(plan.source);
  for (const id of plan.relations ?? []) {
    const relation = relationships[id];
    const index = new Map<string, ErpRecord>();
    for (const row of provider.list(relation.target)) {
      const key = row[relation.rightKey];
      if (key === undefined || key === "") throw new Error("Falta una clave de identidad en el modelo relacionado.");
      if (index.has(String(key))) throw new Error("La relación no es muchos-a-uno: hay claves duplicadas y multiplicaría los importes.");
      index.set(String(key), row);
    }
    rows = rows.map((row) => {
      const match = index.get(String(row[relation.leftKey] ?? ""));
      const additions: ErpRecord = {};
      for (const [alias, field] of Object.entries(relation.fields)) {
        if (match?.[field.field] !== undefined) additions[alias] = match[field.field];
        else if (field.kind === "dimension") additions[alias] = "Sin relación verificable";
      }
      return { ...row, ...additions };
    });
  }
  return rows;
}

export function requestedRelationships(intent: string): RelationshipId[] {
  const text = normalizeErpQuestion(intent);
  const result: RelationshipId[] = [];
  if (/vendid|ventas|ingresos/.test(text) && /stock|existencias|inventario|almacen/.test(text)) result.push("sales-stock");
  if (/lineas|productos|articulos/.test(text) && /compras?|proveedores?|suplidores?/.test(text) && /estado|recibid|transito|aprob/.test(text)) result.push("purchase-order");
  else if (/lineas|productos|articulos/.test(text) && /orden/.test(text) && /estado|entregad|confirmad|por facturar/.test(text)) result.push("sales-order");
  if (/notas? de credito/.test(text) && /facturas? (?:originales?|pagadas?|pendientes?|por cobrar)|estado de (?:la |las )?factura|vencimiento.*factura/.test(text)) result.push("credit-invoice");
  return result;
}
export function relationshipRequestIssue(plan: BusinessPlan | undefined, intent: string): string | null {
  const requested = requestedRelationships(intent);
  if (requested.some((id) => !plan?.relations?.includes(id))) return "Falta relacionar los modelos solicitados por sus claves verificables.";
  if (!plan?.relations?.length) return null;
  if (requested.length && plan.relations.some((id) => !requested.includes(id))) return "Se añadió una relación ajena al análisis solicitado.";
  const text = normalizeErpQuestion(intent);
  if (plan.relations.includes("sales-stock") && /stock|existencias|inventario/.test(text) && !/almacen|estado|costo|minimo/.test(text) && !plan.measures.some((measure) => measure.field === "stockAvailable") && !(plan.filters ?? []).some((filter) => filter.field === "stockAvailable")) return "Falta mostrar o filtrar las existencias actuales solicitadas.";
  if (plan.relations.includes("sales-stock") && /sin stock|agotad|sin existencias/.test(text) && !plan.filters?.some((filter) => filter.field === "stockAvailable" && (filter.op ?? "eq") === "eq" && filter.value === 0)) return "Falta filtrar las existencias actuales iguales a cero, no las ventas iguales a cero.";
  if (plan.relations.includes("credit-invoice") && /facturas? (?:originales? )?pagadas?/.test(text) && !plan.filters?.some((filter) => filter.field === "invoiceStatus" && filter.value === "Pagada")) return "Falta filtrar el estado pagado de la factura original, no el estado de la nota.";
  return null;
}
