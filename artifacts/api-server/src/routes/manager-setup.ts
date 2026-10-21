import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { applicationOrigin, sameOrigin } from "../lib/auth";
import { completeManagerSetup, managerSetupStatus } from "../lib/manager-setup";
import { createManagerVerification, FLOW_COOKIE, FLOW_TTL, flowCookieOptions,
  opaqueToken, SETUP_COOKIE, SETUP_TTL, setupCookieOptions } from "../lib/manager-verification";

// Tenant selection is trusted server configuration, never request input.
export function createManagerSetupRouter(cooperativeId = 1, verification = createManagerVerification()): IRouter {
  const router: IRouter = Router();
  const setupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
    message: { error: "محاولات كثيرة، حاول لاحقاً" },
  });
  router.get("/auth/setup/replit", setupLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const { sid, url } = await verification.begin(`${applicationOrigin(req)}/api/auth/setup/replit/callback`);
      res.cookie(FLOW_COOKIE, sid, { ...flowCookieOptions, maxAge: FLOW_TTL });
      res.redirect(url.href);
    } catch {
      res.clearCookie(FLOW_COOKIE, flowCookieOptions);
      res.redirect("/setup?verification=failed");
    }
  });
  router.get("/auth/setup/replit/callback", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.clearCookie(FLOW_COOKIE, flowCookieOptions);
    try {
      const token = await verification.finish(opaqueToken(req.cookies?.[FLOW_COOKIE]),
        new URL(req.originalUrl, "https://local.invalid").search, cooperativeId);
      res.cookie(SETUP_COOKIE, token, { ...setupCookieOptions, maxAge: SETUP_TTL });
      res.redirect("/setup");
    } catch {
      // Deliberately generic: neither provider errors nor claims enter logs or URLs.
      res.redirect("/setup?verification=failed");
    }
  });
  router.get("/auth/setup-status", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await managerSetupStatus(cooperativeId, opaqueToken(req.cookies?.[SETUP_COOKIE])));
  });
  router.post("/auth/setup", sameOrigin, setupLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
      && !Object.hasOwn(req.body, "token")
      ? { ...req.body, token: opaqueToken(req.cookies?.[SETUP_COOKIE]) } : req.body;
    if (!await completeManagerSetup(body, cooperativeId)) {
      res.status(400).json({ error: "تعذر إكمال إعداد المدير. تحقق من البيانات والرابط أو تواصل مع مسؤول النظام" });
      return;
    }
    res.clearCookie(SETUP_COOKIE, setupCookieOptions);
    res.json({ ok: true });
  });
  return router;
}
export default createManagerSetupRouter();
