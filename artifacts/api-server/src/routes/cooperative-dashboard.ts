import { Router } from "express";
import { pool } from "@workspace/db";
import { GetCooperativeDashboardResponse } from "@workspace/api-zod";
import { requireAuth, requirePermission } from "../middlewares/authMiddleware";
import { readCooperativeDashboard } from "../lib/cooperative-dashboard";
import { DomainError } from "../lib/trace-domain";

const router = Router();
router.get("/growertrace/dashboard", requireAuth, requirePermission("read"), async (req,res) => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = await readCooperativeDashboard(c,req.user!.cooperativeId);
    // Aggregate board metrics contain no amounts; detail lists retain existing access boundaries.
    if (!req.user!.permissions.includes("finance")) report.disputedPayments = [];
    if (!req.user!.permissions.includes("shipping")) report.certificationShipments = [];
    const response = GetCooperativeDashboardResponse.parse(report);
    await c.query("COMMIT");
    res.set("Cache-Control","no-store").json(response);
  } catch(e) {
    await c.query("ROLLBACK");
    if (!(e instanceof DomainError)) req.log.error({err:e},"Dashboard source query failed");
    res.status(e instanceof DomainError ? e.status : 500).json({error:e instanceof DomainError ? e.message : "تعذر تحميل مؤشرات التعاونية. يرجى إعادة المحاولة."});
  } finally { c.release(); }
});
export default router;
