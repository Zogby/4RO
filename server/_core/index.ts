import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./serveStatic";
import { setupVite } from "./vite";
import { deliverPendingOperationalAlerts, handleTelegramUpdate, verifyTelegramWebhook } from "../telegram";
import { scanOperationalNotifications } from "../business/notifications";
import { verifyTelegramMiniInitData } from "../business/telegramMini";
import { getDashboardSummary, getRoHealthThresholds } from "../business/core";
import { getDb } from "../db";
import { customers, deviceComponents, devices, telegramLinks, users } from "../../drizzle/schema";
import { and, eq, inArray } from "drizzle-orm";
import { daysUntilReplacement, membraneRejectionRate, roHealthStatus } from "../business/roHealth";

const APP_BUILD = "2026-08-15-webhook-menu-acceptance";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  app.get("/api/health", (_req, res) => res.json({ ok: true, service: "ro-filter-management", timestamp: new Date().toISOString() }));
  app.get("/api/version", (_req, res) => res.json({ app: "ro-filter-management", build: APP_BUILD, environment: process.env.NODE_ENV ?? "development" }));
  app.post("/api/telegram/webhook", async (req, res) => {
    if (!verifyTelegramWebhook(req.header("x-telegram-bot-api-secret-token"))) return res.status(403).json({ error: "forbidden" });
    if (req.body?.callback_query) {
      void handleTelegramUpdate(req.body).catch(error => {
        const message = error instanceof Error ? error.message : "telegram callback failed";
        console.error("[Telegram callback]", { message, updateId: req.body?.update_id ?? null });
      });
      res.setHeader("x-ro-filter-build", APP_BUILD);
      return res.json({ ok: true });
    }
    try {
      const outcome = await handleTelegramUpdate(req.body);
      res.setHeader("x-ro-filter-build", APP_BUILD);
      return res.json({ ok: true, ...(outcome?.reply_markup ? { reply_markup: outcome.reply_markup } : {}) });
    }
    catch (error) {
      const message = error instanceof Error ? error.message : "telegram webhook failed";
      console.error("[Telegram webhook]", { message, updateId: req.body?.update_id ?? null });
      return res.status(500).json({ error: message });
    }
  });
  app.post("/api/telegram/mini-app/session", async (req, res) => {
    const identity = verifyTelegramMiniInitData(typeof req.body?.initData === "string" ? req.body.initData : "", process.env.TELEGRAM_BOT_TOKEN);
    if (!identity) return res.status(401).json({ error: "invalid_telegram_init_data" });
    const db = await getDb(); if (!db) return res.status(503).json({ error: "database_unavailable" });
    const linked = (await db.select({ id: users.id, name: users.name }).from(telegramLinks).innerJoin(users, eq(telegramLinks.userId, users.id)).where(and(eq(telegramLinks.telegramUserId, identity.id), eq(telegramLinks.isActive, true))).limit(1))[0];
    if (!linked) return res.status(403).json({ error: "telegram_account_not_linked" });
    const summary = await getDashboardSummary();
    return res.json({ user: { name: linked.name || identity.first_name || "المسؤول" }, summary, authenticatedAt: new Date().toISOString() });
  });
  app.post("/api/telegram/mini-app/filter", async (req, res) => {
    const identity = verifyTelegramMiniInitData(typeof req.body?.initData === "string" ? req.body.initData : "", process.env.TELEGRAM_BOT_TOKEN);
    if (!identity) return res.status(401).json({ error: "invalid_telegram_init_data" });
    const db = await getDb(); if (!db) return res.status(503).json({ error: "database_unavailable" });
    const linked = (await db.select({ id: users.id }).from(telegramLinks).innerJoin(users, eq(telegramLinks.userId, users.id)).where(and(eq(telegramLinks.telegramUserId, identity.id), eq(telegramLinks.isActive, true))).limit(1))[0];
    if (!linked) return res.status(403).json({ error: "telegram_account_not_linked" });
    const reference = typeof req.body?.reference === "string" ? req.body.reference.trim().slice(0, 64) : "";
    if (!reference) return res.status(400).json({ error: "invalid_reference" });
    const isQr = /^RO-[A-Z0-9-]+$/i.test(reference);
    const rows = isQr
      ? await db.select({ id: devices.id, displayName: devices.displayName, qrCode: devices.qrCode, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter, customerName: customers.name }).from(devices).innerJoin(customers, eq(devices.customerId, customers.id)).where(eq(devices.qrCode, reference.toUpperCase())).limit(5)
      : await db.select({ id: devices.id, displayName: devices.displayName, qrCode: devices.qrCode, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter, customerName: customers.name }).from(devices).innerJoin(customers, eq(devices.customerId, customers.id)).where(eq(customers.phoneNormalized, reference.replace(/\D/g, ""))).limit(5);
    const [components, roHealthThresholds] = await Promise.all([rows.length ? db.select().from(deviceComponents).where(and(inArray(deviceComponents.deviceId, rows.map(row => row.id)), eq(deviceComponents.status, "active"))) : Promise.resolve([]), getRoHealthThresholds()]);
    return res.json({ devices: rows.map(device => { const stages = components.filter(stage => stage.deviceId === device.id).sort((a, b) => (a.stageNumber ?? 999) - (b.stageNumber ?? 999)).map(stage => ({ stageNumber: stage.stageNumber, displayName: stage.displayName, remainingDays: daysUntilReplacement(stage.nextReplacementAt) })); const rejectionRate = membraneRejectionRate(device.tdsBefore, device.tdsAfter); return { ...device, rejectionRate, status: roHealthStatus(rejectionRate, stages.map(stage => stage.remainingDays), roHealthThresholds), stages }; }) });
  });
  app.post("/api/scheduled/operational-notifications", async (req, res) => {
    try {
      // Self-hosted cron auth: a shared secret in the x-cron-secret header.
      // Set CRON_SECRET in env, then call:
      //   curl -X POST https://your-domain/api/scheduled/operational-notifications \
      //        -H "x-cron-secret: $CRON_SECRET"
      const cronSecret = process.env.CRON_SECRET;
      if (!cronSecret) {
        return res.status(503).json({ error: "CRON_SECRET not configured", timestamp: new Date().toISOString() });
      }
      const provided = req.header("x-cron-secret");
      if (!provided || provided !== cronSecret) {
        return res.status(403).json({ error: "cron-only", timestamp: new Date().toISOString() });
      }
      const result = await scanOperationalNotifications();
      const delivery = await deliverPendingOperationalAlerts();
      return res.json({ ok: true, ...result, roTelegramSent: delivery.sent });
    } catch (error) {
      return res.status(500).json({ error: error instanceof Error ? error.message : "notification scan failed", timestamp: new Date().toISOString() });
    }
  });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
