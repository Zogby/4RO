import { eq } from "drizzle-orm";
import {
  appointments, cashMovements, customerLocations, customerPortalSessions, customers, deviceComponents, devices, files,
  industrialProjectItems, industrialProjects, inventoryMovements, inventoryUnits, invoiceItems, invoices, maintenanceItems,
  maintenanceJobs, notifications, payments, productCategories, products, purchaseOrderItems, purchaseOrders, suppliers,
  syncOperations, telegramConversations, telegramLinks,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { createCustomer, createDevice, writeAudit } from "./core";

export async function seedDemoCustomers(actorUserId: number) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  const existing = (await db.select({ id: customers.id }).from(customers).limit(1)).length;
  if (existing) throw new Error("لا يمكن إدخال البيانات التجريبية لأن قاعدة الزبائن ليست فارغة. صفّر بيانات الأعمال أولاً إذا كنت متأكداً.");
  const seeded = [] as Array<{ customerId: number; deviceId: number }>;
  for (let index = 1; index <= 10; index += 1) {
    const customer = await createCustomer({ name: `زبون تجريبي ${String(index).padStart(2, "0")}`, phone: `09300000${String(index).padStart(2, "0")}`, createdByUserId: actorUserId });
    if (!customer.customer) throw new Error("تعذر إنشاء زبون تجريبي");
    const device = await createDevice({ customerId: customer.customer.id, createdByUserId: actorUserId, displayName: `فلتر تجريبي ${String(index).padStart(2, "0")}`, kind: "home" });
    seeded.push({ customerId: customer.customer.id, deviceId: device.id });
  }
  await writeAudit({ actorUserId, action: "demo.seed.create", entityType: "business", afterData: { customers: 10, devices: 10 } });
  return { customers: seeded.length, devices: seeded.length };
}

/** يحذف بيانات التشغيل فقط. لا يحذف المستخدمين أو الأدوار أو إعدادات المحل أو روابط المسؤولين أو سجل التدقيق. */
export async function resetBusinessData(actorUserId: number) {
  const db = await getDb();
  if (!db) throw new Error("قاعدة البيانات غير متاحة");
  await db.transaction(async tx => {
    await tx.delete(telegramConversations);
    await tx.delete(customerPortalSessions);
    await tx.delete(notifications);
    await tx.delete(syncOperations);
    await tx.delete(files);
    await tx.delete(payments);
    await tx.delete(cashMovements);
    await tx.delete(invoiceItems);
    await tx.delete(invoices);
    await tx.delete(maintenanceItems);
    await tx.delete(maintenanceJobs);
    await tx.delete(deviceComponents);
    await tx.delete(appointments);
    await tx.delete(industrialProjectItems);
    await tx.delete(industrialProjects);
    await tx.delete(inventoryUnits);
    await tx.delete(inventoryMovements);
    await tx.delete(purchaseOrderItems);
    await tx.delete(purchaseOrders);
    await tx.delete(devices);
    await tx.delete(customerLocations);
    await tx.delete(telegramLinks).where(eq(telegramLinks.linkType, "customer"));
    await tx.delete(customers);
    await tx.delete(products);
    await tx.delete(productCategories);
    await tx.delete(suppliers);
  });
  await writeAudit({ actorUserId, action: "business.reset.confirmed", entityType: "business", afterData: { resetAt: new Date().toISOString(), preserved: ["users", "roles", "settings", "owner_links", "audit_logs"] } });
  return { ok: true };
}
