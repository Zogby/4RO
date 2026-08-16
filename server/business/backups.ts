import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { appSettings, appointments, auditLogs, backupRuns, cashMovements, customers, devices, expenses, industrialProjects, inventoryMovements, invoices, maintenanceJobs, payments, products, suppliers } from "../../drizzle/schema";
import { getDb } from "../db";
import { storageGetSignedUrl, storagePut } from "../storage";
import { newExternalId, writeAudit } from "./core";

type BackupEnvelope = { version: 2; algorithm: "aes-256-gcm"; iv: string; tag: string; ciphertext: string };

function backupKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET is required for backup encryption in production");
    }
    // Development-only fallback. Will not be able to decrypt prod backups.
    return createHash("sha256").update("local-development:ro-backup-v1").digest();
  }
  return createHash("sha256").update(`${secret}:ro-backup-v1`).digest();
}
function encryptBackup(plainText: string): string {
  const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", backupKey(), iv); const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  return JSON.stringify({ version: 2, algorithm: "aes-256-gcm", iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") } satisfies BackupEnvelope);
}
function decryptBackup(body: string): string {
  const parsed = JSON.parse(body) as Partial<BackupEnvelope>;
  if (parsed.version !== 2 || parsed.algorithm !== "aes-256-gcm" || !parsed.iv || !parsed.tag || !parsed.ciphertext) return body;
  const decipher = createDecipheriv("aes-256-gcm", backupKey(), Buffer.from(parsed.iv, "base64")); decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(parsed.ciphertext, "base64")), decipher.final()]).toString("utf8");
}

export async function createLogicalBackup(actorUserId: number, type: "daily" | "weekly" | "manual" = "manual") {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const externalId = newExternalId("bkp");
  await db.insert(backupRuns).values({ externalId, type, status: "pending", createdByUserId: actorUserId });
  try {
    const [settings, customerRows, deviceRows, appointmentRows, maintenanceRows, productRows, supplierRows, inventoryRows, invoiceRows, paymentRows, expenseRows, cashRows, projectRows, auditRows] = await Promise.all([
      db.select().from(appSettings), db.select().from(customers), db.select().from(devices), db.select().from(appointments), db.select().from(maintenanceJobs), db.select().from(products), db.select().from(suppliers), db.select().from(inventoryMovements), db.select().from(invoices), db.select().from(payments), db.select().from(expenses), db.select().from(cashMovements), db.select().from(industrialProjects), db.select().from(auditLogs),
    ]);
    const plainBody = JSON.stringify({ version: 1, createdAt: new Date().toISOString(), tables: { settings, customers: customerRows, devices: deviceRows, appointments: appointmentRows, maintenanceJobs: maintenanceRows, products: productRows, suppliers: supplierRows, inventoryMovements: inventoryRows, invoices: invoiceRows, payments: paymentRows, expenses: expenseRows, cashMovements: cashRows, industrialProjects: projectRows, auditLogs: auditRows } });
    const body = encryptBackup(plainBody); const checksum = createHash("sha256").update(body).digest("hex");
    const storage = await storagePut(`backups/${externalId}.json`, body, "application/json");
    await db.update(backupRuns).set({ status: "completed", storageKey: storage.key, checksum, completedAt: new Date() }).where(eq(backupRuns.externalId, externalId));
    await writeAudit({ actorUserId, action: "backup.create", entityType: "backup", entityExternalId: externalId, afterData: { checksum } });
    return { externalId, checksum, url: storage.url };
  } catch (error) {
    await db.update(backupRuns).set({ status: "failed", notes: error instanceof Error ? error.message : "unknown" }).where(eq(backupRuns.externalId, externalId));
    throw error;
  }
}

export async function listBackups() { const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة"); return db.select().from(backupRuns).orderBy(desc(backupRuns.createdAt)).limit(50); }

export async function validateBackup(externalId: string, actorUserId: number) {
  const db = await getDb(); if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const run = (await db.select().from(backupRuns).where(eq(backupRuns.externalId, externalId)).limit(1))[0];
  if (!run?.storageKey || !run.checksum) throw new Error("النسخة غير متاحة للتحقق");
  const response = await fetch(await storageGetSignedUrl(run.storageKey)); if (!response.ok) throw new Error("تعذر قراءة ملف النسخة");
  const body = await response.text(); const checksum = createHash("sha256").update(body).digest("hex");
  if (checksum !== run.checksum) throw new Error("فشل تحقق سلامة النسخة");
  const parsed = JSON.parse(decryptBackup(body)) as { version: number; tables: Record<string, unknown[]> };
  if (parsed.version !== 1 || !parsed.tables.customers || !parsed.tables.products) throw new Error("بنية النسخة غير صالحة");
  await db.update(backupRuns).set({ status: "restored_test", notes: `validated tables: ${Object.keys(parsed.tables).length}` }).where(eq(backupRuns.id, run.id));
  await writeAudit({ actorUserId, action: "backup.validate", entityType: "backup", entityExternalId: externalId });
  return { valid: true, tableCount: Object.keys(parsed.tables).length };
}
