import { test } from "node:test";
import assert from "node:assert/strict";
import { convertToIls, fmtMoney, groupDecimal, ilsText, isNegative, kgText, parseMoney, parseRate } from "./profitability-format";

test("empty input is never zero; validation bounds", () => {
  assert.equal(parseMoney("").ok, false);
  assert.equal(parseRate("  ").ok, false);
  assert.deepEqual(parseMoney("0"), { ok: true, value: "0" });
  assert.equal(parseRate("0").ok, false);
  assert.equal(parseRate("0.00000000").ok, false);
  assert.deepEqual(parseRate("٣٫٩٥"), { ok: true, value: "3.95" });
  assert.equal(parseRate("1.123456789").ok, false);
  assert.equal(parseRate("12345678901").ok, false);
  assert.equal(parseMoney("1.234").ok, false);
  assert.equal(parseMoney("-5").ok, false);
  assert.equal(parseMoney("12345678901234567").ok, false);
  assert.deepEqual(parseMoney("1,250.5"), { ok: true, value: "1250.5" });
});

test("conversion rounds half up at 2dp like SQL", () => {
  assert.equal(convertToIls("1", "1"), "1.00");
  assert.equal(convertToIls("0.01", "0.5"), "0.01");
  assert.equal(convertToIls("0.01", "0.49999999"), "0.00");
  assert.equal(convertToIls("100.10", "3.70123456"), "370.49");
});

test("formatting preserves precision and unknowns", () => {
  assert.equal(groupDecimal("1234567.125"), "1,234,567.125");
  assert.equal(fmtMoney("-1234.5"), "-1,234.50");
  assert.equal(fmtMoney("12345678901234567.89"), "12,345,678,901,234,567.89");
  assert.equal(ilsText(null), "غير مسجل");
  assert.equal(kgText("0"), "0 كغ");
  assert.equal(isNegative("-0.00"), false);
  assert.equal(isNegative("-0.01"), true);
});
