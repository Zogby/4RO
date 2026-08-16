import { beforeEach, describe, expect, it, vi } from "vitest";
import { appSettings, appointments, auditLogs, backupRuns, cashMovements, customers, devices, expenses, industrialProjects, inventoryMovements, invoices, maintenanceJobs, payments, products, suppliers } from "../../drizzle/schema";

const getDbMock = vi.hoisted(() => vi.fn());
const storagePutMock = vi.hoisted(() => vi.fn());
const storageGetSignedUrlMock = vi.hoisted(() => vi.fn());
const writeAuditMock = vi.hoisted(() => vi.fn());
const newExternalIdMock = vi.hoisted(() => vi.fn());

vi.mock("../db", () => ({ getDb: getDbMock }));
vi.mock("../storage", () => ({ storagePut: storagePutMock, storageGetSignedUrl: storageGetSignedUrlMock }));
vi.mock("./core", async () => ({ ...(await vi.importActual<typeof import("./core")>("./core")), newExternalId: newExternalIdMock, writeAudit: writeAuditMock }));

import { createLogicalBackup, validateBackup } from "./backups";

function backupDb() {
  const tables = new Map<unknown, unknown[]>([
    [appSettings, [{ key: "business.identity", value: { name: "RO" } }]], [customers, [{ id: 1, name: "زبون اختبار" }]], [devices, [{ id: 2, customerId: 1 }]], [appointments, []], [maintenanceJobs, []], [products, [{ id: 3, name: "فلتر" }]], [suppliers, []], [inventoryMovements, []], [invoices, []], [payments, []], [expenses, []], [cashMovements, []], [industrialProjects, []], [auditLogs, []],
  ]);
  const backupRun = { id: 9, externalId: "bkp_1", storageKey: "backups/bkp_1.json", checksum: "", status: "completed" };
  return {
    select: vi.fn(() => ({
      from: vi.fn((table: unknown) => {
        if (table === backupRuns) return { where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([backupRun]) })) };
        return Promise.resolve(tables.get(table) ?? []);
      }),
    })),
    insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue(undefined) })),
    update: vi.fn(() => ({ set: vi.fn((values: Record<string, unknown>) => ({ where: vi.fn().mockImplementation(async () => { if (typeof values.checksum === "string") backupRun.checksum = values.checksum; }) })) })),
  };
}

describe("النسخ الاحتياطي الخاص واستعادة التحقق غير المدمرة", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = "backup-test-secret";
    newExternalIdMock.mockReset().mockReturnValue("bkp_1"); writeAuditMock.mockReset().mockResolvedValue(undefined);
    storagePutMock.mockReset().mockResolvedValue({ key: "backups/bkp_1.json", url: "https://storage.example/backups/bkp_1.json" });
    storageGetSignedUrlMock.mockReset().mockResolvedValue("https://storage.example/signed");
    getDbMock.mockResolvedValue(backupDb());
  });

  it("يخزن نسخة منطقية مشفرة ويتحقق منها دون إدخال بيانات استعادة", async () => {
    const backup = await createLogicalBackup(7, "manual");
    expect(backup).toMatchObject({ externalId: "bkp_1", url: "https://storage.example/backups/bkp_1.json" });
    const [, encryptedBody] = storagePutMock.mock.calls[0] as [string, string];
    expect(encryptedBody).toContain('"algorithm":"aes-256-gcm"');
    expect(encryptedBody).not.toContain("زبون اختبار");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => encryptedBody }));
    await expect(validateBackup("bkp_1", 7)).resolves.toMatchObject({ valid: true, tableCount: 14 });
    expect(writeAuditMock).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.validate", entityExternalId: "bkp_1" }));
  });
});
