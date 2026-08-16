import { and, asc, count, desc, eq, gte, inArray, like, lte, or, sql, sum } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  appSettings,
  appointments,
  auditLogs,
  businessRoles,
  customerLocations,
  customers,
  deviceComponents,
  devices,
  cashMovements,
  invoiceItems,
  inventoryMovements,
  inventoryUnits,
  invoices,
  maintenanceItems,
  maintenanceJobs,
  payments,
  productCategories,
  products,
  userRoleAssignments,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { DEFAULT_RO_HEALTH_THRESHOLDS, daysUntilReplacement, membraneRejectionRate, normalizeRoHealthThresholds, roHealthStatus } from "./roHealth";
import { roundSypAmount, settledPaymentAmount } from "./currency";

export const PERMISSIONS = [
  "dashboard.view", "customers.view", "customers.manage", "devices.manage", "maintenance.manage",
  "inventory.view", "inventory.manage", "sales.manage", "payments.manage", "finance.view",
  "projects.manage", "reports.view", "settings.manage", "users.manage", "backups.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const roleTemplates: Array<{ code: "owner" | "sales" | "technician" | "inventory"; name: string; permissions: string[] }> = [
  { code: "owner", name: "المالك", permissions: ["*"] },
  { code: "sales", name: "موظف مبيعات", permissions: ["dashboard.view", "customers.view", "customers.manage", "devices.manage", "sales.manage", "payments.manage"] },
  { code: "technician", name: "فني صيانة", permissions: ["dashboard.view", "customers.view", "devices.manage", "maintenance.manage"] },
  { code: "inventory", name: "موظف مخزون", permissions: ["dashboard.view", "inventory.view", "inventory.manage"] },
];

export const DEFAULT_SETTINGS = {
  "business.identity": { name: "محل فلاتر RO", phone: "", address: "", logoKey: null, timezone: "Asia/Damascus" },
  "business.currency": { primary: "SYP", exchangeRate: 1, roundingSyp: 0, pricingDefaults: "independent" },
  "business.invoice": { prefix: "INV", defaultSize: "A5", showTds: false, showPhoto: false, showLocation: false },
  "business.whatsapp": { enabled: false, phone: "", templates: { reminder: "مرحباً {name}، موعد الصيانة {date}", invoice: "فاتورتك رقم {invoice}" } },
  "business.telegram": { enabled: true, webhookConfigured: false, ownerChatId: "", templates: { lowStock: "تنبيه: الصنف {product} وصل للحد الأدنى" } },
  "business.notifications": { recipients: "linked_owners", recipientChatIds: [], enabled: { appointments: true, lowStock: true, roHealth: true, syncFailures: true, backupFailures: true }, templates: { appointment: "موعد قريب للزبون {customer}: {date}", lowStock: "تنبيه مخزون: {product} وصل إلى {quantity} (الحد الأدنى {minimum}).", roHealth: "{level} لجهاز RO {device} ({qr}) للزبون {customer}: كفاءة الممبرين {rejection}.", syncFailure: "فشل مزامنة عملية {operation} بعد {attempts} محاولة.", backupFailure: "فشلت النسخة الاحتياطية {backup}." } },
  "business.telegram.adminIds": process.env.TELEGRAM_DEFAULT_ADMIN_ID ? [process.env.TELEGRAM_DEFAULT_ADMIN_ID] : [],
  "business.maintenance": { reminderDays: [30, 7, 1, 0], defaultReplacementMonths: 6 },
  "business.roHealth": DEFAULT_RO_HEALTH_THRESHOLDS,
  "business.offline": { enabled: true, conflictStrategy: "owner_review" },
};

export function normalizePhone(value: string): string {
  const digits = value.trim().replace(/[\s\-()]/g, "").replace(/^00/, "+");
  if (/^09\d{8}$/.test(digits)) return `+963${digits.slice(1)}`;
  if (/^9639\d{8}$/.test(digits)) return `+${digits}`;
  if (/^\+9639\d{8}$/.test(digits)) return digits;
  return digits.startsWith("+") ? digits : `+${digits}`;
}

export function newExternalId(prefix: string): string {
  return `${prefix}_${nanoid(14)}`;
}

export function maintenanceDisplayNumber(jobId: number, date = new Date()): string {
  return `MNT-${date.getUTCFullYear()}-${String(jobId).padStart(6, "0")}`;
}

export function defaultDeviceName(position: number): string {
  return `فلتر المنزل ${position}`;
}

export function hasValidDeviceWarranty(installedAt?: Date, warrantyUntil?: Date): boolean {
  return !installedAt || !warrantyUntil || warrantyUntil.getTime() >= installedAt.getTime();
}

type DeviceUpdateInput = { displayName?: string; kind?: "home" | "industrial" | "unspecified"; locationId?: number | null; brand?: string | null; model?: string | null; capacityGpd?: number | null; serialNumber?: string | null; installedAt?: Date | null; warrantyUntil?: Date | null; tdsBefore?: number | null; tdsAfter?: number | null };
type ExistingDeviceDates = { installedAt: Date | null; warrantyUntil: Date | null };

export function prepareDeviceUpdate(input: DeviceUpdateInput, existing: ExistingDeviceDates) {
  const installedAt = input.installedAt === undefined ? existing.installedAt : input.installedAt;
  const warrantyUntil = input.warrantyUntil === undefined ? existing.warrantyUntil : input.warrantyUntil;
  if (!hasValidDeviceWarranty(installedAt ?? undefined, warrantyUntil ?? undefined)) throw new Error("لا يمكن أن ينتهي الضمان قبل تاريخ تركيب الجهاز");
  if (input.displayName !== undefined && !input.displayName.trim()) throw new Error("اسم الجهاز مطلوب");
  return { ...input, installedAt, warrantyUntil };
}

export function invoiceItemCostSnapshot(product?: { purchaseCostUsd?: string | null; purchaseCostSyp?: string | null } | null) {
  return { costUsd: product?.purchaseCostUsd ?? "0", costSyp: product?.purchaseCostSyp ?? "0" };
}

export function calculateNextReplacement(installedAt: Date, months?: number | null): Date | null {
  if (!months || months <= 0) return null;
  const next = new Date(installedAt);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

export function stageSchedule(installedAt?: Date | null, replacementMonths?: number | null) {
  return { nextReplacementAt: installedAt && replacementMonths ? calculateNextReplacement(installedAt, replacementMonths) : null };
}

export function nextStageNumber(stageNumbers: Array<number | null | undefined>): number {
  return Math.max(0, ...stageNumbers.map(stageNumber => stageNumber ?? 0)) + 1;
}

export function reorderedStageIds(componentExternalIds: string[], from: number, direction: -1 | 1): string[] {
  const to = from + direction; if (from < 0 || from >= componentExternalIds.length || to < 0 || to >= componentExternalIds.length) return componentExternalIds;
  const next = [...componentExternalIds]; [next[from], next[to]] = [next[to]!, next[from]!]; return next;
}

/** يمنع تعديل مرحلة RO تلقائياً: يلزم جهاز ومرحلة ومدة استبدال صريحة. */
export function replacementStageForItem(input: { deviceId?: number | null; stageNumber?: number | null; replacementMonths?: number | null }) {
  if (!input.deviceId || !input.stageNumber || input.stageNumber < 1 || !input.replacementMonths || input.replacementMonths < 1) return null;
  return { deviceId: input.deviceId, stageNumber: input.stageNumber, replacementMonths: input.replacementMonths };
}

export function isAllowed(permissionSet: string[], permission: Permission): boolean {
  return permissionSet.includes("*") || permissionSet.includes(permission);
}

export async function ensureDefaults(updatedByUserId?: number) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  for (const role of roleTemplates) {
    await db.insert(businessRoles).values({ ...role, isSystem: true }).onDuplicateKeyUpdate({
      set: { name: role.name, permissions: role.permissions, isSystem: true },
    });
  }
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.insert(appSettings).values({ key, value, updatedByUserId }).onDuplicateKeyUpdate({
      set: { value, updatedByUserId },
    });
  }
}

export async function grantOwnerRole(userId: number, assignedByUserId?: number) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const owner = (await db.select().from(businessRoles).where(eq(businessRoles.code, "owner")).limit(1))[0];
  if (!owner) throw new Error("تعذر إنشاء دور المالك");
  await db.insert(userRoleAssignments).values({ userId, roleId: owner.id, assignedByUserId }).onDuplicateKeyUpdate({ set: { assignedByUserId } });
}

export async function assignBusinessRole(input: { userId: number; roleId: number; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const role = (await db.select().from(businessRoles).where(eq(businessRoles.id, input.roleId)).limit(1))[0];
  if (!role) throw new Error("الدور غير موجود");
  await db.insert(userRoleAssignments).values({ userId: input.userId, roleId: input.roleId, assignedByUserId: input.actorUserId }).onDuplicateKeyUpdate({ set: { roleId: input.roleId, assignedByUserId: input.actorUserId } });
  await writeAudit({ actorUserId: input.actorUserId, action: "user.role.assign", entityType: "user", entityExternalId: String(input.userId), afterData: { roleId: input.roleId, roleCode: role.code } });
}

export async function permissionsForUser(userId: number, isAdmin: boolean): Promise<string[]> {
  if (isAdmin) return ["*"];
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select({ permissions: businessRoles.permissions })
    .from(userRoleAssignments)
    .innerJoin(businessRoles, eq(userRoleAssignments.roleId, businessRoles.id))
    .where(eq(userRoleAssignments.userId, userId));
  return Array.from(new Set(rows.flatMap(row => row.permissions)));
}

export async function writeAudit(input: {
  actorUserId?: number; action: string; entityType: string; entityExternalId?: string;
  beforeData?: unknown; afterData?: unknown; reason?: string; actorDeviceId?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  await db.insert(auditLogs).values(input);
}

export async function getSetting(key: string) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return (await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1))[0];
}

export async function getRoHealthThresholds() {
  return normalizeRoHealthThresholds((await getSetting("business.roHealth"))?.value);
}

export async function getDashboardSummary() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const now = new Date();
  const roHealthThresholds = await getRoHealthThresholds();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const openAppointmentStatuses = ["new", "pending_confirmation", "confirmed", "on_the_way", "in_progress"] as const;
  const activeDevices = await db.select({ id: devices.id, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter }).from(devices).where(eq(devices.status, "active"));
  const activeComponents = activeDevices.length ? await db.select({ deviceId: deviceComponents.deviceId, nextReplacementAt: deviceComponents.nextReplacementAt }).from(deviceComponents).where(and(inArray(deviceComponents.deviceId, activeDevices.map(device => device.id)), eq(deviceComponents.status, "active"))) : [];
  const roHealth = activeDevices.reduce((summary, device) => {
    const rejectionRate = membraneRejectionRate(device.tdsBefore, device.tdsAfter);
    const remainingDays = activeComponents.filter(component => component.deviceId === device.id).map(component => daysUntilReplacement(component.nextReplacementAt));
    const status = roHealthStatus(rejectionRate, remainingDays, roHealthThresholds);
    if (status === "OPTIMAL") summary.optimal += 1;
    if (status === "ATTENTION_NEEDED") summary.attention += 1;
    if (status === "CRITICAL") summary.critical += 1;
    if (rejectionRate !== null) { summary.measuredDevices += 1; summary.rejectionTotal += rejectionRate; }
    return summary;
  }, { total: activeDevices.length, optimal: 0, attention: 0, critical: 0, measuredDevices: 0, rejectionTotal: 0 });
  const [todayAppointments, overdueComponents, nextAppointments, lowStock, unpaidInvoices, todaySales, todayAppointmentList] = await Promise.all([
    db.select({ value: count() }).from(appointments).where(and(gte(appointments.scheduledAt, startOfToday), lte(appointments.scheduledAt, endOfToday), inArray(appointments.status, openAppointmentStatuses))),
    db.select({ value: count() }).from(maintenanceJobs).where(and(eq(maintenanceJobs.status, "draft"), lte(maintenanceJobs.createdAt, now))),
    db.select({ value: count() }).from(appointments).where(and(gte(appointments.scheduledAt, tomorrow), lte(appointments.scheduledAt, new Date(tomorrow.getTime() + 6 * 86_400_000)), inArray(appointments.status, ["new", "pending_confirmation", "confirmed"]))),
    db.select({ id: products.id, name: products.name, quantity: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}), 0)`, reorderLevel: products.reorderLevel })
      .from(products).leftJoin(inventoryMovements, eq(inventoryMovements.productId, products.id)).where(eq(products.isStockTracked, true)).groupBy(products.id).having(sql`coalesce(sum(${inventoryMovements.quantityDelta}), 0) <= ${products.reorderLevel}`),
    db.select({ usd: sql<string>`coalesce(sum(${invoices.totalUsd} - ${invoices.paidUsd}), 0)`, syp: sql<string>`coalesce(sum(${invoices.totalSyp} - ${invoices.paidSyp}), 0)` }).from(invoices).where(eq(invoices.status, "approved")),
    db.select({ usd: sql<string>`coalesce(sum(${invoices.totalUsd}), 0)`, syp: sql<string>`coalesce(sum(${invoices.totalSyp}), 0)` }).from(invoices).where(and(eq(invoices.status, "approved"), gte(invoices.approvedAt, new Date(now.setHours(0, 0, 0, 0))))),
    db.select({
      externalId: appointments.externalId,
      customerId: customers.id,
      customerExternalId: customers.externalId,
      customerName: customers.name,
      scheduledAt: appointments.scheduledAt,
      serviceType: appointments.serviceType,
      status: appointments.status,
      deviceName: devices.displayName,
    })
      .from(appointments)
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .leftJoin(devices, eq(appointments.deviceId, devices.id))
      .where(and(gte(appointments.scheduledAt, startOfToday), lte(appointments.scheduledAt, endOfToday), inArray(appointments.status, openAppointmentStatuses)))
      .orderBy(asc(appointments.scheduledAt))
      .limit(8),
  ]);
  return {
    todayMaintenance: todayAppointments[0]?.value ?? 0,
    overdueMaintenance: overdueComponents[0]?.value ?? 0,
    upcomingVisits: nextAppointments[0]?.value ?? 0,
    lowStock,
    debts: unpaidInvoices[0] ?? { usd: "0", syp: "0" },
    todaySales: todaySales[0] ?? { usd: "0", syp: "0" },
    todayAppointmentList,
    roHealth: { total: roHealth.total, optimal: roHealth.optimal, attention: roHealth.attention, critical: roHealth.critical, averageRejection: roHealth.measuredDevices ? Number((roHealth.rejectionTotal / roHealth.measuredDevices).toFixed(1)) : null, measuredDevices: roHealth.measuredDevices },
  };
}

export async function listRoHealthDevices(status?: "OPTIMAL" | "ATTENTION_NEEDED" | "CRITICAL") {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const roHealthThresholds = await getRoHealthThresholds();
  const activeDevices = await db.select({ id: devices.id, externalId: devices.externalId, displayName: devices.displayName, qrCode: devices.qrCode, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter, customerId: customers.id, customerExternalId: customers.externalId, customerName: customers.name }).from(devices).innerJoin(customers, eq(devices.customerId, customers.id)).where(and(eq(devices.status, "active"), eq(customers.status, "active"))).limit(200);
  const components = activeDevices.length ? await db.select({ deviceId: deviceComponents.deviceId, nextReplacementAt: deviceComponents.nextReplacementAt }).from(deviceComponents).where(and(inArray(deviceComponents.deviceId, activeDevices.map(device => device.id)), eq(deviceComponents.status, "active"))) : [];
  return activeDevices.map(device => {
    const remainingDays = components.filter(component => component.deviceId === device.id).map(component => daysUntilReplacement(component.nextReplacementAt));
    const rejectionRate = membraneRejectionRate(device.tdsBefore, device.tdsAfter);
    return { ...device, rejectionRate, status: roHealthStatus(rejectionRate, remainingDays, roHealthThresholds), earliestReplacementDays: remainingDays.filter((value): value is number => value !== null).sort((a, b) => a - b)[0] ?? null };
  }).filter(device => !status || device.status === status);
}

export async function createCustomer(input: { name: string; phone: string; createdByUserId: number; allowDuplicate?: boolean; deviceId?: string }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const phoneNormalized = normalizePhone(input.phone);
  const matches = await db.select().from(customers).where(and(eq(customers.phoneNormalized, phoneNormalized), eq(customers.status, "active"))).orderBy(desc(customers.createdAt));
  if (matches.length && !input.allowDuplicate) return { duplicate: matches[0], customer: null } as const;
  const externalId = newExternalId("cus");
  await db.insert(customers).values({
    externalId, name: input.name.trim(), phoneNormalized, createdByUserId: input.createdByUserId,
    duplicateOverride: Boolean(matches.length), syncStatus: "synced",
  });
  const customer = (await db.select().from(customers).where(eq(customers.externalId, externalId)).limit(1))[0];
  if (!customer) throw new Error("تعذر حفظ الزبون");
  await writeAudit({ actorUserId: input.createdByUserId, actorDeviceId: input.deviceId, action: "customer.create", entityType: "customer", entityExternalId: externalId, afterData: { name: customer.name, phoneNormalized } });
  return { duplicate: null, customer } as const;
}

export async function archiveCustomer(input: { externalId: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const customer = (await db.select().from(customers).where(eq(customers.externalId, input.externalId)).limit(1))[0];
  if (!customer) throw new Error("الزبون غير موجود");
  if (customer.status === "archived") return { ok: true, alreadyArchived: true };
  await db.update(customers).set({ status: "archived", updatedAt: new Date() }).where(eq(customers.id, customer.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "customer.archive", entityType: "customer", entityExternalId: customer.externalId, beforeData: { status: customer.status }, afterData: { status: "archived" } });
  return { ok: true, alreadyArchived: false };
}

export function findDuplicateActiveCustomer<T extends { id: number }>(matches: T[], currentCustomerId: number) {
  return matches.find(match => match.id !== currentCustomerId);
}

export async function updateCustomer(input: { externalId: string; name: string; phone: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const customer = (await db.select().from(customers).where(eq(customers.externalId, input.externalId)).limit(1))[0];
  if (!customer) throw new Error("الزبون غير موجود");
  if (customer.status !== "active") throw new Error("لا يمكن تعديل زبون مؤرشف قبل استعادته");
  const name = input.name.trim(); const phoneNormalized = normalizePhone(input.phone);
  if (!name) throw new Error("اسم الزبون مطلوب");
  if (phoneNormalized.length < 4) throw new Error("رقم الهاتف مطلوب");
  const matches = await db.select({ id: customers.id, name: customers.name }).from(customers).where(and(eq(customers.phoneNormalized, phoneNormalized), eq(customers.status, "active")));
  const duplicate = findDuplicateActiveCustomer(matches, customer.id);
  if (duplicate) throw new Error(`رقم الهاتف مسجل مسبقاً للزبون «${duplicate.name}»`);
  await db.update(customers).set({ name, phoneNormalized, updatedAt: new Date() }).where(eq(customers.id, customer.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "customer.update", entityType: "customer", entityExternalId: customer.externalId, beforeData: { name: customer.name, phoneNormalized: customer.phoneNormalized }, afterData: { name, phoneNormalized } });
  return { ...customer, name, phoneNormalized };
}

export async function searchCustomers(query: string) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const term = query.trim();
  if (!term) return db.select().from(customers).where(eq(customers.status, "active")).orderBy(desc(customers.createdAt)).limit(20);
  const phone = normalizePhone(term);
  return db.select().from(customers).where(and(eq(customers.status, "active"), or(like(customers.name, `%${term}%`), eq(customers.phoneNormalized, phone)))).orderBy(asc(customers.name)).limit(50);
}

export function enrichCustomerDiscovery<T extends { id: number }>(
  matches: T[],
  customerDevices: Array<{ customerId: number; displayName: string; createdAt: Date }>,
  openAppointments: Array<{ customerId: number; scheduledAt: Date | null; serviceType: string | null }>,
) {
  const latestDevice = new Map<number, string>();
  customerDevices.forEach(device => {
    if (!latestDevice.has(device.customerId)) latestDevice.set(device.customerId, device.displayName);
  });
  const nextAppointment = new Map<number, { scheduledAt: Date | null; serviceType: string | null }>();
  openAppointments.forEach(appointment => {
    if (!nextAppointment.has(appointment.customerId)) {
      nextAppointment.set(appointment.customerId, { scheduledAt: appointment.scheduledAt, serviceType: appointment.serviceType });
    }
  });
  return matches.map(customer => ({
    ...customer,
    latestDeviceName: latestDevice.get(customer.id) ?? null,
    nextAppointmentAt: nextAppointment.get(customer.id)?.scheduledAt ?? null,
    nextAppointmentType: nextAppointment.get(customer.id)?.serviceType ?? null,
  }));
}

/**
 * يعيد نتائج الزبائن مع أقل قدر من السياق العملي: آخر جهاز وموعد صيانة مفتوح.
 * لا يغيّر هذا الاستعلام أية بيانات، ويُستخدم فقط لتوجيه العامل إلى الإجراء التالي.
 */
export async function discoverCustomers(query: string) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const matches = await searchCustomers(query);
  if (!matches.length) return [];

  const customerIds = matches.map(customer => customer.id);
  const [customerDevices, openAppointments] = await Promise.all([
    db.select({ customerId: devices.customerId, displayName: devices.displayName, createdAt: devices.createdAt })
      .from(devices)
      .where(and(inArray(devices.customerId, customerIds), eq(devices.status, "active")))
      .orderBy(desc(devices.createdAt)),
    db.select({ customerId: appointments.customerId, scheduledAt: appointments.scheduledAt, serviceType: appointments.serviceType })
      .from(appointments)
      .where(and(
        inArray(appointments.customerId, customerIds),
        gte(appointments.scheduledAt, new Date()),
        inArray(appointments.status, ["new", "pending_confirmation", "confirmed", "on_the_way", "in_progress"]),
      ))
      .orderBy(asc(appointments.scheduledAt)),
  ]);

  return enrichCustomerDiscovery(matches, customerDevices, openAppointments);
}

export async function createDevice(input: { customerId: number; createdByUserId: number; displayName?: string; kind?: "home" | "industrial" | "unspecified"; locationId?: number; stagesCount?: number; brand?: string; model?: string; capacityGpd?: number; serialNumber?: string; notesInternal?: string; installedAt?: Date; warrantyUntil?: Date; tdsBefore?: number; tdsAfter?: number; deviceId?: string }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  if (input.locationId) {
    const location = (await db.select({ id: customerLocations.id }).from(customerLocations).where(and(eq(customerLocations.id, input.locationId), eq(customerLocations.customerId, input.customerId))).limit(1))[0];
    if (!location) throw new Error("الموقع المختار لا يخص هذا الزبون");
  }
  if (!hasValidDeviceWarranty(input.installedAt, input.warrantyUntil)) throw new Error("لا يمكن أن ينتهي الضمان قبل تاريخ تركيب الجهاز");
  const countForCustomer = (await db.select({ value: count() }).from(devices).where(eq(devices.customerId, input.customerId)))[0]?.value ?? 0;
  const externalId = newExternalId("dev");
  const qrCode = `RO-${nanoid(10).toUpperCase()}`;
  const installedAt = input.installedAt ?? new Date();
  await db.insert(devices).values({ externalId, customerId: input.customerId, createdByUserId: input.createdByUserId, locationId: input.locationId, displayName: input.displayName?.trim() || defaultDeviceName(countForCustomer + 1), kind: input.kind ?? "unspecified", stagesCount: input.stagesCount, brand: input.brand?.trim() || undefined, model: input.model?.trim() || undefined, capacityGpd: input.capacityGpd, serialNumber: input.serialNumber?.trim() || undefined, notesInternal: input.notesInternal?.trim() || undefined, installedAt, warrantyUntil: input.warrantyUntil, tdsBefore: input.tdsBefore === undefined ? undefined : String(input.tdsBefore), tdsAfter: input.tdsAfter === undefined ? undefined : String(input.tdsAfter), qrCode });
  const device = (await db.select().from(devices).where(eq(devices.externalId, externalId)).limit(1))[0];
  if (!device) throw new Error("تعذر حفظ الجهاز");
  const roStages = [
    { name: "سيدمنت", months: 3 }, { name: "كربون حبيبي GAC", months: 6 }, { name: "كربون صلب CTO", months: 6 },
    { name: "ممبرين RO", months: 24 }, { name: "بوست كربون", months: 12 }, { name: "معادن", months: 12 }, { name: "ألكالاين / نانو فضة", months: 12 },
  ];
  const stagesCount = Math.max(0, Math.min(input.stagesCount ?? 0, roStages.length));
  if ((input.kind ?? "unspecified") === "home" && stagesCount > 0) await db.insert(deviceComponents).values(roStages.slice(0, stagesCount).map((stage, index) => ({ externalId: newExternalId("cmp"), deviceId: device.id, stageNumber: index + 1, displayName: stage.name, installedAt, replacementMonths: stage.months, nextReplacementAt: calculateNextReplacement(installedAt, stage.months) })));
  await writeAudit({ actorUserId: input.createdByUserId, actorDeviceId: input.deviceId, action: "device.create", entityType: "device", entityExternalId: externalId, afterData: { customerId: input.customerId, locationId: input.locationId, qrCode, serialNumber: input.serialNumber?.trim() || null, notesInternal: input.notesInternal?.trim() || null, warrantyUntil: input.warrantyUntil ?? null, tdsBefore: input.tdsBefore ?? null, tdsAfter: input.tdsAfter ?? null } });
  return device;
}

export async function updateDevice(input: DeviceUpdateInput & { externalId: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const device = (await db.select().from(devices).where(eq(devices.externalId, input.externalId)).limit(1))[0];
  if (!device) throw new Error("الجهاز غير موجود");
  const prepared = prepareDeviceUpdate(input, device);
  if (prepared.locationId !== undefined && prepared.locationId !== null) {
    const location = (await db.select({ id: customerLocations.id }).from(customerLocations).where(and(eq(customerLocations.id, prepared.locationId), eq(customerLocations.customerId, device.customerId))).limit(1))[0];
    if (!location) throw new Error("الموقع المختار لا يخص زبون الجهاز");
  }
  const changes = {
    ...(prepared.displayName !== undefined ? { displayName: prepared.displayName.trim() } : {}),
    ...(prepared.kind !== undefined ? { kind: prepared.kind } : {}),
    ...(prepared.locationId !== undefined ? { locationId: prepared.locationId } : {}),
    ...(prepared.brand !== undefined ? { brand: prepared.brand?.trim() || null } : {}),
    ...(prepared.model !== undefined ? { model: prepared.model?.trim() || null } : {}),
    ...(prepared.capacityGpd !== undefined ? { capacityGpd: prepared.capacityGpd } : {}),
    ...(prepared.serialNumber !== undefined ? { serialNumber: prepared.serialNumber?.trim() || null } : {}),
    ...(prepared.installedAt !== undefined ? { installedAt: prepared.installedAt } : {}),
    ...(prepared.warrantyUntil !== undefined ? { warrantyUntil: prepared.warrantyUntil } : {}),
    ...(prepared.tdsBefore !== undefined ? { tdsBefore: prepared.tdsBefore === null ? null : String(prepared.tdsBefore) } : {}),
    ...(prepared.tdsAfter !== undefined ? { tdsAfter: prepared.tdsAfter === null ? null : String(prepared.tdsAfter) } : {}),
    updatedAt: new Date(),
  };
  await db.update(devices).set(changes).where(eq(devices.id, device.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "device.update", entityType: "device", entityExternalId: device.externalId, beforeData: { displayName: device.displayName, kind: device.kind, locationId: device.locationId, brand: device.brand, model: device.model, capacityGpd: device.capacityGpd, serialNumber: device.serialNumber, installedAt: device.installedAt, warrantyUntil: device.warrantyUntil, tdsBefore: device.tdsBefore, tdsAfter: device.tdsAfter }, afterData: changes });
  return { ...device, ...changes };
}

export async function updateDeviceStage(input: { deviceId: number; componentExternalId: string; displayName: string; stageNumber: number; replacementMonths?: number; installedAt?: Date; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const component = (await db.select().from(deviceComponents).where(and(eq(deviceComponents.externalId, input.componentExternalId), eq(deviceComponents.deviceId, input.deviceId), eq(deviceComponents.status, "active"))).limit(1))[0];
  if (!component) throw new Error("المرحلة غير موجودة أو أنها سجل استبدال سابق لا يمكن تعديله");
  const duplicate = (await db.select({ id: deviceComponents.id }).from(deviceComponents).where(and(eq(deviceComponents.deviceId, input.deviceId), eq(deviceComponents.stageNumber, input.stageNumber), eq(deviceComponents.status, "active"))).limit(2)).find(item => item.id !== component.id);
  if (duplicate) throw new Error("رقم المرحلة مستخدم بالفعل في هذا الجهاز");
  const installedAt = input.installedAt ?? component.installedAt ?? null;
  const replacementMonths = input.replacementMonths ?? component.replacementMonths ?? null;
  const { nextReplacementAt } = stageSchedule(installedAt, replacementMonths);
  await db.update(deviceComponents).set({ displayName: input.displayName.trim(), stageNumber: input.stageNumber, replacementMonths, installedAt, nextReplacementAt }).where(eq(deviceComponents.id, component.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "device.stage.update", entityType: "device_component", entityExternalId: component.externalId, beforeData: { displayName: component.displayName, stageNumber: component.stageNumber, replacementMonths: component.replacementMonths, installedAt: component.installedAt }, afterData: { displayName: input.displayName.trim(), stageNumber: input.stageNumber, replacementMonths, installedAt, nextReplacementAt } });
  return { ok: true, nextReplacementAt };
}

export async function addDeviceStage(input: { deviceId: number; displayName: string; stageNumber?: number; replacementMonths?: number; installedAt?: Date; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const device = (await db.select({ id: devices.id }).from(devices).where(and(eq(devices.id, input.deviceId), eq(devices.status, "active"))).limit(1))[0];
  if (!device) throw new Error("الجهاز غير موجود أو غير نشط");
  const activeStages = await db.select({ stageNumber: deviceComponents.stageNumber }).from(deviceComponents).where(and(eq(deviceComponents.deviceId, input.deviceId), eq(deviceComponents.status, "active")));
  const stageNumber = input.stageNumber ?? nextStageNumber(activeStages.map(stage => stage.stageNumber));
  if (activeStages.some(stage => stage.stageNumber === stageNumber)) throw new Error("رقم المرحلة مستخدم بالفعل في هذا الجهاز");
  const installedAt = input.installedAt ?? new Date(); const { nextReplacementAt } = stageSchedule(installedAt, input.replacementMonths);
  const externalId = newExternalId("cmp");
  await db.insert(deviceComponents).values({ externalId, deviceId: input.deviceId, stageNumber, displayName: input.displayName.trim(), installedAt, replacementMonths: input.replacementMonths, nextReplacementAt });
  await writeAudit({ actorUserId: input.actorUserId, action: "device.stage.add", entityType: "device_component", entityExternalId: externalId, afterData: { deviceId: input.deviceId, stageNumber, displayName: input.displayName.trim(), replacementMonths: input.replacementMonths, installedAt } });
  return { externalId, stageNumber, nextReplacementAt };
}

export async function removeDeviceStage(input: { deviceId: number; componentExternalId: string; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const component = (await db.select().from(deviceComponents).where(and(eq(deviceComponents.externalId, input.componentExternalId), eq(deviceComponents.deviceId, input.deviceId), eq(deviceComponents.status, "active"))).limit(1))[0];
  if (!component) throw new Error("المرحلة غير موجودة أو ليست نشطة");
  await db.update(deviceComponents).set({ status: "removed" }).where(eq(deviceComponents.id, component.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "device.stage.remove", entityType: "device_component", entityExternalId: component.externalId, beforeData: { status: component.status, stageNumber: component.stageNumber, displayName: component.displayName }, afterData: { status: "removed" } });
  return { ok: true };
}

export async function reorderDeviceStages(input: { deviceId: number; componentExternalIds: string[]; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const activeStages = await db.select({ id: deviceComponents.id, externalId: deviceComponents.externalId, stageNumber: deviceComponents.stageNumber }).from(deviceComponents).where(and(eq(deviceComponents.deviceId, input.deviceId), eq(deviceComponents.status, "active")));
  const requested = new Set(input.componentExternalIds);
  if (requested.size !== input.componentExternalIds.length || requested.size !== activeStages.length || activeStages.some(stage => !requested.has(stage.externalId))) throw new Error("يجب إرسال جميع المراحل النشطة مرة واحدة لإعادة الترتيب");
  await db.transaction(async tx => { for (let index = 0; index < input.componentExternalIds.length; index += 1) { const externalId = input.componentExternalIds[index]; if (externalId) await tx.update(deviceComponents).set({ stageNumber: index + 1 }).where(and(eq(deviceComponents.externalId, externalId), eq(deviceComponents.deviceId, input.deviceId), eq(deviceComponents.status, "active"))); } });
  await writeAudit({ actorUserId: input.actorUserId, action: "device.stage.reorder", entityType: "device", entityExternalId: String(input.deviceId), beforeData: activeStages.map(stage => ({ externalId: stage.externalId, stageNumber: stage.stageNumber })), afterData: input.componentExternalIds });
  return { ok: true };
}

export async function createCustomerLocation(input: { customerId: number; createdByUserId: number; label?: string; addressDescription?: string; latitude?: number; longitude?: number; source?: "manual" | "device" | "telegram"; supersedeSameLabel?: boolean }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("loc");
  const label = input.label?.trim() || "موقع الزبون";
  if (input.supersedeSameLabel) await db.update(customerLocations).set({ isCurrent: false }).where(and(eq(customerLocations.customerId, input.customerId), eq(customerLocations.label, label), eq(customerLocations.isCurrent, true)));
  await db.insert(customerLocations).values({
    externalId, customerId: input.customerId, label,
    addressDescription: input.addressDescription?.trim(),
    latitude: input.latitude === undefined ? undefined : String(input.latitude), longitude: input.longitude === undefined ? undefined : String(input.longitude),
    source: input.source ?? "manual", capturedAt: new Date(), isCurrent: true,
    createdByUserId: input.createdByUserId,
  });
  const location = (await db.select().from(customerLocations).where(eq(customerLocations.externalId, externalId)).limit(1))[0];
  if (!location) throw new Error("تعذر حفظ الموقع");
  await writeAudit({ actorUserId: input.createdByUserId, action: "customer.location.create", entityType: "customer_location", entityExternalId: externalId, afterData: { customerId: input.customerId, label: location.label } });
  return location;
}

export async function saveTelegramMaintenanceLocation(input: { maintenanceExternalId: string; latitude: number; longitude: number; actorUserId: number }) {
  if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude) || input.latitude < -90 || input.latitude > 90 || input.longitude < -180 || input.longitude > 180) throw new Error("إحداثيات الموقع غير صالحة");
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const job = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, input.maintenanceExternalId)).limit(1))[0];
  if (!job) throw new Error("مسودة الصيانة غير موجودة");
  if (job.servicePlace !== "home") throw new Error("يمكن حفظ موقع تيليجرام للزيارة المنزلية فقط");
  if (job.status !== "draft" && job.status !== "in_progress") throw new Error("لا يمكن تعديل موقع صيانة معتمدة أو ملغاة");
  const location = await createCustomerLocation({ customerId: job.customerId, createdByUserId: input.actorUserId, label: "موقع زيارة تيليجرام", latitude: input.latitude, longitude: input.longitude, source: "telegram", supersedeSameLabel: true });
  await db.update(maintenanceJobs).set({ locationId: location.id }).where(eq(maintenanceJobs.id, job.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "maintenance.location.telegram", entityType: "maintenance", entityExternalId: job.externalId, afterData: { locationExternalId: location.externalId, latitude: input.latitude, longitude: input.longitude } });
  return location;
}

export async function recentCustomers() {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select().from(customers).where(eq(customers.status, "active")).orderBy(desc(customers.createdAt)).limit(10);
}

export async function createMaintenanceDraft(input: {
  customerId: number; createdByUserId: number; deviceId?: number; locationId?: number;
  appointmentId?: number; servicePlace?: "shop" | "home" | "unspecified"; reason?: string;
  laborUsd?: number; laborSyp?: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("mnt");
  await db.insert(maintenanceJobs).values({
    externalId, customerId: input.customerId, deviceId: input.deviceId, locationId: input.locationId,
    appointmentId: input.appointmentId, technicianUserId: input.createdByUserId,
    servicePlace: input.servicePlace ?? "unspecified", reason: input.reason, status: "draft",
    laborUsd: String(input.laborUsd ?? 0), laborSyp: String(input.laborSyp ?? 0),
  });
  const draft = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, externalId)).limit(1))[0];
  if (!draft) throw new Error("تعذر إنشاء مسودة الصيانة");
  const displayNumber = maintenanceDisplayNumber(draft.id, draft.createdAt);
  await db.update(maintenanceJobs).set({ displayNumber }).where(eq(maintenanceJobs.id, draft.id));
  const job = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.id, draft.id)).limit(1))[0];
  if (!job) throw new Error("تعذر إنشاء مسودة الصيانة");
  await writeAudit({ actorUserId: input.createdByUserId, action: "maintenance.draft.create", entityType: "maintenance", entityExternalId: externalId, afterData: { customerId: input.customerId, displayNumber } });
  return job;
}

/** يبحث بالهاتف أولاً، وينشئ الزبون عند غيابه من الاسم والهاتف فقط، ثم يفتح مسودة الصيانة. */
export async function createSmartMaintenanceDraft(input: {
  phone: string; name?: string; createdByUserId: number; servicePlace?: "shop" | "home" | "unspecified";
  reason?: string; laborUsd?: number; laborSyp?: number; deviceId?: number;
  homeLocation?: { addressDescription?: string; latitude: number; longitude: number };
}) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const phoneNormalized = normalizePhone(input.phone);
  let customer = (await db.select().from(customers).where(and(eq(customers.phoneNormalized, phoneNormalized), eq(customers.status, "active"))).orderBy(desc(customers.createdAt)).limit(1))[0];
  let createdCustomer = false;
  if (!customer) {
    if (!input.name?.trim()) throw new Error("الرقم غير مسجل؛ أضف اسم الزبون لإكمال الصيانة.");
    const created = await createCustomer({ name: input.name, phone: input.phone, createdByUserId: input.createdByUserId });
    customer = created.customer ?? created.duplicate;
    if (!customer) throw new Error("تعذر إنشاء الزبون للصيانة");
    createdCustomer = Boolean(created.customer);
  }
  if (input.servicePlace === "home" && !input.homeLocation) throw new Error("حدد موقع بيت الزبون قبل فتح صيانة منزلية.");
  if (input.deviceId) {
    const selectedDevice = (await db.select({ id: devices.id }).from(devices).where(and(eq(devices.id, input.deviceId), eq(devices.customerId, customer.id), eq(devices.status, "active"))).limit(1))[0];
    if (!selectedDevice) throw new Error("الجهاز المختار غير نشط أو لا ينتمي إلى هذا الزبون");
  }
  const location = input.homeLocation ? await createCustomerLocation({ customerId: customer.id, createdByUserId: input.createdByUserId, label: "موقع الزيارة المنزلية", addressDescription: input.homeLocation.addressDescription, latitude: input.homeLocation.latitude, longitude: input.homeLocation.longitude }) : undefined;
  const job = await createMaintenanceDraft({
    customerId: customer.id, deviceId: input.deviceId, locationId: location?.id, createdByUserId: input.createdByUserId, servicePlace: input.servicePlace,
    reason: input.reason, laborUsd: input.laborUsd, laborSyp: input.laborSyp,
  });
  return { job, customer, createdCustomer };
}

export async function updateMaintenanceLabor(input: { maintenanceExternalId: string; laborUsd?: number; laborSyp?: number; actorUserId: number }) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const job = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, input.maintenanceExternalId)).limit(1))[0];
  if (!job) throw new Error("مسودة الصيانة غير موجودة");
  if (job.status !== "draft" && job.status !== "in_progress") throw new Error("لا يمكن تعديل أجور صيانة معتمدة أو ملغاة");
  await db.update(maintenanceJobs).set({ laborUsd: String(input.laborUsd ?? 0), laborSyp: String(input.laborSyp ?? 0) }).where(eq(maintenanceJobs.id, job.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "maintenance.labor.update", entityType: "maintenance", entityExternalId: job.externalId, afterData: { laborUsd: input.laborUsd ?? 0, laborSyp: input.laborSyp ?? 0 } });
}

export async function addMaintenanceItem(input: {
  maintenanceExternalId: string; productId?: number; description?: string; quantity?: number;
  inventoryUnitId?: number; unitPriceUsd?: number; unitPriceSyp?: number; replacementMonths?: number; stageNumber?: number; actorUserId: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const job = (await db.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, input.maintenanceExternalId)).limit(1))[0];
  if (!job) throw new Error("مسودة الصيانة غير موجودة");
  if (job.status !== "draft") throw new Error("لا يمكن تعديل صيانة معتمدة أو ملغاة");
  if (input.stageNumber && !job.deviceId) throw new Error("اختر جهازاً في مسودة الصيانة قبل ربط القطعة بمرحلة RO");
  if (input.stageNumber && job.deviceId) {
    const stage = (await db.select({ id: deviceComponents.id }).from(deviceComponents).where(and(eq(deviceComponents.deviceId, job.deviceId), eq(deviceComponents.stageNumber, input.stageNumber), eq(deviceComponents.status, "active"))).limit(1))[0];
    if (!stage) throw new Error("المرحلة المختارة غير نشطة أو لا تنتمي إلى جهاز هذه الصيانة");
  }
  const inventoryUnit = input.inventoryUnitId ? (await db.select().from(inventoryUnits).where(eq(inventoryUnits.id, input.inventoryUnitId)).limit(1))[0] : undefined;
  if (input.inventoryUnitId && !inventoryUnit) throw new Error("وحدة المخزون المتسلسلة غير موجودة");
  if (inventoryUnit?.status !== "available") throw new Error("هذه القطعة المتسلسلة غير متاحة للاستخدام");
  if (inventoryUnit && input.quantity && input.quantity !== 1) throw new Error("القطعة ذات الرقم التسلسلي تُضاف بكمية واحدة");
  if (inventoryUnit && input.productId && inventoryUnit.productId !== input.productId) throw new Error("القطعة المتسلسلة لا تنتمي للصنف المختار");
  const productId = inventoryUnit?.productId ?? input.productId;
  const product = productId ? (await db.select().from(products).where(eq(products.id, productId)).limit(1))[0] : undefined;
  const description = input.description?.trim() || product?.name || `صنف غير مسمى ${nanoid(4).toUpperCase()}`;
  await db.insert(maintenanceItems).values({
    maintenanceJobId: job.id, productId: product?.id, inventoryUnitId: inventoryUnit?.id, description, quantity: String(inventoryUnit ? 1 : input.quantity ?? 1),
    unitPriceUsd: String(input.unitPriceUsd ?? Number(product?.salePriceUsd ?? 0)),
    unitPriceSyp: String(input.unitPriceSyp ?? Number(product?.salePriceSyp ?? 0)),
    replacementMonths: input.replacementMonths ?? product?.replacementMonths, stageNumber: input.stageNumber,
  });
  await writeAudit({ actorUserId: input.actorUserId, action: "maintenance.item.add", entityType: "maintenance", entityExternalId: job.externalId, afterData: { productId: product?.id, inventoryUnitId: inventoryUnit?.id, description, stageNumber: input.stageNumber ?? null } });
}

function invoiceNumberForMaintenance(jobId: number, date = new Date()) {
  return `INV-${date.getUTCFullYear()}-WEB-${String(jobId).padStart(6, "0")}`;
}

export async function approveMaintenance(input: {
  maintenanceExternalId: string; actorUserId: number; exchangeRate?: number;
  payments?: Array<{ currency: "USD" | "SYP"; amount: number; method?: "cash" | "transfer" | "custom" }>;
  tdsBefore?: number; tdsAfter?: number; notesAfter?: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.transaction(async tx => {
    const job = (await tx.select().from(maintenanceJobs).where(eq(maintenanceJobs.externalId, input.maintenanceExternalId)).limit(1))[0];
    if (!job) throw new Error("الصيانة غير موجودة");
    if (job.status !== "draft" && job.status !== "in_progress") throw new Error("لا يمكن اعتماد هذه الصيانة في حالتها الحالية");
    const items = await tx.select().from(maintenanceItems).where(eq(maintenanceItems.maintenanceJobId, job.id));

    for (const item of items) {
      if (!item.productId) continue;
      const product = (await tx.select().from(products).where(eq(products.id, item.productId)).limit(1))[0];
      if (!product?.isStockTracked) continue;
      const balanceResult = await tx.select({ balance: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}), 0)` }).from(inventoryMovements).where(eq(inventoryMovements.productId, item.productId));
      const balance = Number(balanceResult[0]?.balance ?? 0);
      const requested = Number(item.quantity);
      if (!product.allowNegativeStock && balance < requested) throw new Error(`المخزون غير كافٍ للصنف: ${product.name}`);
    }

    const subtotalUsd = items.reduce((sumValue, item) => sumValue + Number(item.quantity) * Number(item.unitPriceUsd), 0) + Number(job.laborUsd);
    const subtotalSyp = items.reduce((sumValue, item) => sumValue + Number(item.quantity) * Number(item.unitPriceSyp), 0) + Number(job.laborSyp);
    const totalUsd = Math.max(0, subtotalUsd - Number(job.discountUsd));
    const currencySetting = (await tx.select().from(appSettings).where(eq(appSettings.key, "business.currency")).limit(1))[0];
    const currencyValue = (currencySetting?.value && typeof currencySetting.value === "object" ? currencySetting.value : {}) as { exchangeRate?: number; roundingSyp?: number };
    const exchangeRate = input.exchangeRate ?? Number(currencyValue.exchangeRate ?? 1);
    const roundingSyp = Math.max(0, Math.floor(Number(currencyValue.roundingSyp ?? 0)));
    const totalSyp = roundSypAmount(Math.max(0, subtotalSyp - Number(job.discountSyp)), roundingSyp);
    const paymentList = input.payments ?? [];
    const paidUsd = paymentList.filter(payment => payment.currency === "USD").reduce((sumValue, payment) => sumValue + payment.amount, 0);
    const paidSyp = paymentList.filter(payment => payment.currency === "SYP").reduce((sumValue, payment) => sumValue + settledPaymentAmount(payment.currency, payment.amount, roundingSyp), 0);
    if (paidUsd > totalUsd + 0.001 || paidSyp > totalSyp + 0.001) throw new Error("الدفعات المسجلة تتجاوز إجمالي الفاتورة في عملتها");
    const invoiceExternalId = newExternalId("inv");
    const displayNumber = invoiceNumberForMaintenance(job.id);

    await tx.insert(invoices).values({
      externalId: invoiceExternalId, displayNumber, customerId: job.customerId, deviceId: job.deviceId,
      maintenanceJobId: job.id, kind: "maintenance", status: "approved", exchangeRateSnapshot: String(exchangeRate), roundingSypSnapshot: roundingSyp,
      subtotalUsd: String(subtotalUsd), subtotalSyp: String(subtotalSyp), discountUsd: job.discountUsd, discountSyp: job.discountSyp,
      totalUsd: String(totalUsd), totalSyp: String(totalSyp), paidUsd: String(paidUsd), paidSyp: String(paidSyp),
      approvedAt: new Date(), approvedByUserId: input.actorUserId, createdByUserId: input.actorUserId,
    });
    const invoice = (await tx.select().from(invoices).where(eq(invoices.externalId, invoiceExternalId)).limit(1))[0];
    if (!invoice) throw new Error("تعذر إصدار الفاتورة");

    for (const item of items) {
      const product = item.productId ? (await tx.select().from(products).where(eq(products.id, item.productId)).limit(1))[0] : undefined;
      await tx.insert(invoiceItems).values({
        invoiceId: invoice.id, productId: item.productId, description: item.description, quantity: item.quantity,
        ...invoiceItemCostSnapshot(product), unitPriceUsd: item.unitPriceUsd, unitPriceSyp: item.unitPriceSyp,
      });
      if (item.productId) {
        if (product?.isStockTracked) {
          await tx.insert(inventoryMovements).values({
            externalId: newExternalId("mov"), productId: item.productId, movementType: "maintenance",
            quantityDelta: String(-Number(item.quantity)), unitCostUsd: product.purchaseCostUsd, unitCostSyp: product.purchaseCostSyp,
            referenceType: "maintenance", referenceExternalId: job.externalId, createdByUserId: input.actorUserId,
          });
        }
        const stageReplacement = replacementStageForItem({ deviceId: job.deviceId, stageNumber: item.stageNumber, replacementMonths: item.replacementMonths });
        if (stageReplacement) {
          const now = new Date();
          await tx.update(deviceComponents).set({ status: "replaced" }).where(and(eq(deviceComponents.deviceId, stageReplacement.deviceId), eq(deviceComponents.stageNumber, stageReplacement.stageNumber), eq(deviceComponents.status, "active")));
          await tx.insert(deviceComponents).values({
            externalId: newExternalId("cmp"), deviceId: stageReplacement.deviceId, stageNumber: stageReplacement.stageNumber, productId: item.productId, displayName: item.description,
            installedAt: now, replacementMonths: stageReplacement.replacementMonths, nextReplacementAt: calculateNextReplacement(now, stageReplacement.replacementMonths),
          });
        }
      }
      if (item.inventoryUnitId) await tx.update(inventoryUnits).set({ status: "installed", installedAt: new Date() }).where(and(eq(inventoryUnits.id, item.inventoryUnitId), eq(inventoryUnits.status, "available")));
    }

    for (const payment of paymentList) {
      if (payment.amount <= 0) continue;
      const paymentExternalId = newExternalId("pay");
      await tx.insert(payments).values({
        externalId: paymentExternalId, invoiceId: invoice.id, customerId: job.customerId, currency: payment.currency,
        amount: String(settledPaymentAmount(payment.currency, payment.amount, roundingSyp)), method: payment.method ?? "cash", exchangeRateSnapshot: String(exchangeRate), createdByUserId: input.actorUserId,
      });
      await tx.insert(cashMovements).values({
        externalId: newExternalId("cash"), type: "receipt", currency: payment.currency, amount: String(settledPaymentAmount(payment.currency, payment.amount, roundingSyp)),
        referenceType: "payment", referenceExternalId: paymentExternalId, createdByUserId: input.actorUserId,
      });
    }

    await tx.update(maintenanceJobs).set({ status: "approved", approvedAt: new Date(), approvedByUserId: input.actorUserId, tdsBefore: input.tdsBefore === undefined ? job.tdsBefore : String(input.tdsBefore), tdsAfter: input.tdsAfter === undefined ? job.tdsAfter : String(input.tdsAfter), notesAfter: input.notesAfter?.trim() || job.notesAfter }).where(eq(maintenanceJobs.id, job.id));
    if (job.deviceId && (input.tdsBefore !== undefined || input.tdsAfter !== undefined)) await tx.update(devices).set({ tdsBefore: input.tdsBefore === undefined ? undefined : String(input.tdsBefore), tdsAfter: input.tdsAfter === undefined ? undefined : String(input.tdsAfter) }).where(eq(devices.id, job.deviceId));
    if (job.appointmentId) await tx.update(appointments).set({ status: "completed" }).where(eq(appointments.id, job.appointmentId));
    await tx.insert(auditLogs).values({ actorUserId: input.actorUserId, action: "maintenance.approve", entityType: "maintenance", entityExternalId: job.externalId, afterData: { invoiceExternalId, displayNumber } });
    return { invoice, displayNumber };
  });
}
