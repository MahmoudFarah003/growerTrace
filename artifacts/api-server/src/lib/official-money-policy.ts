/** Legacy code and stored records are retained, but cannot produce active money figures. */
export const inactiveMoneyActions: readonly string[] = ["addPrice", "approveDelivery", "addPayment"];
export const officialMoneyOnlyMessage = "مسار التعرفة والحسابات القديمة معطّل. استخدم القيم الرسمية من شاشة الدفعات.";

const legacyKeys = new Set(["amount","unitPrice","currency","pricingId","foreignAmount","due","paid","balance","remaining"]);
function scrub(value: unknown): unknown {
  // PostgreSQL timestamps are native Dates, not plain records.
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([key])=>!legacyKeys.has(key)).map(([key,v])=>[key,scrub(v)]));
  }
  return value;
}
/** Redact only outbound copies; never rewrite historical audit entries. */
export function withoutLegacyMoney<T extends {action: string}>(event: T): T {
  if (["shipment.sale.create", "shipment.sale.update", "coop.cost.create", "coop.cost.update"].includes(event.action))
    return structuredClone(event);
  if (inactiveMoneyActions.includes(event.action)) return {...event,details:officialMoneyOnlyMessage,before:null,after:null};
  return scrub(event) as T;
}
