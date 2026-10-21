// Pure, precision-preserving helpers for profitability strings. No Number() on money.
export const CURRENCIES = ["EUR", "SEK", "GBP", "CHF", "USD", "ILS"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const UNRECORDED = "غير مسجل";

const DIGITS: Record<string, string> = {};
"٠١٢٣٤٥٦٧٨٩".split("").forEach((d, i) => { DIGITS[d] = String(i); });
"۰۱۲۳۴۵۶۷۸۹".split("").forEach((d, i) => { DIGITS[d] = String(i); });

export function normalizeDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d] ?? d).replace(/[٫]/g, ".").replace(/[٬,\s]/g, "").trim();
}

export type Parsed = { ok: true; value: string } | { ok: false; error: string };

/** Parse a decimal input. Empty is an error (never treated as zero). */
export function parseDecimal(raw: string, intDigits: number, fracDigits: number, opts: { positive: boolean }): Parsed {
  const s = normalizeDigits(raw);
  if (s === "") return { ok: false, error: "هذا الحقل مطلوب." };
  const m = /^(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) return { ok: false, error: "أدخل رقماً موجباً صحيحاً دون رموز أو إشارة سالبة." };
  const int = m[1].replace(/^0+(?=\d)/, "");
  const frac = m[2] ?? "";
  if (int.length > intDigits) return { ok: false, error: `الحد الأقصى ${intDigits} خانات قبل الفاصلة.` };
  if (frac.length > fracDigits) return { ok: false, error: `الحد الأقصى ${fracDigits} خانات بعد الفاصلة.` };
  if (opts.positive && /^0*$/.test(int + frac)) return { ok: false, error: "يجب أن تكون القيمة أكبر من صفر." };
  return { ok: true, value: frac ? `${int}.${frac}` : int };
}

export const parseMoney = (raw: string) => parseDecimal(raw, 16, 2, { positive: false });
export const parseRate = (raw: string) => parseDecimal(raw, 10, 8, { positive: true });

function scaled(v: string, places: number): bigint {
  const [i, f = ""] = v.split(".");
  return BigInt(i + f.padEnd(places, "0").slice(0, places));
}

/** amount(2dp) * rate(8dp), ROUND half-up to 2dp — mirrors SQL round(numeric). */
export function convertToIls(amount: string, rate: string): string {
  const prod = scaled(amount, 2) * scaled(rate, 8); // scale 1e10
  const div = 10n ** 8n;
  const cents = (prod + div / 2n) / div;
  const s = cents.toString().padStart(3, "0");
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

/** Group a decimal string exactly ("1234567.5" -> "1,234,567.5"). Keeps sign and fraction. */
export function groupDecimal(v: string | null | undefined): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m) return t;
  const g = m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${m[1]}${g}${m[3] ? "." + m[3] : ""}`;
}

/** Money: ensure exactly 2dp without float math. */
export function fmtMoney(v: string | null | undefined): string | null {
  if (v == null) return null;
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v).trim());
  if (!m) return String(v);
  let frac = (m[3] ?? "").padEnd(2, "0");
  if (frac.length > 2 && /^0+$/.test(frac.slice(2))) frac = frac.slice(0, 2);
  return groupDecimal(`${m[1]}${m[2]}.${frac}`);
}

export const ilsText = (v: string | null | undefined) => { const f = fmtMoney(v); return f == null ? UNRECORDED : `${f} ₪`; };
export const kgText = (v: string | null | undefined) => { const f = groupDecimal(v); return f == null ? UNRECORDED : `${f} كغ`; };
export const isNegative = (v: string | null | undefined) => v != null && /^-\d*[1-9]/.test(String(v).replace(".", ""));
