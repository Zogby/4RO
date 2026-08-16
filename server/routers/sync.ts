import { z } from "zod";
import { isAllowed, permissionsForUser } from "../business/core";
import { acknowledgeSyncOwnerDecisions, applyOfflineOperation, listSyncConflicts, listSyncOwnerDecisions, resolveSyncConflict } from "../business/sync";
import { protectedProcedure, router } from "../_core/trpc";

export const syncRouter = router({
  push: protectedProcedure.input(z.object({ operationId: z.string().uuid(), deviceId: z.string().min(1).max(100), type: z.enum(["customer.create", "maintenance.createDraft", "maintenance.createSmartDraft", "file.upload"]), payload: z.record(z.string(), z.unknown()) })).mutation(async ({ ctx, input }) => applyOfflineOperation({ ...input, actorUserId: ctx.user.id })),
  conflicts: protectedProcedure.query(async ({ ctx }) => { const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin"); if (!isAllowed(permissions, "settings.manage")) throw new Error("لا تملك صلاحية مراجعة تعارضات المزامنة"); return listSyncConflicts(); }),
  decisions: protectedProcedure.input(z.object({ deviceId: z.string().min(1).max(100) })).query(async ({ ctx, input }) => listSyncOwnerDecisions({ ...input, actorUserId: ctx.user.id })),
  acknowledgeDecisions: protectedProcedure.input(z.object({ deviceId: z.string().min(1).max(100), operationIds: z.array(z.string().uuid()).max(100) })).mutation(async ({ ctx, input }) => acknowledgeSyncOwnerDecisions({ ...input, actorUserId: ctx.user.id })),
  resolveConflict: protectedProcedure.input(z.object({ operationId: z.string().uuid(), resolution: z.enum(["reopen", "close"]), note: z.string().trim().min(2).max(2000) })).mutation(async ({ ctx, input }) => { const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin"); if (!isAllowed(permissions, "settings.manage")) throw new Error("لا تملك صلاحية حل تعارضات المزامنة"); return resolveSyncConflict({ ...input, actorUserId: ctx.user.id }); }),
});
