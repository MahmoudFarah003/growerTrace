import { Router } from "express";
import { pool } from "@workspace/db";
import { GetProfitabilityReportResponse } from "@workspace/api-zod";
import { requireAuth, requirePermission } from "../middlewares/authMiddleware";
import { sameOrigin } from "../lib/auth";
import { DomainError } from "../lib/trace-domain";
import { readProfitability, profitabilityMutation, parseProfitabilityInput, type ProfitabilityAction } from "../lib/profitability";

const router = Router();
router.use("/growertrace", requireAuth, sameOrigin);
router.get("/growertrace/profitability", requirePermission("read"), async (req, res) => {
  let c;
  try {
    c = await pool.connect();
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = GetProfitabilityReportResponse.parse(await readProfitability(c, req.user!.cooperativeId));
    await c.query("COMMIT");
    res.set("Cache-Control", "no-store").json(report);
  } catch (error) {
    if (c) await c.query("ROLLBACK");
    if (!(error instanceof DomainError)) req.log.error({ err: error }, "Profitability report failed");
    res.status(error instanceof DomainError ? error.status : 500).json({ error: error instanceof DomainError ? error.message : "تعذر تحميل تقرير الفائض. أعد المحاولة." });
  } finally { c?.release(); }
});
for (const [path, action, method] of [
  ["/growertrace/shipment-sales", "shipment.sale.create", "post"],
  ["/growertrace/shipment-sales/:id", "shipment.sale.update", "patch"],
  ["/growertrace/coop-costs", "coop.cost.create", "post"],
  ["/growertrace/coop-costs/:id", "coop.cost.update", "patch"],
] as const) {
  router[method](path, requirePermission("read"), async (req, res) => {
    let c;
    try {
      if (!req.is("application/json")) throw new DomainError("صيغة الطلب غير صالحة");
      const input = parseProfitabilityInput(action as ProfitabilityAction, req.body);
      c = await pool.connect();
      const result = await profitabilityMutation(c, req.user!, action, input, req.params.id === undefined ? undefined : Number(req.params.id));
      res.set("Cache-Control", "no-store").json(result);
    } catch (error) {
      if (!(error instanceof DomainError)) req.log.error({ err: error }, "Profitability mutation failed");
      res.status(error instanceof DomainError ? error.status : 500).json({ error: error instanceof DomainError ? error.message : "تعذر تأكيد الحفظ؛ أعد المحاولة بنفس الطلب." });
    } finally { c?.release(); }
  });
}
export default router;
