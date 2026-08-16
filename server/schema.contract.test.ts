import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  appSettings,
  appointments,
  auditLogs,
  backupRuns,
  businessRoles,
  customers,
  devices,
  inventoryMovements,
  invoices,
  maintenanceJobs,
  payments,
  products,
  syncOperations,
  telegramConversations,
  users,
} from "../drizzle/schema";

describe("عقد مخطط البيانات", () => {
  it("يصدر جميع جداول التشغيل الأساسية", () => {
    const names = [users, businessRoles, appSettings, auditLogs, customers, devices, appointments, maintenanceJobs, products, inventoryMovements, invoices, payments, syncOperations, telegramConversations, backupRuns].map(getTableName);
    expect(names).toEqual(expect.arrayContaining([
      "users", "business_roles", "app_settings", "audit_logs", "customers", "devices",
      "maintenance_jobs", "inventory_movements", "invoices", "payments", "sync_operations",
    ]));
  });
});
