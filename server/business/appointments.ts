import { and, desc, eq, gte, lte } from "drizzle-orm";
import { appointments } from "../../drizzle/schema";
import { getDb } from "../db";
import { newExternalId, writeAudit } from "./core";

export async function listAppointments(from?: Date, to?: Date) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const condition = from && to ? and(gte(appointments.scheduledAt, from), lte(appointments.scheduledAt, to)) : undefined;
  return db.select().from(appointments).where(condition).orderBy(desc(appointments.scheduledAt), desc(appointments.createdAt)).limit(200);
}

export async function createAppointment(input: { customerId: number; deviceId?: number; locationId?: number; scheduledAt?: Date; serviceType?: string; assignedUserId?: number; notesInternal?: string; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("apt");
  await db.insert(appointments).values({ externalId, customerId: input.customerId, deviceId: input.deviceId, locationId: input.locationId, scheduledAt: input.scheduledAt, serviceType: input.serviceType, assignedUserId: input.assignedUserId, notesInternal: input.notesInternal, createdByUserId: input.actorUserId, status: input.scheduledAt ? "pending_confirmation" : "new" });
  const appointment = (await db.select().from(appointments).where(eq(appointments.externalId, externalId)).limit(1))[0];
  await writeAudit({ actorUserId: input.actorUserId, action: "appointment.create", entityType: "appointment", entityExternalId: externalId, afterData: { customerId: input.customerId, scheduledAt: input.scheduledAt } });
  return appointment;
}

export async function rescheduleAppointment(input: { externalId: string; scheduledAt: Date; reason: string; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const prior = (await db.select().from(appointments).where(eq(appointments.externalId, input.externalId)).limit(1))[0];
  if (!prior) throw new Error("الموعد غير موجود");
  const externalId = newExternalId("apt");
  await db.transaction(async tx => {
    await tx.update(appointments).set({ status: "postponed", rescheduleReason: input.reason }).where(eq(appointments.id, prior.id));
    await tx.insert(appointments).values({ externalId, customerId: prior.customerId, deviceId: prior.deviceId, locationId: prior.locationId, assignedUserId: prior.assignedUserId, serviceType: prior.serviceType, scheduledAt: input.scheduledAt, status: "pending_confirmation", previousAppointmentId: prior.id, rescheduleReason: input.reason, createdByUserId: input.actorUserId });
  });
  await writeAudit({ actorUserId: input.actorUserId, action: "appointment.reschedule", entityType: "appointment", entityExternalId: prior.externalId, afterData: { replacementExternalId: externalId, scheduledAt: input.scheduledAt, reason: input.reason } });
  return externalId;
}

export async function updateAppointmentStatus(input: { externalId: string; status: "new" | "pending_confirmation" | "confirmed" | "on_the_way" | "in_progress" | "completed" | "postponed" | "cancelled" | "no_show"; actorUserId: number }) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const prior = (await db.select().from(appointments).where(eq(appointments.externalId, input.externalId)).limit(1))[0];
  if (!prior) throw new Error("الموعد غير موجود");
  await db.update(appointments).set({ status: input.status }).where(eq(appointments.id, prior.id));
  await writeAudit({ actorUserId: input.actorUserId, action: "appointment.status.update", entityType: "appointment", entityExternalId: input.externalId, beforeData: { status: prior.status }, afterData: { status: input.status } });
}
