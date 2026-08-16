import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";
import { hashPassword, verifyPassword, emailToOpenId } from "./password";
import { users } from "../../drizzle/schema";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";

const loginSchema = z.object({
  email: z.string().email().max(320).transform(s => s.toLowerCase().trim()),
  password: z.string().min(1).max(256),
});

const registerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().email().max(320).transform(s => s.toLowerCase().trim()),
  password: z.string().min(6).max(256),
});

function setSessionCookie(res: Response, req: Request, token: string) {
  const cookieOptions = getSessionCookieOptions(req);
  res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: ONE_YEAR_MS });
}

function isAdminBootstrapNeeded() {
  // True if there is no admin user yet — used to allow first-time registration.
  // We can't do async work in the conditional easily, so the route checks below
  // handle the bootstrap logic directly.
  return false;
}

export function registerOAuthRoutes(app: Express) {
  // ---- Email + password login ----
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "بيانات الدخول غير صالحة" });
      return;
    }
    const { email, password } = parsed.data;
    const conn = await getDb();
    if (!conn) {
      res.status(503).json({ error: "database_unavailable" });
      return;
    }
    const user = (await conn.select().from(users).where(eq(users.email, email)).limit(1))[0];
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
      return;
    }
    if (!verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
      return;
    }
    await db.upsertUser({ openId: user.openId, lastSignedIn: new Date() });
    const sessionToken = await sdk.createSessionToken(user.openId, {
      name: user.name || "",
      expiresInMs: ONE_YEAR_MS,
    });
    setSessionCookie(res, req, sessionToken);
    res.json({ ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  });

  // ---- First-time registration (only allowed when no admin exists yet) ----
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "بيانات التسجيل غير صالحة" });
      return;
    }
    const { name, email, password } = parsed.data;
    const conn = await getDb();
    if (!conn) {
      res.status(503).json({ error: "database_unavailable" });
      return;
    }
    // Bootstrap rule: registration only allowed when no admin exists yet.
    const adminCount = (await conn.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1))[0];
    if (adminCount) {
      res.status(403).json({ error: "تم إنشاء حساب المالك مسبقاً. تواصل مع المسؤول لإضافة حسابك." });
      return;
    }
    // Email uniqueness.
    const existing = (await conn.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1))[0];
    if (existing) {
      res.status(409).json({ error: "البريد مستخدم مسبقاً" });
      return;
    }
    const passwordHash = hashPassword(password);
    const openId = emailToOpenId(email);
    await conn.insert(users).values({
      openId,
      name,
      email,
      passwordHash,
      loginMethod: "password",
      role: "admin", // First registered user becomes admin (owner).
      lastSignedIn: new Date(),
    });
    const sessionToken = await sdk.createSessionToken(openId, {
      name,
      expiresInMs: ONE_YEAR_MS,
    });
    setSessionCookie(res, req, sessionToken);
    res.json({ ok: true, user: { name, email, role: "admin" } });
  });

  // ---- Logout (clears cookie) ----
  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    res.json({ ok: true });
  });

  // ---- Bootstrap status (for the login page UI) ----
  app.get("/api/auth/status", async (_req: Request, res: Response) => {
    const conn = await getDb();
    if (!conn) {
      res.json({ bootstrapNeeded: false, dbAvailable: false });
      return;
    }
    try {
      const admin = (await conn.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1))[0];
      res.json({ bootstrapNeeded: !admin, dbAvailable: true });
    } catch (err) {
      console.error("[auth/status] DB query failed:", err);
      res.json({ bootstrapNeeded: false, dbAvailable: false });
    }
  });

  // Legacy: keep /api/oauth/callback route returning 410 so old links don't 404 silently.
  app.get("/api/oauth/callback", (_req: Request, res: Response) => {
    res.status(410).json({ error: "OAuth callback disabled. Use /api/auth/login instead." });
  });
}
