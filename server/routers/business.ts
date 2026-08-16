import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { appSettings, businessRoles, customerLocations, customers, deviceComponents, devices, userRoleAssignments, users } from "../../drizzle/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../db";
import {
  PERMISSIONS,
  archiveCustomer,
  updateCustomer,
  createCustomer,
  createCustomerLocation,
  createDevice,
  addDeviceStage,
  removeDeviceStage,
  reorderDeviceStages,
  updateDeviceStage,
  updateDevice,
  discoverCustomers,
  assignBusinessRole,
  ensureDefaults,
  getDashboardSummary,
  getRoHealthThresholds,
  listRoHealthDevices,
  getSetting,
  grantOwnerRole,
  isAllowed,
  permissionsForUser,
  recentCustomers,
  searchCustomers,
  writeAudit,
} from "../business/core";
import { protectedProcedure, router } from "../_core/trpc";
import { daysUntilReplacement, membraneRejectionRate, roHealthStatus, tdsPerformanceDiagnosis } from "../business/roHealth";

async function guard(ctx: { user: { id: number; role: "admin" | "user" } }, permission: (typeof PERMISSIONS)[number]) {
  const permissions = await permissionsForUser(ctx.user.id, ctx.user.role === "admin");
  if (!isAllowed(permissions, permission)) throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك الصلاحية اللازمة لهذا الإجراء" });
}

export const customerIdentityInputSchema = z.object({
  name: z.string().trim().min(1, "اسم الزبون مطلوب").max(200),
  phone: z.string().trim().min(4, "رقم الهاتف مطلوب").max(32),
});
export const deviceUpdateInputSchema = z.object({ externalId: z.string().min(3).max(64), displayName: z.string().trim().min(1).max(180).optional(), kind: z.enum(["home", "industrial", "unspecified"]).optional(), locationId: z.number().int().positive().nullable().optional(), brand: z.string().trim().max(120).nullable().optional(), model: z.string().trim().max(120).nullable().optional(), capacityGpd: z.number().int().positive().max(100_000).nullable().optional(), serialNumber: z.string().trim().max(160).nullable().optional(), installedAt: z.date().nullable().optional(), warrantyUntil: z.date().nullable().optional(), tdsBefore: z.number().min(0).max(100_000).nullable().optional(), tdsAfter: z.number().min(0).max(100_000).nullable().optional() });

export const businessRouter = router({
  setup: router({
    initialize: protectedProcedure.mutation(async ({ ctx }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      await ensureDefaults(ctx.user.id);
      await grantOwnerRole(ctx.user.id, ctx.user.id);
      return { ok: true };
    }),
    permissions: protectedProcedure.query(async ({ ctx }) => permissionsForUser(ctx.user.id, ctx.user.role === "admin")),
  }),
  dashboard: router({
    summary: protectedProcedure.query(async ({ ctx }) => {
      await guard(ctx, "dashboard.view");
      return getDashboardSummary();
    }),
    roHealthList: protectedProcedure.input(z.object({ status: z.enum(["OPTIMAL", "ATTENTION_NEEDED", "CRITICAL"]).optional() })).query(async ({ ctx, input }) => {
      await guard(ctx, "dashboard.view");
      return listRoHealthDevices(input.status);
    }),
  }),
  customers: router({
    recent: protectedProcedure.query(async ({ ctx }) => {
      await guard(ctx, "customers.view");
      return recentCustomers();
    }),
    search: protectedProcedure.input(z.object({ query: z.string().max(200) })).query(async ({ ctx, input }) => {
      await guard(ctx, "customers.view");
      return searchCustomers(input.query);
    }),
    discover: protectedProcedure.input(z.object({ query: z.string().max(200) })).query(async ({ ctx, input }) => {
      await guard(ctx, "customers.view");
      return discoverCustomers(input.query);
    }),
    create: protectedProcedure.input(customerIdentityInputSchema.extend({ allowDuplicate: z.boolean().optional() })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "customers.manage");
      return createCustomer({ ...input, createdByUserId: ctx.user.id });
    }),
    archive: protectedProcedure.input(z.object({ externalId: z.string().min(3).max(64) })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "customers.manage");
      return archiveCustomer({ ...input, actorUserId: ctx.user.id });
    }),
    update: protectedProcedure.input(customerIdentityInputSchema.extend({ externalId: z.string().min(3).max(64) })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "customers.manage");
      return updateCustomer({ ...input, actorUserId: ctx.user.id });
    }),
    get: protectedProcedure.input(z.object({ externalId: z.string().min(3) })).query(async ({ ctx, input }) => {
      await guard(ctx, "customers.view");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const customer = (await db.select().from(customers).where(eq(customers.externalId, input.externalId)).limit(1))[0];
      if (!customer) throw new TRPCError({ code: "NOT_FOUND", message: "الزبون غير موجود" });
      const [identitySetting, whatsappSetting, roHealthThresholds] = await Promise.all([getSetting("business.identity"), getSetting("business.whatsapp"), getRoHealthThresholds()]);
      const businessIdentity = (identitySetting?.value && typeof identitySetting.value === "object" ? identitySetting.value : { name: "محل فلاتر RO", phone: "", address: "" }) as { name?: string; phone?: string; address?: string; logoKey?: string | null };
      const whatsapp = (whatsappSetting?.value && typeof whatsappSetting.value === "object" ? whatsappSetting.value : { enabled: false, templates: {} }) as { enabled?: boolean; templates?: { reminder?: string; invoice?: string } };
      const customerDevices = await db.select().from(devices).where(eq(devices.customerId, customer.id));
      const locations = await db.select().from(customerLocations).where(eq(customerLocations.customerId, customer.id));
      const allComponents = customerDevices.length ? await db.select().from(deviceComponents).where(inArray(deviceComponents.deviceId, customerDevices.map(device => device.id))) : [];
      const components = allComponents.filter(component => component.status === "active");
      const health = customerDevices.map(device => {
        const stages = components.filter(component => component.deviceId === device.id).sort((a, b) => (a.stageNumber ?? 999) - (b.stageNumber ?? 999)).map(component => ({ ...component, remainingDays: daysUntilReplacement(component.nextReplacementAt) }));
        const rejectionRate = membraneRejectionRate(device.tdsBefore, device.tdsAfter);
        const nextServiceAt = stages.map(stage => stage.nextReplacementAt).filter((value): value is Date => Boolean(value)).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
        return { deviceId: device.id, rejectionRate, diagnosis: tdsPerformanceDiagnosis(device.tdsBefore, device.tdsAfter, roHealthThresholds), status: roHealthStatus(rejectionRate, stages.map(stage => stage.remainingDays), roHealthThresholds), nextServiceAt, stages };
      });
      return { customer, devices: customerDevices, locations, health, componentHistory: allComponents.filter(component => component.status !== "active"), businessIdentity, whatsapp: { enabled: whatsapp.enabled === true, reminderTemplate: whatsapp.templates?.reminder ?? "مرحباً {name}" } };
    }),
  }),
  devices: router({
    create: protectedProcedure.input(z.object({ customerId: z.number().int().positive(), displayName: z.string().trim().max(180).optional(), kind: z.enum(["home", "industrial", "unspecified"]).optional(), locationId: z.number().int().positive().optional(), stagesCount: z.number().int().min(1).max(30).optional(), brand: z.string().trim().max(120).optional(), model: z.string().trim().max(120).optional(), capacityGpd: z.number().int().positive().max(100_000).optional(), serialNumber: z.string().trim().max(160).optional(), installedAt: z.date().optional(), warrantyUntil: z.date().optional(), tdsBefore: z.number().min(0).max(100_000).optional(), tdsAfter: z.number().min(0).max(100_000).optional() })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "devices.manage");
      return createDevice({ ...input, createdByUserId: ctx.user.id });
    }),
    update: protectedProcedure.input(deviceUpdateInputSchema).mutation(async ({ ctx, input }) => {
      await guard(ctx, "devices.manage");
      return updateDevice({ ...input, actorUserId: ctx.user.id });
    }),
    updateStage: protectedProcedure.input(z.object({ deviceId: z.number().int().positive(), componentExternalId: z.string().min(3).max(64), displayName: z.string().trim().min(1).max(220), stageNumber: z.number().int().min(1).max(30), replacementMonths: z.number().int().min(1).max(120).nullable().optional(), installedAt: z.date().optional() })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "devices.manage");
      return updateDeviceStage({ ...input, replacementMonths: input.replacementMonths ?? undefined, actorUserId: ctx.user.id });
    }),
    addStage: protectedProcedure.input(z.object({ deviceId: z.number().int().positive(), displayName: z.string().trim().min(1).max(220), stageNumber: z.number().int().min(1).max(30).optional(), replacementMonths: z.number().int().min(1).max(120).optional(), installedAt: z.date().optional() })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "devices.manage");
      return addDeviceStage({ ...input, actorUserId: ctx.user.id });
    }),
    removeStage: protectedProcedure.input(z.object({ deviceId: z.number().int().positive(), componentExternalId: z.string().min(3).max(64) })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "devices.manage");
      return removeDeviceStage({ ...input, actorUserId: ctx.user.id });
    }),
    reorderStages: protectedProcedure.input(z.object({ deviceId: z.number().int().positive(), componentExternalIds: z.array(z.string().min(3).max(64)).min(1).max(30) })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "devices.manage");
      return reorderDeviceStages({ ...input, actorUserId: ctx.user.id });
    }),
  }),
  locations: router({
    create: protectedProcedure.input(z.object({ customerId: z.number().int().positive(), label: z.string().max(120).optional(), addressDescription: z.string().max(2000).optional(), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(), source: z.enum(["manual", "device", "telegram"]).optional(), supersedeSameLabel: z.boolean().optional() })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "customers.manage");
      return createCustomerLocation({ ...input, createdByUserId: ctx.user.id });
    }),
  }),
  access: router({
    roles: protectedProcedure.query(async ({ ctx }) => { await guard(ctx, "users.manage"); const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" }); return db.select().from(businessRoles); }),
    users: protectedProcedure.query(async ({ ctx }) => { await guard(ctx, "users.manage"); const db = await getDb(); if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" }); return db.select({ id: users.id, name: users.name, email: users.email, role: users.role, businessRoleId: userRoleAssignments.roleId }).from(users).leftJoin(userRoleAssignments, eq(userRoleAssignments.userId, users.id)); }),
    assignRole: protectedProcedure.input(z.object({ userId: z.number().int().positive(), roleId: z.number().int().positive() })).mutation(async ({ ctx, input }) => { await guard(ctx, "users.manage"); return assignBusinessRole({ ...input, actorUserId: ctx.user.id }); }),
  }),
  settings: router({
    get: protectedProcedure.input(z.object({ key: z.string().min(3).max(160) })).query(async ({ ctx, input }) => {
      await guard(ctx, "settings.manage");
      return (await getSetting(input.key)) ?? { key: input.key, value: null };
    }),
    update: protectedProcedure.input(z.object({ key: z.string().min(3).max(160), value: z.unknown() })).mutation(async ({ ctx, input }) => {
      await guard(ctx, "settings.manage");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const before = await getSetting(input.key);
      await db.insert(appSettings).values({ key: input.key, value: input.value, updatedByUserId: ctx.user.id }).onDuplicateKeyUpdate({ set: { value: input.value, updatedByUserId: ctx.user.id } });
      await writeAudit({ actorUserId: ctx.user.id, action: "setting.update", entityType: "setting", entityExternalId: input.key, beforeData: before?.value, afterData: input.value });
      return { ok: true };
    }),
  }),
});
