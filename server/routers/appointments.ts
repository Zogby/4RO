import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createAppointment, listAppointments, rescheduleAppointment, updateAppointmentStatus } from "../business/appointments";
import { isAllowed, permissionsForUser } from "../business/core";
import { protectedProcedure, router } from "../_core/trpc";

async function allow(ctx: { user: { id: number; role: "admin" | "user" } }) {
  const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin");
  if (!isAllowed(permissions, "maintenance.manage")) throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية المواعيد والزيارات" });
}

export const appointmentsRouter = router({
  list: protectedProcedure.input(z.object({ from: z.date().optional(), to: z.date().optional() })).query(async ({ ctx, input }) => { await allow(ctx); return listAppointments(input.from, input.to); }),
  create: protectedProcedure.input(z.object({ customerId: z.number().int().positive(), deviceId: z.number().int().positive().optional(), locationId: z.number().int().positive().optional(), scheduledAt: z.date().optional(), serviceType: z.string().max(120).optional(), assignedUserId: z.number().int().positive().optional(), notesInternal: z.string().max(2000).optional() })).mutation(async ({ ctx, input }) => { await allow(ctx); return createAppointment({ ...input, actorUserId: ctx.user.id }); }),
  reschedule: protectedProcedure.input(z.object({ externalId: z.string().min(3), scheduledAt: z.date(), reason: z.string().min(1).max(1000) })).mutation(async ({ ctx, input }) => { await allow(ctx); return rescheduleAppointment({ ...input, actorUserId: ctx.user.id }); }),
  status: protectedProcedure.input(z.object({ externalId: z.string().min(3), status: z.enum(["new", "pending_confirmation", "confirmed", "on_the_way", "in_progress", "completed", "postponed", "cancelled", "no_show"]) })).mutation(async ({ ctx, input }) => { await allow(ctx); await updateAppointmentStatus({ ...input, actorUserId: ctx.user.id }); return { ok: true }; }),
});
