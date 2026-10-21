/** Preserve recorded clock text; do not silently shift the source timezone. */
export function displayDateTime(value: unknown): string {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime())
      ? value.toISOString().replace("T", " ").slice(0, 16)
      : "تاريخ غير صالح";
  }
  if (value == null || value === "") return "التاريخ غير مسجل";
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    return "تاريخ غير صالح";
  }
  return value.replace("T", " ").slice(0, 16);
}
