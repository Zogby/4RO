import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { notifications } from "../../drizzle/schema";
import { scanOperationalNotifications } from "../business/notifications";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";

export const notificationsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => { const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" }); return db.select().from(notifications).where(eq(notifications.recipientUserId, ctx.user.id)).orderBy(desc(notifications.createdAt)).limit(100); }),
  scan: protectedProcedure.mutation(async ({ ctx }) => { if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" }); return scanOperationalNotifications(ctx.user.id); }),
});
