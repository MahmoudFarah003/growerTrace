import type { AuthUser } from "@workspace/api-zod";
import type { NextFunction, Request, Response } from "express";
import { clearSession, getSession, getSessionId, loadIdentity, sameOrigin } from "../lib/auth";

declare global {
  namespace Express {
    interface User extends AuthUser {
      name: string;
      role: "admin" | "receiver" | "evaluator" | "accountant" | "shipping" | "pending";
      cooperativeId: number;
      permissions: string[];
    }
    interface Request {
      isAuthenticated(): this is AuthedRequest;
      user?: User | undefined;
    }
    interface AuthedRequest { user: User }
  }
}
export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  req.isAuthenticated = function(this: Request) { return this.user != null; } as Request["isAuthenticated"];
  res.setHeader("Cache-Control", "no-store");
  // Enforce CSRF protection for all API writes, including business commands.
  sameOrigin(req, res, async (error?: unknown) => {
    if (error) return next(error);
    try {
      const sid = getSessionId(req);
      if (sid) {
        const session = await getSession(sid);
        const user = session ? await loadIdentity(session.userId) : null;
        if (user) req.user = user;
        else await clearSession(res, sid);
      }
      next();
    } catch (error) { next(error); }
  });
}
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Authentication required" }); return; }
  next();
}
export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) { res.status(401).json({ error: "Authentication required" }); return; }
    if (!req.user.permissions.includes(permission)) { res.status(403).json({ error: "غير مصرح" }); return; }
    next();
  };
}
