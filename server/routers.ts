import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { businessRouter } from "./routers/business";
import { maintenanceRouter } from "./routers/maintenance";
import { operationsRouter } from "./routers/operations";
import { appointmentsRouter } from "./routers/appointments";
import { syncRouter } from "./routers/sync";
import { portalRouter } from "./routers/portal";
import { filesRouter } from "./routers/files";
import { reportsRouter } from "./routers/reports";
import { telegramRouter } from "./routers/telegram";
import { notificationsRouter } from "./routers/notifications";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),
  business: businessRouter,
  maintenance: maintenanceRouter,
  operations: operationsRouter,
  appointments: appointmentsRouter,
  offlineSync: syncRouter,
  portal: portalRouter,
  files: filesRouter,
  reports: reportsRouter,
  telegram: telegramRouter,
  notifications: notificationsRouter,

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
