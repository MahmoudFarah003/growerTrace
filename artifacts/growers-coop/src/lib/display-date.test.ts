import { test } from "node:test";
import assert from "node:assert/strict";
import { displayDateTime } from "./display-date";

test("audit dates render without crashing for strings, Dates and malformed values", () => {
  assert.equal(displayDateTime("2026-10-22T09:15:30.000Z"), "2026-10-22 09:15");
  assert.equal(displayDateTime(new Date("2026-10-22T09:15:30.000Z")), "2026-10-22 09:15");
  for (const invalid of [{}, [], 123, "invalid", new Date(NaN)]) {
    assert.equal(displayDateTime(invalid), "تاريخ غير صالح");
  }
  for (const missing of [null, undefined, ""]) {
    assert.equal(displayDateTime(missing), "التاريخ غير مسجل");
  }
  assert.equal(displayDateTime("2026-10-22T12:15:30+03:00"), "2026-10-22 12:15");
});
