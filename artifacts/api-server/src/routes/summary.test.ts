import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "./growertrace";

test("summary reads real scoped counts without modifying data and requires authorization", async () => {
  const tenant = (await pool.query("SELECT cooperative_id FROM growers LIMIT 1")).rows[0].cooperative_id;
  const expected = (await pool.query(
    `SELECT
      (SELECT count(*)::integer FROM growers WHERE cooperative_id=$1) growers,
      (SELECT count(*)::integer FROM deliveries WHERE cooperative_id=$1) deliveries,
      (SELECT count(*)::integer FROM shipments WHERE cooperative_id=$1) shipments`,
    [tenant],
  )).rows[0];
  const app = express();
  app.use((req, _res, next) => {
    const mode = req.get("x-test-mode");
    Object.assign(req, {
      isAuthenticated: () => mode !== "anonymous",
      user: { cooperativeId: mode === "other" ? -1 : tenant, permissions: mode === "denied" ? [] : ["read"] },
    });
    next();
  });
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const get = (mode: string) => fetch(`http://127.0.0.1:${address.port}/growertrace/summary`, { headers: { "x-test-mode": mode } });
  try {
    const response = await get("allowed");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), expected);
    assert.deepEqual(await (await get("other")).json(), { growers: 0, deliveries: 0, shipments: 0 });
    assert.equal((await get("anonymous")).status, 401);
    assert.equal((await get("denied")).status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
  }
});
