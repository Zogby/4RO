import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { openPortalSession, portalData } from "../business/portal";
import { publicProcedure, router } from "../_core/trpc";

function requestIp(headers: Record<string, string | string[] | undefined>) {
  const forwarded = headers["x-forwarded-for"];
  return Array.isArray(forwarded) ? forwarded[0] ?? "unknown" : forwarded?.split(",")[0]?.trim() ?? "unknown";
}

export const portalRouter = router({
  open: publicProcedure.input(z.object({ phone: z.string().min(4).max(32) })).mutation(async ({ ctx, input }) => {
    try { return await openPortalSession(input.phone, requestIp(ctx.req.headers)); }
    catch (error) { throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: error instanceof Error ? error.message : "تعذر فتح الجلسة" }); }
  }),
  data: publicProcedure.input(z.object({ token: z.string().min(20).max(200) })).query(async ({ input }) => {
    try { return await portalData(input.token); }
    catch (error) { throw new TRPCError({ code: "UNAUTHORIZED", message: error instanceof Error ? error.message : "الجلسة غير صالحة" }); }
  }),
});
