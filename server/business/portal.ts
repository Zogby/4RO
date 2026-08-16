import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { appointments, customerPortalSessions, customers, devices, invoices } from "../../drizzle/schema";
import { getDb } from "../db";
import { normalizePhone } from "./core";

const attemptWindows = new Map<string, { count: number; resetAt: number }>();
export const PORTAL_SECURITY = { sessionMinutes: 30, maxAttempts: 12, attemptWindowMs: 15 * 60_000 } as const;

export function assertPortalRateLimit(ip: string, now = Date.now()) {
  const known = attemptWindows.get(ip);
  if (!known || known.resetAt < now) { attemptWindows.set(ip, { count: 1, resetAt: now + PORTAL_SECURITY.attemptWindowMs }); return; }
  if (known.count >= PORTAL_SECURITY.maxAttempts) throw new Error("يرجى الانتظار قبل محاولة رقم هاتف آخر");
  known.count += 1;
}

function tokenHash(token: string) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET is required for portal sessions in production");
    }
    return createHash("sha256").update(`${token}:portal-session`).digest("hex");
  }
  return createHash("sha256").update(`${token}:${secret}`).digest("hex");
}

export async function openPortalSession(phone: string, ip: string) {
  assertPortalRateLimit(ip);
  const db = await getDb(); if (!db) throw new Error("الخدمة غير متاحة حالياً");
  const phoneNormalized = normalizePhone(phone);
  const customer = (await db.select().from(customers).where(and(eq(customers.phoneNormalized, phoneNormalized), eq(customers.status, "active"))).limit(1))[0];
  if (!customer) return { found: false as const };
  const token = randomBytes(32).toString("base64url"); const expiresAt = new Date(Date.now() + PORTAL_SECURITY.sessionMinutes * 60_000);
  await db.insert(customerPortalSessions).values({ tokenHash: tokenHash(token), customerId: customer.id, ipHash: createHash("sha256").update(ip).digest("hex"), expiresAt });
  return { found: true as const, token, expiresAt };
}

export async function portalData(token: string) {
  const db = await getDb(); if (!db) throw new Error("الخدمة غير متاحة حالياً");
  const session = (await db.select().from(customerPortalSessions).where(and(eq(customerPortalSessions.tokenHash, tokenHash(token)), gt(customerPortalSessions.expiresAt, new Date()))).limit(1))[0];
  if (!session) throw new Error("انتهت الجلسة أو لم تعد صالحة");
  const customer = (await db.select({ id: customers.id, name: customers.name, phone: customers.phoneNormalized, area: customers.area, addressDescription: customers.addressDescription }).from(customers).where(eq(customers.id, session.customerId)).limit(1))[0];
  const customerDevices = await db.select({ externalId: devices.externalId, displayName: devices.displayName, kind: devices.kind, qrCode: devices.qrCode, installedAt: devices.installedAt, warrantyUntil: devices.warrantyUntil, tdsAfter: devices.tdsAfter, status: devices.status }).from(devices).where(eq(devices.customerId, session.customerId));
  const customerAppointments = await db.select({ externalId: appointments.externalId, serviceType: appointments.serviceType, scheduledAt: appointments.scheduledAt, status: appointments.status }).from(appointments).where(eq(appointments.customerId, session.customerId)).orderBy(desc(appointments.scheduledAt)).limit(20);
  const customerInvoices = await db.select({ displayNumber: invoices.displayNumber, kind: invoices.kind, status: invoices.status, totalUsd: invoices.totalUsd, totalSyp: invoices.totalSyp, paidUsd: invoices.paidUsd, paidSyp: invoices.paidSyp, createdAt: invoices.createdAt }).from(invoices).where(eq(invoices.customerId, session.customerId)).orderBy(desc(invoices.createdAt)).limit(20);
  return { customer, devices: customerDevices, appointments: customerAppointments, invoices: customerInvoices, expiresAt: session.expiresAt };
}
