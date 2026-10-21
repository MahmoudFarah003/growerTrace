export const DELIVERY_VALUE_NOTE = "قيمة مدخلة يدويًا لهذا التسليم فقط؛ لا تغيّر مستحقات الموسم الرسمية.";

export function normalizeDeliveryValue(text: string): string {
  return text.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776))
    .replace(/[٫،,]/g, ".").trim();
}

export function parseDeliveryValue(text: string):
  { valid: true; value: number | null } | { valid: false; error: string } {
  const normalized = normalizeDeliveryValue(text);
  if (!normalized) return { valid: true, value: null };
  const value = Number(normalized);
  if (!/^\d+(\.\d{1,2})?$/.test(normalized) || !Number.isFinite(value) || value > 9999999999.99) {
    return { valid: false, error: "أدخل قيمة غير سالبة بالشيكل، بمنزلتين عشريتين كحد أقصى، أو اتركها فارغة." };
  }
  return { valid: true, value };
}

export function deliveryValueText(value: number | null | undefined): string {
  return value == null ? "غير مسجلة" :
    `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} شيكل`;
}
