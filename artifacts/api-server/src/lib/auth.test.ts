import { test } from "node:test";
import assert from "node:assert/strict";
import { effectivePermissions, rolePermissions, allPermissions } from "./permissions";
import { normalizeEmail, passwordIsValid, hashToken, hashPassword, verifyPassword, sameOrigin } from "./auth";
import type { Request, Response } from "express";

test("normalization, password byte limit and maintained hash verifier", async () => {
  assert.equal(normalizeEmail("  Employee@Example.COM "), "employee@example.com");
  assert.equal(passwordIsValid("short"), false);
  assert.equal(passwordIsValid("a".repeat(73)), false);
  assert.equal(passwordIsValid("ع".repeat(37)), false);
  assert.equal(passwordIsValid("a".repeat(12)), true);
  const hash = await hashPassword("correct-password-123");
  assert.notEqual(hash, "correct-password-123");
  assert.equal(await verifyPassword("correct-password-123", hash), true);
  assert.equal(await verifyPassword("wrong-password-123", hash), false);
  assert.equal(hashToken("token").length, 64);
  assert.notEqual(hashToken("token"), hashToken("other"));
});
test("roles remain least privilege and cannot smuggle admin permission", () => {
  assert.deepEqual(effectivePermissions("admin", []), [...allPermissions]);
  assert.deepEqual(effectivePermissions("receiver", ["admin", "read", "unknown"]), ["read"]);
  assert.ok(rolePermissions.receiver!.includes("farmers.edit"));
  assert.ok(!rolePermissions.receiver!.includes("finance"));
  assert.ok(!rolePermissions.receiver!.includes("approval"));
  assert.deepEqual(rolePermissions.pending, []);
});
test("write CSRF guard rejects missing and foreign origins", () => {
  const original = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://coop.example";
  try {
    for (const [origin, allowed] of [[undefined, false], ["https://evil.example", false], ["https://coop.example", true]] as const) {
      let continued = false;
      let status: number | undefined;
      const req = { method: "POST", get: (key: string) => key === "origin" ? origin : undefined } as Request;
      const res = { status: (code: number) => { status = code; return res; }, json: () => res } as unknown as Response;
      sameOrigin(req, res, () => { continued = true; });
      assert.equal(continued, allowed);
      if (!allowed) assert.equal(status, 403);
    }
  } finally {
    if (original === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = original;
  }
});
