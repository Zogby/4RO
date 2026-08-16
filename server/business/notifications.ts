import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { appointments, backupRuns, customers, deviceComponents, devices, inventoryMovements, notifications, products, syncOperations } from "../../drizzle/schema";
import { getDb } from "../db";
import { getRoHealthThresholds, getSetting } from "./core";
import { daysUntilReplacement, membraneRejectionRate, roHealthStatus } from "./roHealth";

type NotificationSettings = {
  recipients: "linked_owners";
  recipientChatIds: string[];
  enabled: { appointments: boolean; lowStock: boolean; roHealth: boolean; syncFailures: boolean; backupFailures: boolean };
  templates: { appointment: string; lowStock: string; roHealth: string; syncFailure: string; backupFailure: string };
};
const defaults: NotificationSettings = { recipients: "linked_owners", recipientChatIds: [], enabled: { appointments: true, lowStock: true, roHealth: true, syncFailures: true, backupFailures: true }, templates: { appointment: "موعد قريب للزبون {customer}: {date}", lowStock: "تنبيه مخزون: {product} وصل إلى {quantity} (الحد الأدنى {minimum}).", roHealth: "{level} لجهاز RO {device} ({qr}) للزبون {customer}: كفاءة الممبرين {rejection}.", syncFailure: "فشل مزامنة عملية {operation} بعد {attempts} محاولة.", backupFailure: "فشلت النسخة الاحتياطية {backup}." } };

function normalizeSettings(value: unknown): NotificationSettings {
  if (!value || typeof value !== "object") return defaults;
  const raw = value as Partial<NotificationSettings>; const enabled: Partial<NotificationSettings["enabled"]> = raw.enabled ?? {}; const templates: Partial<NotificationSettings["templates"]> = raw.templates ?? {};
  const recipientChatIds = Array.isArray(raw.recipientChatIds) ? raw.recipientChatIds.filter((chatId): chatId is string => typeof chatId === "string" && /^-?\d{5,32}$/.test(chatId)).slice(0, 20) : [];
  return { recipients: "linked_owners", recipientChatIds, enabled: { appointments: enabled.appointments !== false, lowStock: enabled.lowStock !== false, roHealth: enabled.roHealth !== false, syncFailures: enabled.syncFailures !== false, backupFailures: enabled.backupFailures !== false }, templates: { appointment: typeof templates.appointment === "string" ? templates.appointment.slice(0, 500) : defaults.templates.appointment, lowStock: typeof templates.lowStock === "string" ? templates.lowStock.slice(0, 500) : defaults.templates.lowStock, roHealth: typeof templates.roHealth === "string" ? templates.roHealth.slice(0, 500) : defaults.templates.roHealth, syncFailure: typeof templates.syncFailure === "string" ? templates.syncFailure.slice(0, 500) : defaults.templates.syncFailure, backupFailure: typeof templates.backupFailure === "string" ? templates.backupFailure.slice(0, 500) : defaults.templates.backupFailure } };
}
export function renderNotificationTemplate(template: string, values: Record<string, string | number>) { return template.replace(/\{([a-zA-Z]+)\}/g, (_match, key: string) => String(values[key] ?? `{${key}}`)); }

export async function scanOperationalNotifications(recipientUserId?: number) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة"); const database = db;
  const now = new Date(); const day = now.toISOString().slice(0, 10); const horizon = new Date(now.getTime() + 24 * 60 * 60_000);
  const settings = normalizeSettings((await getSetting("business.notifications"))?.value);
  const [visits, productRows, activeDevices, roHealthThresholds, failedSyncs, failedBackups] = await Promise.all([
    settings.enabled.appointments ? database.select({ externalId: appointments.externalId, customerId: appointments.customerId, scheduledAt: appointments.scheduledAt, customerName: customers.name }).from(appointments).innerJoin(customers, eq(appointments.customerId, customers.id)).where(and(gte(appointments.scheduledAt, now), lte(appointments.scheduledAt, horizon), inArray(appointments.status, ["new", "pending_confirmation", "confirmed"]))).limit(100) : Promise.resolve([]),
    settings.enabled.lowStock ? database.select({ product: products, quantity: sql<string>`coalesce(sum(${inventoryMovements.quantityDelta}), 0)` }).from(products).leftJoin(inventoryMovements, eq(inventoryMovements.productId, products.id)).where(eq(products.isStockTracked, true)).groupBy(products.id).having(sql`coalesce(sum(${inventoryMovements.quantityDelta}), 0) <= ${products.reorderLevel}`) : Promise.resolve([]),
    settings.enabled.roHealth ? database.select({ id: devices.id, customerId: devices.customerId, displayName: devices.displayName, qrCode: devices.qrCode, tdsBefore: devices.tdsBefore, tdsAfter: devices.tdsAfter, customerName: customers.name }).from(devices).innerJoin(customers, eq(devices.customerId, customers.id)).where(and(eq(devices.status, "active"), eq(customers.status, "active"))).limit(500) : Promise.resolve([]),
    getRoHealthThresholds(),
    settings.enabled.syncFailures ? database.select({ operationId: syncOperations.operationId, attempts: syncOperations.attempts }).from(syncOperations).where(eq(syncOperations.status, "failed")).limit(100) : Promise.resolve([]),
    settings.enabled.backupFailures ? database.select({ externalId: backupRuns.externalId }).from(backupRuns).where(eq(backupRuns.status, "failed")).limit(50) : Promise.resolve([]),
  ]);
  const activeComponents = activeDevices.length ? await database.select({ deviceId: deviceComponents.deviceId, nextReplacementAt: deviceComponents.nextReplacementAt }).from(deviceComponents).where(and(inArray(deviceComponents.deviceId, activeDevices.map(device => device.id)), eq(deviceComponents.status, "active"))) : [];
  let created = 0; let roAlerts = 0; let syncFailures = 0; let backupFailures = 0;
  async function createIfMissing(externalId: string, eventType: string, body: string, customerId?: number) { const exists = await database.select({ id: notifications.id }).from(notifications).where(eq(notifications.externalId, externalId)).limit(1); if (!exists[0]) { await database.insert(notifications).values({ externalId, eventType, recipientUserId, customerId, channel: "web", body, scheduledAt: now }); created += 1; return true; } return false; }
  for (const visit of visits) await createIfMissing(`appointment:${visit.externalId}:${day}`, "appointment.reminder", renderNotificationTemplate(settings.templates.appointment, { customer: visit.customerName, date: visit.scheduledAt?.toLocaleString("ar-SY") ?? "غير محدد" }), visit.customerId);
  for (const row of productRows) await createIfMissing(`low-stock:${row.product.id}:${day}`, "inventory.low_stock", renderNotificationTemplate(settings.templates.lowStock, { product: row.product.name, quantity: row.quantity, minimum: row.product.reorderLevel }));
  for (const device of activeDevices) {
    const dueDays = activeComponents.filter(component => component.deviceId === device.id).map(component => daysUntilReplacement(component.nextReplacementAt)); const rejectionRate = membraneRejectionRate(device.tdsBefore, device.tdsAfter);
    if (rejectionRate === null && !dueDays.length) continue; const status = roHealthStatus(rejectionRate, dueDays, roHealthThresholds); if (status === "OPTIMAL") continue;
    const added = await createIfMissing(`ro:${device.id}:${status}:${day}`, "ro.health", renderNotificationTemplate(settings.templates.roHealth, { level: status === "CRITICAL" ? "تنبيه عاجل" : "متابعة", device: device.displayName, qr: device.qrCode, customer: device.customerName, rejection: rejectionRate === null ? "غير مسجلة" : `${rejectionRate}%` }), device.customerId); if (added) roAlerts += 1;
  }
  for (const sync of failedSyncs) { const added = await createIfMissing(`sync:${sync.operationId}:${day}`, "sync.failed", renderNotificationTemplate(settings.templates.syncFailure, { operation: sync.operationId, attempts: sync.attempts })); if (added) syncFailures += 1; }
  for (const backup of failedBackups) { const added = await createIfMissing(`backup:${backup.externalId}:${day}`, "backup.failed", renderNotificationTemplate(settings.templates.backupFailure, { backup: backup.externalId })); if (added) backupFailures += 1; }
  return { created, upcomingVisits: visits.length, lowStock: productRows.length, roAlerts, syncFailures, backupFailures };
}
