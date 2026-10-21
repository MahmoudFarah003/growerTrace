import { Router } from "express";
import { pool } from "@workspace/db";
import { GetTraceabilityReportResponse } from "@workspace/api-zod";
import { requireAuth, requirePermission } from "../middlewares/authMiddleware";
import { readTraceabilityReport } from "../lib/traceability-report";
import { DomainError } from "../lib/trace-domain";

const router = Router();
router.get("/growertrace/traceability-report", requireAuth, requirePermission("read"), requirePermission("shipping"), async(req,res) => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = GetTraceabilityReportResponse.parse(await readTraceabilityReport(c,req.user!.cooperativeId));
    await c.query("COMMIT");
    res.set("Cache-Control","no-store").json(report);
  } catch(e) {
    await c.query("ROLLBACK");
    if (!(e instanceof DomainError)) req.log.error({err:e},"Traceability report failed");
    res.status(e instanceof DomainError ? e.status : 500).json({error:e instanceof DomainError ? e.message : "تعذر إنشاء تقرير التتبع. يرجى إعادة المحاولة."});
  } finally { c.release(); }
});
export default router;
