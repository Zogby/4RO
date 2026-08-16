import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { listBusinessFiles, uploadBusinessFile } from "../business/files";
import { isAllowed, permissionsForUser } from "../business/core";
import { protectedProcedure, router } from "../_core/trpc";

async function allow(ctx: { user: { id: number; role: "admin" | "user" } }) {
  const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin");
  if (!isAllowed(permissions, "maintenance.manage")) throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية رفع الملفات" });
}

export const filesRouter = router({
  list: protectedProcedure.input(z.object({ entityType: z.string().min(2).max(80), entityExternalId: z.string().min(3).max(64) })).query(async ({ ctx, input }) => { await allow(ctx); return listBusinessFiles(input.entityType, input.entityExternalId); }),
  upload: protectedProcedure.input(z.object({ entityType: z.string().min(2).max(80), entityExternalId: z.string().min(3).max(64), originalName: z.string().min(1).max(260), mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]), base64: z.string().min(10).max(7_000_000), capturedAt: z.date().optional() })).mutation(async ({ ctx, input }) => { await allow(ctx); return uploadBusinessFile({ ...input, actorUserId: ctx.user.id }); }),
});
