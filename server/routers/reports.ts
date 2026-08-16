import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createLogicalBackup, listBackups, validateBackup } from "../business/backups";
import { isAllowed, permissionsForUser } from "../business/core";
import { reportsOverview } from "../business/reports";
import { protectedProcedure, router } from "../_core/trpc";

async function guard(ctx: { user: { id: number; role: "admin" | "user" } }, permission: "reports.view" | "backups.manage") { const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin"); if (!isAllowed(permissions, permission)) throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك الصلاحية اللازمة" }); }
export const reportsRouter = router({
  overview: protectedProcedure.query(async ({ ctx }) => { await guard(ctx, "reports.view"); return reportsOverview(); }),
  backups: router({
    list: protectedProcedure.query(async ({ ctx }) => { await guard(ctx, "backups.manage"); return listBackups(); }),
    create: protectedProcedure.input(z.object({ type: z.enum(["daily", "weekly", "manual"]).default("manual") })).mutation(async ({ ctx, input }) => { await guard(ctx, "backups.manage"); return createLogicalBackup(ctx.user.id, input.type); }),
    validate: protectedProcedure.input(z.object({ externalId: z.string().min(3) })).mutation(async ({ ctx, input }) => { await guard(ctx, "backups.manage"); return validateBackup(input.externalId, ctx.user.id); }),
  }),
});
