import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import growertraceRouter from "./growertrace";
import adminRouter from "./admin";
import officialPaymentsRouter from "./official-payments";
import traceabilityReportRouter from "./traceability-report";
import cooperativeDashboardRouter from "./cooperative-dashboard";
import profitabilityRouter from "./profitability";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(adminRouter);
router.use(growertraceRouter);
router.use(officialPaymentsRouter);
router.use(traceabilityReportRouter);
router.use(cooperativeDashboardRouter);
router.use(profitabilityRouter);
// Never return database error details or credentials through Express's default error page.
router.use((_error: unknown, _req: import("express").Request, res: import("express").Response, _next: import("express").NextFunction) => {
  res.status(500).json({ error: "تعذر إتمام الطلب" });
});

export default router;
