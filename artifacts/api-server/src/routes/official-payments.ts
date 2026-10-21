import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOfficialPaymentsReportResponse, CompleteMissingDeliveryGradeBody } from "@workspace/api-zod";
import { requireAuth, requirePermission } from "../middlewares/authMiddleware";
import { sameOrigin } from "../lib/auth";
import { effectivePermissions } from "../lib/permissions";
import { DomainError } from "../lib/trace-domain";
import { readOfficialPayments, completeAbsentGrade } from "../lib/official-payments";

const router = Router();
router.use("/growertrace", requireAuth, sameOrigin);
router.get("/growertrace/payments-report", requirePermission("read"), requirePermission("finance"), async (req,res) => {
  const c = await pool.connect();
  try {
    if (req.query.season !== undefined && typeof req.query.season !== "string") throw new DomainError("الموسم غير صالح");
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = await readOfficialPayments(c,req.user!.cooperativeId,req.query.season as string | undefined);
    const response = GetOfficialPaymentsReportResponse.parse(report);
    await c.query("COMMIT");
    res.set("Cache-Control","no-store").json(response);
  } catch (e) {
    await c.query("ROLLBACK");
    if (!(e instanceof DomainError)) req.log.error({err:e},"Official payments report failed");
    res.status(e instanceof DomainError ? e.status : 500).json({error:e instanceof DomainError ? e.message : "تعذر تحميل الدفعات الرسمية. أعد المحاولة."});
  } finally { c.release(); }
});
router.post("/growertrace/deliveries/:id/complete-grade", async (req,res) => {
  const c = await pool.connect();
  try {
    if (!req.is("application/json")) throw new DomainError("صيغة الطلب غير صالحة");
    const id = Number(req.params.id);
    const parsed = CompleteMissingDeliveryGradeBody.safeParse(req.body);
    if (!Number.isSafeInteger(id) || id < 1 || !parsed.success) throw new DomainError("تحقق من درجة الجودة واسم المقيّم");
    await c.query("BEGIN");
    await c.query("SELECT id FROM cooperatives WHERE id=$1 FOR UPDATE",[req.user!.cooperativeId]);
    const member = (await c.query("SELECT user_id,name,role,permissions FROM cooperative_memberships WHERE user_id=$1 AND cooperative_id=$2 AND active=true",[req.user!.id,req.user!.cooperativeId])).rows[0];
    const permissions = member ? effectivePermissions(member.role,member.permissions) : [];
    if (!permissions.includes("read") || (!permissions.includes("evaluation") && !permissions.includes("deliveries.edit")))
      throw new DomainError("لا تملك صلاحية استكمال درجات الجودة للتسليمات",403);
    await completeAbsentGrade(c,{id:member.user_id,name:member.name,cooperativeId:req.user!.cooperativeId},id,parsed.data.grade,parsed.data.graderName);
    await c.query("COMMIT");
    res.set("Cache-Control","no-store").json({message:"تم تسجيل درجة الجودة والمقيّم. لم يتغير المبلغ الرسمي؛ قد تحتاج الدفعة إلى مراجعة."});
  } catch (e) {
    await c.query("ROLLBACK");
    if (!(e instanceof DomainError)) req.log.error({err:e},"Missing grade completion failed");
    res.status(e instanceof DomainError ? e.status : 500).json({error:e instanceof DomainError ? e.message : "تعذر حفظ درجة الجودة. لم يتم تأكيد الحفظ؛ أعد المحاولة."});
  } finally { c.release(); }
});
export default router;
