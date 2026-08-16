import { TRPCError } from "@trpc/server";
import { and, desc, eq, like, or } from "drizzle-orm";
import { z } from "zod";
import { deviceComponents, inventoryUnits, maintenanceItems, maintenanceJobs, products } from "../../drizzle/schema";
import { addMaintenanceItem, approveMaintenance, createMaintenanceDraft, createSmartMaintenanceDraft, isAllowed, permissionsForUser, updateMaintenanceLabor } from "../business/core";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";

async function allow(ctx: { user: { id: number; role: "admin" | "user" } }, permission: "maintenance.manage" | "customers.view") {
  const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin");
  if (!isAllowed(permissions, permission)) throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك الصلاحية اللازمة لهذا الإجراء" });
}

export const maintenanceRouter = router({
  list: protectedProcedure.input(z.object({ status: z.enum(["draft", "in_progress", "approved", "postponed", "cancelled"]).optional() })).query(async ({ ctx, input }) => {
    await allow(ctx, "customers.view");
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return db.select().from(maintenanceJobs).where(input.status ? eq(maintenanceJobs.status, input.status) : undefined).orderBy(desc(maintenanceJobs.createdAt)).limit(100);
  }),
  get: protectedProcedure.input(z.object({ externalId: z.string().min(3) })).query(async ({ ctx, input }) => {
    await allow(ctx, "customers.view");
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const job = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, input.externalId)).limit(1))[0];
    if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "الصيانة غير موجودة" });
    const items = await db.select().from(maintenanceItems).where(eq(maintenanceItems.maintenanceJobId, job.id));
    const deviceStages = job.deviceId ? await db.select({ stageNumber: deviceComponents.stageNumber, displayName: deviceComponents.displayName, replacementMonths: deviceComponents.replacementMonths, nextReplacementAt: deviceComponents.nextReplacementAt }).from(deviceComponents).where(and(eq(deviceComponents.deviceId, job.deviceId), eq(deviceComponents.status, "active"))).orderBy(deviceComponents.stageNumber) : [];
    return { job, items, deviceStages };
  }),
  createDraft: protectedProcedure.input(z.object({ customerId: z.number().int().positive(), deviceId: z.number().int().positive().optional(), locationId: z.number().int().positive().optional(), appointmentId: z.number().int().positive().optional(), servicePlace: z.enum(["shop", "home", "unspecified"]).optional(), reason: z.string().max(2000).optional() })).mutation(async ({ ctx, input }) => {
    await allow(ctx, "maintenance.manage");
    return createMaintenanceDraft({ ...input, createdByUserId: ctx.user.id });
  }),
  createSmartDraft: protectedProcedure.input(z.object({ phone: z.string().trim().min(4).max(32), name: z.string().trim().min(1).max(200).optional(), deviceId: z.number().int().positive().optional(), servicePlace: z.enum(["shop", "home", "unspecified"]).optional(), reason: z.string().max(2000).optional(), laborUsd: z.number().min(0).max(1_000_000_000).optional(), laborSyp: z.number().min(0).max(1_000_000_000_000).optional(), homeLocation: z.object({ addressDescription: z.string().max(1000).optional(), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional() })).mutation(async ({ ctx, input }) => {
    await allow(ctx, "maintenance.manage");
    return createSmartMaintenanceDraft({ ...input, createdByUserId: ctx.user.id });
  }),
  partsSearch: protectedProcedure.input(z.object({ query: z.string().max(200) })).query(async ({ ctx, input }) => {
    await allow(ctx, "maintenance.manage");
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const term = input.query.trim();
    const productFilter = term ? or(like(products.name, `%${term}%`), eq(products.barcode, term), eq(products.qrCode, term)) : undefined;
    const unitFilter = term ? or(like(inventoryUnits.serialNumber, `%${term}%`), like(products.name, `%${term}%`)) : undefined;
    const [productRows, unitRows] = await Promise.all([
      db.select({ id: products.id, name: products.name, barcode: products.barcode, qrCode: products.qrCode, salePriceUsd: products.salePriceUsd, salePriceSyp: products.salePriceSyp, replacementMonths: products.replacementMonths, isStockTracked: products.isStockTracked }).from(products).where(and(eq(products.status, "active"), productFilter)).orderBy(products.name).limit(12),
      db.select({ id: inventoryUnits.id, serialNumber: inventoryUnits.serialNumber, productId: products.id, productName: products.name, salePriceUsd: products.salePriceUsd, salePriceSyp: products.salePriceSyp, replacementMonths: products.replacementMonths }).from(inventoryUnits).innerJoin(products, eq(inventoryUnits.productId, products.id)).where(and(eq(inventoryUnits.status, "available"), eq(products.status, "active"), unitFilter)).orderBy(inventoryUnits.serialNumber).limit(12),
    ]);
    return { products: productRows, units: unitRows };
  }),
  addItem: protectedProcedure.input(z.object({ maintenanceExternalId: z.string().min(3), productId: z.number().int().positive().optional(), inventoryUnitId: z.number().int().positive().optional(), description: z.string().max(300).optional(), quantity: z.number().positive().max(10_000).optional(), unitPriceUsd: z.number().min(0).max(1_000_000_000).optional(), unitPriceSyp: z.number().min(0).max(1_000_000_000_000).optional(), replacementMonths: z.number().int().min(1).max(120).optional(), stageNumber: z.number().int().min(1).max(30).optional() })).mutation(async ({ ctx, input }) => {
    await allow(ctx, "maintenance.manage");
    await addMaintenanceItem({ ...input, actorUserId: ctx.user.id });
    return { ok: true };
  }),
  setLabor: protectedProcedure.input(z.object({ maintenanceExternalId: z.string().min(3), laborUsd: z.number().min(0).max(1_000_000_000).optional(), laborSyp: z.number().min(0).max(1_000_000_000_000).optional() })).mutation(async ({ ctx, input }) => {
    await allow(ctx, "maintenance.manage");
    await updateMaintenanceLabor({ ...input, actorUserId: ctx.user.id });
    return { ok: true };
  }),
  approve: protectedProcedure.input(z.object({ maintenanceExternalId: z.string().min(3), exchangeRate: z.number().positive().max(10_000_000).optional(), tdsBefore: z.number().min(0).max(100_000).optional(), tdsAfter: z.number().min(0).max(100_000).optional(), notesAfter: z.string().max(4000).optional(), payments: z.array(z.object({ currency: z.enum(["USD", "SYP"]), amount: z.number().positive(), method: z.enum(["cash", "transfer", "custom"]).optional() })).max(10).optional() })).mutation(async ({ ctx, input }) => {
    await allow(ctx, "maintenance.manage");
    return approveMaintenance({ ...input, actorUserId: ctx.user.id });
  }),
});
