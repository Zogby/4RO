import { desc, eq, and } from "drizzle-orm";
import { customers, devices, files, maintenanceJobs } from "../../drizzle/schema";
import { getDb } from "../db";
import { storageGet, storagePut } from "../storage";
import { newExternalId, writeAudit } from "./core";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_BYTES = 5 * 1024 * 1024;

export function maintenanceFileContext(job: { id: number; customerId: number; deviceId: number | null }) {
  return { customerId: job.customerId, deviceId: job.deviceId, maintenanceJobId: job.id };
}

async function resolveFileContext(entityType: string, entityExternalId: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  if (entityType === "maintenance") {
    const job = (await db.select({ id: maintenanceJobs.id, customerId: maintenanceJobs.customerId, deviceId: maintenanceJobs.deviceId }).from(maintenanceJobs).where(eq(maintenanceJobs.externalId, entityExternalId)).limit(1))[0];
    if (!job) throw new Error("أمر الصيانة غير موجود");
    return { db, ...maintenanceFileContext(job) };
  }
  if (entityType === "device") {
    const device = (await db.select({ id: devices.id, customerId: devices.customerId }).from(devices).where(eq(devices.externalId, entityExternalId)).limit(1))[0];
    if (!device) throw new Error("الجهاز غير موجود");
    return { db, customerId: device.customerId, deviceId: device.id, maintenanceJobId: undefined };
  }
  if (entityType === "customer") {
    const customer = (await db.select({ id: customers.id }).from(customers).where(eq(customers.externalId, entityExternalId)).limit(1))[0];
    if (!customer) throw new Error("الزبون غير موجود");
    return { db, customerId: customer.id, deviceId: undefined, maintenanceJobId: undefined };
  }
  return { db, customerId: undefined, deviceId: undefined, maintenanceJobId: undefined };
}

export async function uploadBusinessFile(input: { entityType: string; entityExternalId: string; originalName: string; mimeType: string; base64: string; capturedAt?: Date; actorUserId: number }) {
  if (!ALLOWED_TYPES.has(input.mimeType)) throw new Error("نوع الملف غير مسموح");
  const buffer = Buffer.from(input.base64.replace(/^data:[^;]+;base64,/, ""), "base64");
  if (!buffer.length || buffer.length > MAX_BYTES) throw new Error("حجم الملف يجب أن يكون بين 1 بايت و5 ميغابايت");
  const context = await resolveFileContext(input.entityType, input.entityExternalId);
  const safeName = input.originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "attachment";
  const storage = await storagePut(`business/${input.entityType}/${input.entityExternalId}/${safeName}`, buffer, input.mimeType);
  const externalId = newExternalId("file");
  await context.db.insert(files).values({ externalId, storageKey: storage.key, originalName: input.originalName.slice(0, 260), mimeType: input.mimeType, sizeBytes: buffer.length, entityType: input.entityType, entityExternalId: input.entityExternalId, customerId: context.customerId, deviceId: context.deviceId, maintenanceJobId: context.maintenanceJobId, uploadedByUserId: input.actorUserId, capturedAt: input.capturedAt });
  await writeAudit({ actorUserId: input.actorUserId, action: "file.upload", entityType: input.entityType, entityExternalId: input.entityExternalId, afterData: { externalId, mimeType: input.mimeType, sizeBytes: buffer.length, customerId: context.customerId, deviceId: context.deviceId, maintenanceJobId: context.maintenanceJobId } });
  return { externalId, url: storage.url, key: storage.key };
}

export async function listBusinessFiles(entityType: string, entityExternalId: string) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const rows = await db.select().from(files).where(and(eq(files.entityType, entityType), eq(files.entityExternalId, entityExternalId))).orderBy(desc(files.createdAt));
  return Promise.all(rows.map(async row => ({ ...row, url: (await storageGet(row.storageKey)).url })));
}
