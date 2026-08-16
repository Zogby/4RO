import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { syncOperations } from "../../drizzle/schema";
import { getDb } from "../db";
import { createCustomer, createMaintenanceDraft, createSmartMaintenanceDraft, writeAudit } from "./core";
import { uploadBusinessFile } from "./files";

export function isOwnerReviewConflict(message: string) {
  return /غير موجود|غير صالح|لا يمكن|يتجاوز|غير كاف|مطلوب/.test(message);
}

export async function listSyncConflicts() {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  return db.select({ operationId: syncOperations.operationId, deviceId: syncOperations.deviceId, entityType: syncOperations.entityType, status: syncOperations.status, conflictData: syncOperations.conflictData, attempts: syncOperations.attempts, createdAt: syncOperations.createdAt }).from(syncOperations).where(eq(syncOperations.status, "conflict")).orderBy(desc(syncOperations.createdAt)).limit(100);
}

export async function listSyncOwnerDecisions(input: { deviceId: string; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const rows = await db.select({ operationId: syncOperations.operationId, status: syncOperations.status, conflictData: syncOperations.conflictData }).from(syncOperations).where(and(eq(syncOperations.deviceId, input.deviceId), eq(syncOperations.actorUserId, input.actorUserId), inArray(syncOperations.status, ["pending", "failed"]))).orderBy(desc(syncOperations.createdAt)).limit(100);
  return rows.flatMap(row => {
    const resolution = row.conflictData && typeof row.conflictData === "object" ? (row.conflictData as Record<string, unknown>).ownerResolution : undefined;
    return resolution === "reopen" || resolution === "close" ? [{ operationId: row.operationId, resolution }] : [];
  });
}

export async function acknowledgeSyncOwnerDecisions(input: { deviceId: string; actorUserId: number; operationIds: string[] }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const rows = input.operationIds.length ? await db.select({ operationId: syncOperations.operationId, conflictData: syncOperations.conflictData }).from(syncOperations).where(and(eq(syncOperations.deviceId, input.deviceId), eq(syncOperations.actorUserId, input.actorUserId), inArray(syncOperations.operationId, input.operationIds))).limit(100) : [];
  for (const row of rows) {
    const data = row.conflictData && typeof row.conflictData === "object" ? row.conflictData as Record<string, unknown> : {};
    if (data.ownerResolution !== "reopen" && data.ownerResolution !== "close") continue;
    await db.update(syncOperations).set({ conflictData: { ...data, ownerDecisionAppliedAt: new Date().toISOString() } }).where(and(eq(syncOperations.operationId, row.operationId), eq(syncOperations.deviceId, input.deviceId), eq(syncOperations.actorUserId, input.actorUserId)));
  }
  return { acknowledged: rows.length };
}

export async function resolveSyncConflict(input: { operationId: string; resolution: "reopen" | "close"; note: string; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const operation = (await db.select().from(syncOperations).where(eq(syncOperations.operationId, input.operationId)).limit(1))[0];
  if (!operation || operation.status !== "conflict") throw new Error("تعارض المزامنة غير موجود أو سبق حله");
  const conflictData = { ...(operation.conflictData && typeof operation.conflictData === "object" ? operation.conflictData as Record<string, unknown> : {}), ownerResolution: input.resolution, ownerNote: input.note.trim(), resolvedAt: new Date().toISOString(), resolvedByUserId: input.actorUserId };
  const nextStatus = input.resolution === "reopen" ? "pending" : "failed";
  await db.update(syncOperations).set({ status: nextStatus, conflictData }).where(eq(syncOperations.operationId, operation.operationId));
  await writeAudit({ actorUserId: input.actorUserId, action: "sync.conflict.resolve", entityType: "sync_operation", entityExternalId: operation.operationId, beforeData: { status: operation.status, conflictData: operation.conflictData }, afterData: { status: nextStatus, resolution: input.resolution, note: input.note.trim() } });
  return { ok: true };
}

export async function applyOfflineOperation(input: { operationId: string; deviceId: string; type: "customer.create" | "maintenance.createDraft" | "maintenance.createSmartDraft" | "file.upload"; payload: Record<string, unknown>; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const prior = (await db.select().from(syncOperations).where(eq(syncOperations.operationId, input.operationId)).limit(1))[0];
  if (prior?.status === "synced") return { duplicate: true, result: JSON.parse(prior.payload) as unknown };
  let result: unknown;
  try {
  if (input.type === "customer.create") {
    const name = String(input.payload.name ?? ""); const phone = String(input.payload.phone ?? "");
    if (!name.trim() || !phone.trim()) throw new Error("اسم الزبون ورقم الهاتف مطلوبان");
    const created = await createCustomer({ name, phone, createdByUserId: input.actorUserId, allowDuplicate: false, deviceId: input.deviceId });
    result = created.duplicate ? { customer: created.duplicate, deduplicated: true } : { customer: created.customer };
  } else if (input.type === "maintenance.createDraft") {
    const customerId = Number(input.payload.customerId);
    if (!Number.isInteger(customerId) || customerId <= 0) throw new Error("الزبون مطلوب لمسودة الصيانة");
    result = await createMaintenanceDraft({ customerId, createdByUserId: input.actorUserId, servicePlace: input.payload.servicePlace === "shop" ? "shop" : input.payload.servicePlace === "home" ? "home" : "unspecified", reason: typeof input.payload.reason === "string" ? input.payload.reason : undefined });
  } else if (input.type === "maintenance.createSmartDraft") {
    const phone = String(input.payload.phone ?? "");
    if (!phone.trim()) throw new Error("رقم هاتف الزبون مطلوب لمسودة الصيانة");
    result = await createSmartMaintenanceDraft({
      phone,
      name: typeof input.payload.name === "string" ? input.payload.name : undefined,
      createdByUserId: input.actorUserId,
      servicePlace: input.payload.servicePlace === "shop" ? "shop" : input.payload.servicePlace === "home" ? "home" : "unspecified",
      reason: typeof input.payload.reason === "string" ? input.payload.reason : undefined,
      laborUsd: Number(input.payload.laborUsd ?? 0),
      laborSyp: Number(input.payload.laborSyp ?? 0),
      homeLocation: input.payload.homeLocation && typeof input.payload.homeLocation === "object" && Number.isFinite(Number((input.payload.homeLocation as Record<string, unknown>).latitude)) && Number.isFinite(Number((input.payload.homeLocation as Record<string, unknown>).longitude)) ? { addressDescription: typeof (input.payload.homeLocation as Record<string, unknown>).addressDescription === "string" ? (input.payload.homeLocation as Record<string, unknown>).addressDescription as string : undefined, latitude: Number((input.payload.homeLocation as Record<string, unknown>).latitude), longitude: Number((input.payload.homeLocation as Record<string, unknown>).longitude) } : undefined,
    });
  } else {
    result = await uploadBusinessFile({ entityType: String(input.payload.entityType), entityExternalId: String(input.payload.entityExternalId), originalName: String(input.payload.originalName), mimeType: input.payload.mimeType === "image/jpeg" || input.payload.mimeType === "image/png" || input.payload.mimeType === "application/pdf" ? input.payload.mimeType : "image/webp", base64: String(input.payload.base64), actorUserId: input.actorUserId });
  }
    await db.insert(syncOperations).values({ operationId: input.operationId, deviceId: input.deviceId, actorUserId: input.actorUserId, entityType: input.type, entityExternalId: "local", action: "create", payload: JSON.stringify(result), status: "synced", appliedAt: new Date() }).onDuplicateKeyUpdate({ set: { payload: JSON.stringify(result), status: "synced", appliedAt: new Date(), conflictData: null } });
    return { duplicate: false, conflict: false, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر تنفيذ عملية المزامنة";
    const conflict = isOwnerReviewConflict(message);
    await db.insert(syncOperations).values({ operationId: input.operationId, deviceId: input.deviceId, actorUserId: input.actorUserId, entityType: input.type, entityExternalId: "local", action: "create", payload: JSON.stringify({ error: message }), status: conflict ? "conflict" : "failed", conflictData: { message, requiresOwnerReview: conflict }, attempts: 1 }).onDuplicateKeyUpdate({ set: { status: conflict ? "conflict" : "failed", conflictData: { message, requiresOwnerReview: conflict }, attempts: sql`${syncOperations.attempts} + 1` } });
    if (conflict) return { duplicate: false, conflict: true, reason: message };
    throw new Error(message);
  }
}
