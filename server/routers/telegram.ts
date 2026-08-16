import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { telegramLinks, users } from "../../drizzle/schema";
import { seedDemoCustomers } from "../business/adminTools";
import { createTelegramPairing, requestBusinessReset } from "../telegram";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";

export const telegramRouter = router({
  pairing: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "فقط المالك يمكنه ربط بوت تيليجرام" });
    return createTelegramPairing(ctx.user.id);
  }),
  status: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    const linked = db ? Boolean((await db.select({ id: telegramLinks.id, telegramUserId: telegramLinks.telegramUserId, telegramChatId: telegramLinks.telegramChatId }).from(telegramLinks).where(and(eq(telegramLinks.userId, ctx.user.id), eq(telegramLinks.linkType, "owner"), eq(telegramLinks.isActive, true))).limit(1))[0]) : false;
    return { configured: Boolean(process.env.TELEGRAM_BOT_TOKEN), webhookReady: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET), linked };
  }),
  notificationRecipients: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "فقط المالك يمكنه إدارة مستلمي التنبيهات" });
    const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select({ chatId: telegramLinks.telegramChatId, telegramUserId: telegramLinks.telegramUserId, userId: users.id, name: users.name }).from(telegramLinks).innerJoin(users, eq(telegramLinks.userId, users.id)).where(and(eq(telegramLinks.linkType, "owner"), eq(telegramLinks.isActive, true))).limit(20);
  }),
  seedDemo: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "فقط المالك يمكنه إدخال البيانات التجريبية" });
    return seedDemoCustomers(ctx.user.id);
  }),
  requestReset: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "فقط المالك يمكنه طلب تصفير البيانات" });
    return requestBusinessReset(ctx.user.id);
  }),
  unlinkCurrentOwner: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "فقط المالك يمكنه إلغاء ربط المسؤول" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    await db.update(telegramLinks).set({ isActive: false }).where(and(eq(telegramLinks.userId, ctx.user.id), eq(telegramLinks.linkType, "owner"), eq(telegramLinks.isActive, true)));
    return { ok: true };
  }),
});
