import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryValueText, parseDeliveryValue } from "./delivery-value";

test("manual values distinguish missing and zero without estimating or rounding", () => {
  assert.deepEqual(parseDeliveryValue(""), { valid: true, value: null });
  assert.deepEqual(parseDeliveryValue("  "), { valid: true, value: null });
  assert.deepEqual(parseDeliveryValue("0"), { valid: true, value: 0 });
  assert.deepEqual(parseDeliveryValue("١٢٣٫٤٥"), { valid: true, value: 123.45 });
  assert.deepEqual(parseDeliveryValue("۱۲۳.۴۵"), { valid: true, value: 123.45 });
  assert.deepEqual(parseDeliveryValue("9999999999.99"), { valid: true, value: 9999999999.99 });
  for (const bad of ["-1", "1.234", "abc", "1e3", "Infinity", "10000000000", "."]) {
    assert.equal(parseDeliveryValue(bad).valid, false, bad);
  }
  assert.equal(deliveryValueText(null), "غير مسجلة");
  assert.equal(deliveryValueText(0), "0.00 شيكل");
});
